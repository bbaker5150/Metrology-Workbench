import { buildCorrelationSourceGroups, resolveSourceCorrelations } from "./sourceCorrelations";
import { inputSymbol } from "./budgetScope";
import { toleranceUnitMismatch } from "./incompleteBudget";
import { sessionForPoint } from "./pointRequirements";
import { resolveMeasurementBias } from "./measurementBias";
import { computePointTmdeLimits } from "./pointTmdeLimits";
import { updateDynamicDefinition } from "./dynamicBudgetComponents";
// src/modules/uncertainty/utils/riskCompute.js
//
// Pure, side-effect-free risk computation used to keep the sidebar's per-point
// PFA / PFR / TUR / TAR columns always in sync with the latest inputs.
//
// Why this exists (#1): risk metrics used to be calculated only for the
// *selected* point (inside the stateful useUncertaintyCalculation +
// useRiskCalculation hooks). Every other row in the sidebar fell back to a
// stale `point.riskMetrics` snapshot loaded from the backend, so editing the
// uncertainty requirements, a tolerance/distribution, or a point value did not
// refresh the other rows until you clicked each one.
//
// This module mirrors the math of those two hooks but as plain functions, so
// App.jsx can memoize a {pointId -> metrics} map over all test points. It does
// NOT persist anything and makes no network calls — it is purely derived state
// recomputed in memory, so there are no extra database hits.

import { riskStatusFromResult } from "./mitigationDiagnostics";
import {
  unitSystem,
  getKValueFromTDistribution,
  calculateDerivedUncertainty,
  calculateUncertaintyFromToleranceObject,
  getAbsoluteLimits,
  combineWithCorrelation,
  normalQuantile,
  snapLimitsToResolution,
  resolveResolutionNative,
  calcTAR,
  calcTUR,
  PFAMgr,
  PFRMgr,
  resDwn,
  resUp,
  gbLowMgr,
  gbUpMgr,
  GBMultMgr,
  PFAwGBMgr,
  PFRwGBMgr,
  CalIntwGBMgr,
  CalIntMgr,
  CalRelMgr,
} from "./uncertaintyMath";
import {
  getBudgetComponentsFromTolerance,
  getUutResolutionComponent,
} from "../features/analysis/utils/budgetUtils";
import { resolvePointBudgetComponents } from "./resolvePointBudgetComponents";
import { reconcileTmdeInstances, refreshTmdeInstancesFromMasters } from "./tmdeReconcile";
import { computeEmpiricalRisk, findEmpiricalGuardBand } from "./empiricalRisk";
import {
  normalizeRisk8MonteCarloTrials,
  risk8MonteCarloInputHash,
  runRisk8EquationMonteCarlo,
} from "./risk8/monteCarloEngine8";
import {
  computeUnknownMeasurementBoundary8,
  isUnknownMeasurementTolerance,
  toUnknownMeasurementSummary,
} from "./risk8/unknownMeasurementRisk8";
import {
  computeKnownMeasurementRisk8,
  computeKnownTwoSidedRisk8,
  isKnownTwoSidedTolerance,
  isKnownMeasurementTolerance,
  toKnownMeasurementSummary,
} from "./risk8/knownMeasurementRisk8";

const isFilledNumber = (v) =>
  v !== "" && v !== null && v !== undefined && !isNaN(parseFloat(v));

const componentStandardUncertaintyBase = (
  component,
  nominalValue,
  nominalUnit,
) => {
  if (!nominalUnit && !component.unit_native && component.value_native != null) return Number(component.value_native);
  if (
    component?.value_native !== undefined &&
    component?.value_native !== null &&
    component?.unit_native
  ) {
    return unitSystem.toBaseUnit(
      component.value_native,
      component.unit_native,
    );
  }
  if (
    component?.isBaseUnitValue &&
    Number.isFinite(Number(component.value))
  ) {
    return Number(component.value);
  }
  const value = Number(component?.value);
  if (!Number.isFinite(value)) return NaN;
  const nominalBase = unitSystem.toBaseUnit(nominalValue, nominalUnit);
  return Number.isFinite(nominalBase)
    ? (value / 1e6) * Math.abs(nominalBase)
    : NaN;
};

// --- Pure uncertainty (mirrors useUncertaintyCalculation, display fields only) ---
// Returns { combined_uncertainty_absolute_base, expanded_uncertainty_absolute_base }
// or null when the point isn't ready to evaluate.
export function computeUncertaintyForPoint(point, sessionData) {
  sessionData = sessionForPoint(point, sessionData);
  const uutNominal = point.testPointInfo?.parameter;
  if (toleranceUnitMismatch(point.uutTolerance || sessionData.uutTolerance, uutNominal?.unit, unitSystem)) return null;
  if (!uutNominal || !isFilledNumber(uutNominal.value)) {
    return null;
  }

  // Reconcile against the session masters so the sidebar's per-point metrics use
  // the same orphan-/duplicate-free instance set the open point's budget does.
  const tmdeTolerancesData = refreshTmdeInstancesFromMasters(reconcileTmdeInstances(
    point.tmdeTolerances || [],
    sessionData?.tmdes || [],
  ), sessionData?.tmdes || []);
  const manualComponents = resolvePointBudgetComponents(
    point,
    sessionData,
  );
  if (manualComponents.some(c => c.pendingReason || c.inlineValidation) || getUutResolutionComponent(point.uutTolerance || sessionData.uutTolerance, uutNominal)?.pendingReason) return null;
  if (tmdeTolerancesData.some(tmde => {
    const symbol = Object.entries(point.variableMappings || {}).find(([, name]) => name === tmde.variableType)?.[0];
    const nominal = point.measurementType === "derived" ? (point.variableNominals?.[symbol] || tmde.measurementPoint) : uutNominal;
    return getBudgetComponentsFromTolerance(tmde, nominal || {}).some(c => c.pendingReason);
  })) return null;
  const derivedNominalValue = parseFloat(uutNominal.value);
  const derivedNominalUnit = uutNominal.unit;
  const targetUnitInfo = derivedNominalUnit ? unitSystem.units[derivedNominalUnit] : { to_si: 1 };
  if (!targetUnitInfo || isNaN(targetUnitInfo.to_si)) return null;

  let combinedUncertaintyPPM = NaN;
  let combinedUncertaintyAbsoluteBase = NaN;
  let effectiveDof = Infinity;
  let calculatedNominalValue;
  const componentsForBudgetTable = [];

  try {
    if (point.measurementType === "derived") {
      const hasVariables =
        point.variableMappings &&
        Object.keys(point.variableMappings).length > 0;
      if (
        hasVariables &&
        tmdeTolerancesData.length === 0 &&
        manualComponents.length === 0
      ) {
        return null;
      }

      // Empty-valued sources are SKIPPED by calculateDerivedUncertainty, and a
      // variable left with no valued source surfaces as `missingInputs` below.
      // So we no longer bail just because ONE of several additive sources on a
      // variable is still being entered — that previously blanked the whole
      // risk row the instant a second TMDE was assigned.
      const derivedCalculationResult = calculateDerivedUncertainty(
        point.equationString,
        point.variableMappings,
        tmdeTolerancesData,
        // Derived points no longer need TMDE assignment rows: their input
        // nominals live on the point while linked TMDE/manual components carry
        // the uncertainty. Keep the nominal-only variable values available to
        // the pure sidebar calculator just like the open-point hook does.
        {
          ...uutNominal,
          variableNominals: point.variableNominals || {},
        },
        manualComponents,
        {
          // Match the open-point calculator: an equation's output must have
          // the selected point unit before any live sidebar total is shown.
          strictUnitValidation: true,
          allowFiniteDifference:
            point.budgetPropagationMethod === "montecarlo",
        },
      );
      const monteCarloCanReplaceDegenerateTaylor =
        point.budgetPropagationMethod === "montecarlo" &&
        derivedCalculationResult.degenerate &&
        Array.isArray(derivedCalculationResult.breakdown) &&
        derivedCalculationResult.breakdown.length > 0;
      if (
        derivedCalculationResult.missingInputs ||
        (derivedCalculationResult.error && !monteCarloCanReplaceDegenerateTaylor)
      ) {
        return null;
      }

      const { combinedUncertaintyNative, breakdown: derivedBreakdown } =
        derivedCalculationResult;
      if (isNaN(combinedUncertaintyNative) && !monteCarloCanReplaceDegenerateTaylor) return null;
      calculatedNominalValue = derivedCalculationResult.nominalResult;

      // Unified SIGNED contributions in base SI (equation inputs + non-mapped
      // manual components), combined with the optional correlation matrix. Must
      // stay identical to useUncertaintyCalculation so sidebar metrics match the
      // open point.
      const inputCorrelations = Object.keys(point.sourceCorrelations || {}).length ? resolveSourceCorrelations(
        buildCorrelationSourceGroups(derivedBreakdown, tmdeTolerancesData, manualComponents, point.variableMappings),
        point.sourceCorrelations || {}, point.inputCorrelations || {},
      ) : point.inputCorrelations || {};
      const signedContribsBase = [];
      const additionalSignedContribsBase = [];
      derivedBreakdown.forEach((item) => {
        signedContribsBase.push({
          id: item.componentId,
          contribution: item.contribution_base_signed,
        });
      });
      (manualComponents || []).forEach((comp) => {
        const varType = comp.variableType || comp.name;
        const isMappedVariable = Boolean(inputSymbol(comp, point.variableMappings)) || Object.values(
          point.variableMappings || {},
        ).includes(varType);
        if (!isMappedVariable) {
          const absUncBase =
            componentStandardUncertaintyBase(comp, derivedNominalValue, derivedNominalUnit);
          if (!isNaN(absUncBase)) {
            signedContribsBase.push({ id: varType, contribution: absUncBase });
            additionalSignedContribsBase.push({
              id: varType,
              contribution: absUncBase,
            });
          }
        }
      });

      const uutResComp = getUutResolutionComponent(
        point.uutTolerance || sessionData.uutTolerance,
        uutNominal,
      );
      if (uutResComp) {
        const absUncBase =
          (uutResComp.value / 1e6) * Math.abs(derivedNominalValue) * targetUnitInfo.to_si;
        if (!isNaN(absUncBase)) {
          signedContribsBase.push({
            id: uutResComp.componentId,
            contribution: absUncBase,
          });
          additionalSignedContribsBase.push({
            id: uutResComp.componentId,
            contribution: absUncBase,
          });
        }
      }

      combinedUncertaintyAbsoluteBase = combineWithCorrelation(
        signedContribsBase,
        inputCorrelations,
      );
      effectiveDof = Infinity;

      // Layer 3: a fresh Monte Carlo summary (hash-matched to the point's
      // CURRENT inputs) supersedes the first-order numbers for MC-mode
      // points. u_c comes from the empirical distribution and the expanded
      // uncertainty from the shortest-95% interval half-width, so TUR — and,
      // below, PFA/PFR — reflect the actual (possibly asymmetric) output
      // distribution. A stale or absent summary falls through to the linear
      // numbers; computePointRiskMetrics flags that as mcStale.
      if (point.budgetPropagationMethod === "montecarlo") {
        const inputs = derivedBreakdown.map((item) => ({
            symbol: item.variable,
            componentId: item.componentId,
            meanBase: unitSystem.toBaseUnit(item.nominal, item.unit),
            standardUncertaintyBase: item.ui_absolute_base,
        }));
        const trials = normalizeRisk8MonteCarloTrials(point.monteCarloTrials);
        const hash = risk8MonteCarloInputHash({
          equationString: point.equationString,
          inputs,
          correlations: inputCorrelations,
          trials,
        });
        const result =
          point.risk8MonteCarloResult?.hash === hash
            ? point.risk8MonteCarloResult
            : runRisk8EquationMonteCarlo({
                equationString: point.equationString,
                inputs,
                correlations: inputCorrelations,
                trials,
              });
        combinedUncertaintyAbsoluteBase = combineWithCorrelation(
          [
            {
              id: "risk8_monte_carlo_uncertainty",
              contribution: result.standardUncertaintyBase,
            },
            ...additionalSignedContribsBase,
          ],
          inputCorrelations,
        );
      }
    } else {
      // Direct measurement.
      let totalVariancePPM = 0;
      let totalVarianceBase = 0;
      tmdeTolerancesData.forEach((tmde) => {
        const quantity = tmde.quantity || 1;
        const toleranceSource = tmde.tolerance || tmde;
        const components = getBudgetComponentsFromTolerance(
          toleranceSource,
          uutNominal,
        );
        components.forEach((comp) => {
          if (!comp.isBaseUnitValue) {
            totalVariancePPM += comp.value ** 2 * quantity;
          }
          const compBase = componentStandardUncertaintyBase(
            comp,
            derivedNominalValue,
            derivedNominalUnit,
          );
          if (Number.isFinite(compBase)) {
            totalVarianceBase += compBase ** 2 * quantity;
          }
          componentsForBudgetTable.push({ ...comp, quantity });
        });
      });
      manualComponents.forEach((comp) => {
        if (!comp.isBaseUnitValue) totalVariancePPM += comp.value ** 2;
        const compBase = componentStandardUncertaintyBase(
          comp,
          derivedNominalValue,
          derivedNominalUnit,
        );
        if (Number.isFinite(compBase)) totalVarianceBase += compBase ** 2;
        componentsForBudgetTable.push(comp);
      });

      const uutResComp = getUutResolutionComponent(
        point.uutTolerance || sessionData.uutTolerance,
        uutNominal,
      );
      if (uutResComp) {
        if (!uutResComp.isBaseUnitValue) {
          totalVariancePPM += uutResComp.value ** 2;
        }
        const compBase = componentStandardUncertaintyBase(
          uutResComp,
          derivedNominalValue,
          derivedNominalUnit,
        );
        if (Number.isFinite(compBase)) totalVarianceBase += compBase ** 2;
        componentsForBudgetTable.push({ ...uutResComp, quantity: 1 });
      }

      if (componentsForBudgetTable.length === 0) return null;

      // ── frmUncertaintyBudget › RecalculateBudget; frmCalEquationUncertainty › EffectiveDegreesFreedomFromDenom ──
      combinedUncertaintyPPM = Math.sqrt(totalVariancePPM);
      combinedUncertaintyAbsoluteBase = Math.sqrt(totalVarianceBase);

      const numerator = Math.pow(combinedUncertaintyAbsoluteBase, 4);
      const denominator = componentsForBudgetTable.reduce((sum, comp) => {
        const dof =
          comp.dof === Infinity ||
          comp.dof == null ||
          isNaN(parseFloat(comp.dof))
            ? Infinity
            : parseFloat(comp.dof);
        const compBase = componentStandardUncertaintyBase(
          comp,
          derivedNominalValue,
          derivedNominalUnit,
        );
        return dof === Infinity ||
          dof <= 0 ||
          !Number.isFinite(compBase) ||
          compBase === 0
          ? sum
          : sum + Math.pow(compBase, 4) / dof;
      }, 0);
      effectiveDof = denominator > 0 ? numerator / denominator : Infinity;
      // ── end ──

      const derivedNominalInBase = unitSystem.toBaseUnit(
        derivedNominalValue,
        derivedNominalUnit,
      );
      if (!isNaN(derivedNominalInBase) && derivedNominalInBase !== 0) {
        combinedUncertaintyPPM =
          (combinedUncertaintyAbsoluteBase /
            Math.abs(derivedNominalInBase)) *
          1e6;
      }
    }

    if (isNaN(combinedUncertaintyAbsoluteBase)) return null;

    const confidencePercent =
      parseFloat(sessionData.uncReq?.uncertaintyConfidence) || 95;
    const probability = 1 - (1 - confidencePercent / 100) / 2;
    const manualCoverageFactor =
      point.coverageFactorMode === "manual"
        ? parseFloat(point.coverageFactorOverride)
        : null;
    // Risk uses the final budget's coverage factor → the "final" group's flag.
    const applyEffectiveDof =
      (point.useEffectiveDofByGroup || {}).final !== false;
    const kValue =
      Number.isFinite(manualCoverageFactor) && manualCoverageFactor > 0
        ? manualCoverageFactor
        : !applyEffectiveDof || effectiveDof === Infinity || isNaN(effectiveDof)
        ? normalQuantile(probability)
        : getKValueFromTDistribution(effectiveDof, probability);

    // Empirical expanded uncertainty: half-width of the shortest coverage
    // interval (correct for asymmetric outputs); k follows as its ratio to u.
    const expandedBase = kValue * combinedUncertaintyAbsoluteBase;

    return {
      combined_uncertainty_absolute_base: combinedUncertaintyAbsoluteBase,
      expanded_uncertainty_absolute_base: expandedBase,
      calculated_nominal_value: calculatedNominalValue,
      k_value: kValue,
      mcSummary: null,
    };
  } catch {
    return null;
  }
}

// Refresh the display fields immediately after a bulk budget paste. The normal
// selected-point hook persists these values when a point is opened, but a bulk
// operation must not require opening every destination before its Std./Exp.
// uncertainty columns become current.
export function recalculatePointUncertaintyFields(point, sessionData) {
  const results = computeUncertaintyForPoint(point, sessionData);
  if (!results) {
    return {
      ...point,
      combined_uncertainty: null,
      combined_uncertainty_absolute_base: null,
      expanded_uncertainty: null,
      expanded_uncertainty_absolute_base: null,
      k_value: null,
    };
  }
  return {
    ...point,
    combined_uncertainty_absolute_base:
      results.combined_uncertainty_absolute_base,
    expanded_uncertainty_absolute_base:
      results.expanded_uncertainty_absolute_base,
    k_value: results.k_value,
  };
}

// Shared source edits refresh unopened points as well as the active budget.
export function updateSharedDynamicDefinition(session, definition) {
  const next = updateDynamicDefinition(session, definition);
  return { ...next, testPoints: next.testPoints.map(point =>
    (point.components || []).some(c => c.dynamicDefinitionId === definition.id)
      ? recalculatePointUncertaintyFields({ ...point, calculatedBudgetComponents: [], calculatedBudgetGroups: [],
          is_detailed_uncertainty_calculated: false, mcSummary: null, risk8MonteCarloResult: null }, next)
      : point) };
}

// --- Pure risk (mirrors useRiskCalculation limit derivation + core metrics) ---
// Returns { pfa, pfr, tur, tar } (pfa/pfr as percentages) or null.
// onStatus preserves engine explanations even when no numeric summary exists.
export function computePointRiskMetrics(
  point, sessionData, includeGuardband = false, onStatus, onUncertainty,
) {
  if (!point || !sessionData) return null;
  sessionData = sessionForPoint(point, sessionData);
  const uutNominal = point.testPointInfo?.parameter;
  if (toleranceUnitMismatch(point.uutTolerance || sessionData.uutTolerance, uutNominal?.unit, unitSystem)) return null;
  if (!uutNominal || !isFilledNumber(uutNominal.value)) {
    return null;
  }

  const calcResults = computeUncertaintyForPoint(point, sessionData);
  onUncertainty?.(calcResults);
  if (!calcResults) return null;

  let uutToleranceData = point.uutTolerance || sessionData.uutTolerance || {};
  const nominalValue = parseFloat(uutNominal.value);
  const singleSided = uutToleranceData.singleSided || uutToleranceData.tolerances?.singleSided;
  if (singleSided) {
    // Excel equivalent: frmUUTTolerance.cmdSave_Click writes the inward-rounded
    // direct limit to MAIN, in measurement units, before the risk backend runs.
    // Work on a local copy: the authored limit remains editable in its own unit.
    const limits = getAbsoluteLimits(uutToleranceData, uutNominal);
    const rawLimit = singleSided.direction === "low" ? limits.rawLow : limits.rawHigh;
    if (rawLimit == null || String(rawLimit).trim() === "") return null;
    const limit = Number(rawLimit);
    if (!Number.isFinite(limit)) return null;
    uutToleranceData = {
      ...uutToleranceData,
      singleSided: { ...singleSided, limit, unit: uutNominal.unit },
    };
  }

  // Risk 8.0 types 5/6: without a measured value there is no TUR, REOP, PFR,
  // or TAR calculation. Run the approved PFA-only acceptance-boundary method
  // before the legacy two-sided limit derivation (which requires both limits
  // and would otherwise discard this valid tolerance case).
  if (isUnknownMeasurementTolerance(uutToleranceData)) {
    const targetUnitInfo = uutNominal.unit ? unitSystem.units[uutNominal.unit] : { to_si: 1 };
    const reqPFA = parseFloat(sessionData.uncReq?.reqPFA) / 100;
    if (!targetUnitInfo || !Number.isFinite(targetUnitInfo.to_si)) return null;

    const expandedUncertaintyNative =
      calcResults.expanded_uncertainty_absolute_base / targetUnitInfo.to_si;
    const bias = resolveMeasurementBias({ ...point, uutTolerance: uutToleranceData }, sessionData, undefined, { includeSources: false });
    if (bias.error) { onStatus?.({ core: "Bias input error", gb: "Bias input error", interval: "Bias input error", message: bias.error }); return null; }
    const boundary = computeUnknownMeasurementBoundary8({
      tolerance: uutToleranceData,
      calBias: bias.calBias,
      uCalNative: expandedUncertaintyNative,
      reqPFA,
      resolution: resolveResolutionNative(uutToleranceData, uutNominal.unit),
    });
    onStatus?.(riskStatusFromResult(boundary));
    const summary = toUnknownMeasurementSummary(boundary);
    return summary ? { ...summary, mcStale: false } : null;
  }

  const knownSingleSided = isKnownMeasurementTolerance(uutToleranceData);

  // Derive acceptance limits from the UUT tolerance + nominal.
  let LLow;
  let LUp;
  try {
    if (knownSingleSided) {
      const singleSided =
        uutToleranceData.singleSided || uutToleranceData.tolerances?.singleSided;
      const limit = Number(singleSided?.limit);
      if (!Number.isFinite(limit)) return null;
      LLow = singleSided.direction === "low" ? limit : NaN;
      LUp = singleSided.direction === "low" ? NaN : limit;
    } else {
      const { breakdown } = calculateUncertaintyFromToleranceObject(
        uutToleranceData,
        uutNominal,
      );
      const specComponents = (breakdown || []).filter(
        (comp) =>
          comp.absoluteHigh !== undefined && comp.absoluteLow !== undefined,
      );
      if (specComponents.length === 0) return null;
      const totalHighDeviation = specComponents.reduce(
        (sum, comp) => sum + (comp.absoluteHigh - nominalValue),
        0,
      );
      const totalLowDeviation = specComponents.reduce(
        (sum, comp) => sum + (comp.absoluteLow - nominalValue),
        0,
      );
      LUp = nominalValue + totalHighDeviation;
      LLow = nominalValue + totalLowDeviation;
      // Mirror the workbook: snap the acceptance band inward to the UUT's
      // measuring resolution before computing risk.
      ({ low: LLow, high: LUp } = snapLimitsToResolution(
        LLow,
        LUp,
        resolveResolutionNative(uutToleranceData, uutNominal.unit),
      ));
    }
  } catch {
    return null;
  }

  if (knownSingleSided) {
    if (Number.isFinite(LLow) === Number.isFinite(LUp)) return null;
  } else if (!Number.isFinite(LLow) || !Number.isFinite(LUp) || LUp <= LLow) {
    // Excel equivalent: tolerance form inward rounding must leave a valid band
    // for UpdateToleranceOutputs. Never recover the pre-rounding limits: that
    // would publish risk for a window the instrument cannot implement.
    onStatus?.({ core: "bad input", gb: "solution not found", interval: "solution not found" });
    return null;
  }

  const reliability = parseFloat(sessionData.uncReq?.reliability) / 100;
  const turNeeded = parseFloat(sessionData.uncReq?.neededTUR);
  const calInt = parseFloat(sessionData.uncReq?.calInt);
  const assumedReliability =
    parseFloat(sessionData.uncReq?.measRelCalcAssumed) / 100;
  const measRelCalc = Number.isFinite(assumedReliability)
    ? assumedReliability
    : reliability;
  // Workbook V8.02: core risk needs the assumed reliability, not the mitigation
  // target. The target matters here only when it stands in for a blank assumption.
  if (!Number.isFinite(assumedReliability) && !(reliability > 0 && reliability < 1)) return null;

  const nominalUnit = uutNominal.unit;
  // Blank units are a coherent native-number frame (scale 1); unknown named units still fail.
  const targetUnitInfo = nominalUnit ? unitSystem.units[nominalUnit] : { to_si: 1 };
  if (!targetUnitInfo || isNaN(targetUnitInfo.to_si)) return null;

  const uCal_Native =
    calcResults.combined_uncertainty_absolute_base / targetUnitInfo.to_si;
  const U_Native =
    calcResults.expanded_uncertainty_absolute_base / targetUnitInfo.to_si;
  const calculatedAverage = parseFloat(calcResults.calculated_nominal_value);
  // Direct points have no derived calculated nominal. Use the actual test
  // point value instead of silently recentering their risk calculation at 0.
  let riskAverage = Number.isFinite(calculatedAverage)
    ? calculatedAverage
    : nominalValue;
  // Layer 3: for MC-mode points the MC mean is the corrected estimate of the
  // measurand (JCGM 101) — it carries the nonlinear ½f″u² shift that
  // f(nominals) misses. Center every risk metric on it, mirroring
  // useRiskCalculation so the sidebar matches the open panel.
  if (calcResults.mcSummary) {
    const mcMeanNative = unitSystem.fromBaseUnit(
      calcResults.mcSummary.meanBase,
      nominalUnit,
    );
    if (Number.isFinite(mcMeanNative)) riskAverage = mcMeanNative;
  }

  // Freeze the physical measurement before applying an authored UUT population
  // shift. TUR/TAR use this value; riskAverage is the separate mean normalized
  // into workbook K. System bias travels independently to L, never into TUR.
  const measurementAverage = riskAverage;
  const bias = resolveMeasurementBias({ ...point, uutTolerance: uutToleranceData }, sessionData, riskAverage, { includeSources: false, limits: { lower: LLow, upper: LUp } });
  if (bias.error) {
    // Clear all sidebar risk outputs together; invalid bias is not zero risk.
    onStatus?.({ core: "Bias input error", gb: "Bias input error", interval: "Bias input error", message: bias.error });
    return null;
  }
  riskAverage = bias.riskAverage;
  const tmdeLimits = computePointTmdeLimits(point, sessionData);
  const tmdeToleranceLow_Native = tmdeLimits.low == null ? NaN : tmdeLimits.low - nominalValue;
  const tmdeToleranceHigh_Native = tmdeLimits.high == null ? NaN : tmdeLimits.high - nominalValue;
  const tarResult = calcTAR(
    uutNominal.value,
    measurementAverage,
    LLow,
    LUp,
    nominalValue + tmdeToleranceLow_Native,
    nominalValue + tmdeToleranceHigh_Native,
  );
  const turResult = calcTUR(
    uutNominal.value,
    measurementAverage,
    LLow,
    LUp,
    U_Native,
  );

  const knownTwoSided = isKnownTwoSidedTolerance(
    nominalValue,
    LLow,
    LUp,
  );
  // Invalid geometry must not fall through to the retired probability managers.
  if (!knownSingleSided && !knownTwoSided) {
    onStatus?.({ core: "bad input", gb: "solution not found", interval: "solution not found" });
    return null;
  }
  if (knownSingleSided || knownTwoSided) {
    const sharedRisk8Inputs = {
      nominal: nominalValue,
      riskAverage,
      calBias: bias.calBias,
      expandedUncertaintyNative: U_Native,
      tur: turResult,
      assumedReop: measRelCalc,
      requiredReop: reliability,
      turNeeded,
      reqPFA: parseFloat(sessionData.uncReq?.reqPFA) / 100,
      initialGB: parseFloat(sessionData.uncReq?.guardBandMultiplier),
      originalInterval: calInt,
      resolution: resolveResolutionNative(uutToleranceData, nominalUnit),
    };
    const result = knownSingleSided
      ? computeKnownMeasurementRisk8({
          ...sharedRisk8Inputs,
          tolerance: uutToleranceData,
        })
      : computeKnownTwoSidedRisk8({
          ...sharedRisk8Inputs,
          lowerLimit: LLow,
          upperLimit: LUp,
        });
    onStatus?.(riskStatusFromResult(result));
    const summary = toKnownMeasurementSummary(result);
    if (!summary) return null;
    return {
      ...summary,
      tmdeLimits,
      tar: tmdeLimits.span > 0 && Number.isFinite(Number(tarResult)) ? Number(tarResult) : undefined,
      mcStale: false,
    };
  }

  const pfaArr = PFAMgr(
    uutNominal.value,
    riskAverage,
    LLow,
    LUp,
    uCal_Native,
    reliability,
    turResult,
    turNeeded,
  );
  const pfrArr = PFRMgr(
    uutNominal.value,
    riskAverage,
    LLow,
    LUp,
    uCal_Native,
    reliability,
    turResult,
    turNeeded,
  );

  const toNum = (v) => {
    const n = parseFloat(v);
    return isNaN(n) ? undefined : n;
  };

  let pfa = toNum(pfaArr?.[0]);
  let pfr = toNum(pfrArr?.[0]);
  const tur = toNum(turResult);
  const tar = toNum(tarResult);

  // --- Layer 3: empirical PFA/PFR for MC-mode points with a fresh summary ---
  // Quadrant counting against the actual measurement-error distribution
  // replaces the bivariate-normal integrals. The UUT bias prior stays normal
  // (same deconvolution), so for a normal error distribution these converge
  // to the closed forms above.
  const mcSummary = calcResults.mcSummary || null;
  let riskMethod = "closedform";
  let errorQuantilesNative = null;
  if (mcSummary) {
    errorQuantilesNative = mcSummary.quantiles.map(
      (q) => (q - mcSummary.meanBase) / targetUnitInfo.to_si,
    );
    const empirical = computeEmpiricalRisk({
      average: riskAverage,
      LLow,
      LUp,
      uCal: uCal_Native,
      errorQuantiles: errorQuantilesNative,
      reliability,
      tur: turResult,
      reqTur: turNeeded,
    });
    if (empirical) {
      pfa = empirical.pfa;
      pfr = empirical.pfr;
      riskMethod = "empirical";
    }
  }
  const mcStale = false;

  // --- Guardband (mirrors useRiskCalculation lines ~315-399) ---
  // Iterative/convergent, so only computed when requested by the caller to keep
  // the sidebar map cheap. Returns the guardbanded limits, multiplier, and the
  // post-guardband PFA/PFR.
  let guardband;
  if (includeGuardband) {
    const pfaRequired = parseFloat(sessionData.uncReq?.reqPFA) / 100;
    if (!isNaN(pfaRequired) && pfaRequired > 0) {
      // Measurement resolution converted into the nominal unit's grid (the unit
      // the limits live in) so the guard-band rounding matches the workbook.
      const safeRes = resolveResolutionNative(uutToleranceData, nominalUnit);

      try {
        let gbLow;
        let gbHigh;
        let gbPfa;
        let gbPfr;
        if (riskMethod === "empirical" && errorQuantilesNative) {
          // Empirical inversion: guard each limit proportionally to the error
          // mass that can push an out-of-tolerance unit past it — asymmetric
          // whenever the error distribution is.
          const gb = findEmpiricalGuardBand({
            pfaRequired,
            average: riskAverage,
            LLow,
            LUp,
            uCal: uCal_Native,
            errorQuantiles: errorQuantilesNative,
            reliability,
            tur: turResult,
            reqTur: turNeeded,
          });
          if (!gb) throw new Error("empirical guard band failed");
          gbLow = resDwn(gb.gbLow, safeRes);
          gbHigh = resUp(gb.gbUp, safeRes);
          const empGb = computeEmpiricalRisk({
            average: riskAverage,
            LLow,
            LUp,
            accLow: gbLow,
            accUp: gbHigh,
            uCal: uCal_Native,
            errorQuantiles: errorQuantilesNative,
            reliability,
            tur: turResult,
            reqTur: turNeeded,
          });
          gbPfa = empGb ? empGb.pfa : undefined;
          gbPfr = empGb ? empGb.pfr : undefined;
        } else {
          const lowMgr = gbLowMgr(
            pfaRequired,
            uutNominal.value,
            riskAverage,
            LLow,
            LUp,
            uCal_Native,
            reliability,
          );
          const upMgr = gbUpMgr(
            pfaRequired,
            uutNominal.value,
            riskAverage,
            LLow,
            LUp,
            uCal_Native,
            reliability,
          );
          gbLow = resDwn(lowMgr[0], safeRes);
          gbHigh = resUp(upMgr[0], safeRes);
          const gbPfaArr = PFAwGBMgr(
            uutNominal.value,
            riskAverage,
            LLow,
            LUp,
            uCal_Native,
            reliability,
            gbLow,
            gbHigh,
          );
          const gbPfrArr = PFRwGBMgr(
            uutNominal.value,
            riskAverage,
            LLow,
            LUp,
            uCal_Native,
            reliability,
            gbLow,
            gbHigh,
          );
          gbPfa = toNum(gbPfaArr?.[0]);
          gbPfr = toNum(gbPfrArr?.[0]);
        }
        const gbMult = GBMultMgr(
          pfaRequired,
          uutNominal.value,
          riskAverage,
          LLow,
          LUp,
          gbLow,
          gbHigh,
        );
        const gbMultNum = toNum(gbMult);
        const [gbCalInt] =
          Number.isFinite(calInt) && Number.isFinite(measRelCalc)
            ? CalIntwGBMgr(
                uutNominal.value,
                riskAverage,
                LLow,
                LUp,
                uCal_Native,
                reliability,
                measRelCalc,
                gbLow,
                gbHigh,
                turResult,
                turNeeded,
                calInt,
              )
            : [];
        const [noGbCalInt] =
          Number.isFinite(calInt) && Number.isFinite(measRelCalc)
            ? CalIntMgr(
                uutNominal.value,
                riskAverage,
                LLow,
                LUp,
                uCal_Native,
                reliability,
                measRelCalc,
                turResult,
                turNeeded,
                calInt,
                pfaRequired,
              )
            : [];
        const [noGbMeasRel] =
          Number.isFinite(calInt) && Number.isFinite(measRelCalc)
            ? CalRelMgr(
                uutNominal.value,
                riskAverage,
                LLow,
                LUp,
                uCal_Native,
                reliability,
                measRelCalc,
                turResult,
                turNeeded,
                calInt,
                pfaRequired,
              )
            : [];
        guardband = {
          gbLow: toNum(gbLow),
          gbHigh: toNum(gbHigh),
          gbMult: gbMultNum !== undefined ? gbMultNum * 100 : undefined,
          gbPfa: gbPfa !== undefined ? gbPfa * 100 : undefined,
          gbPfr: gbPfr !== undefined ? gbPfr * 100 : undefined,
          gbCalInt: toNum(gbCalInt),
          noGbCalInt: toNum(noGbCalInt),
          noGbMeasRel:
            toNum(noGbMeasRel) !== undefined
              ? toNum(noGbMeasRel) * 100
              : undefined,
        };
      } catch {
        guardband = undefined;
      }
    }
  }

  return {
    pfa: pfa !== undefined ? pfa * 100 : undefined,
    pfr: pfr !== undefined ? pfr * 100 : undefined,
    tur,
    tar,
    tmdeLimits,
    // "empirical" when an MC-mode point's fresh summary drove PFA/PFR;
    // mcStale marks an MC-mode point falling back to closed-form numbers
    // because its summary is missing or out of date (UI shows a re-simulate
    // hint).
    riskMethod,
    mcStale,
    ...(guardband || {}),
  };
}

// Evaluate once per point and retain engine statuses alongside the numeric map.
// Existing consumers keep the original metrics-only/null contract below.
export function computeRiskEvaluationMap(points, sessionData, includeGuardband = false) {
  const metrics = {};
  const statuses = {};
  const uncertainties = {};
  (points || []).forEach((point) => {
    uncertainties[point.id] = null;
    metrics[point.id] = computePointRiskMetrics(
      point, sessionData, includeGuardband,
      (status) => { statuses[point.id] = status; },
      (result) => { uncertainties[point.id] = result; },
    );
  });
  // Display uncertainty and risk from this same evaluation. Waiting for the
  // active budget to save its totals produces an intermediate stale/blank
  // uncertainty cell and a second column resize after every budget edit.
  return { metrics, statuses, uncertainties };
}

export function computeRiskMetricsMap(points, sessionData, includeGuardband = false) {
  return computeRiskEvaluationMap(points, sessionData, includeGuardband).metrics;
}
