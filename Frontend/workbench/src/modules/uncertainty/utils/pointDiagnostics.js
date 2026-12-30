import { isUutBudgetSource } from "./budgetInstrumentSource";
import { groupDigits } from "./digitGrouping";
import { toleranceUnitMismatch, budgetUnitMismatch } from "./incompleteBudget";
import { getPointRequirementOverrides, sessionForPoint } from "./pointRequirements";
import { resolvePointBudgetComponents } from "./resolvePointBudgetComponents";
import { getMitigationDiagnostics, explainRiskConstraint } from "./mitigationDiagnostics";
import {
  calculateDerivedUncertainty,
  calculateUncertaintyFromToleranceObject,
  getUnitDisplayLabel,
  resolveResolutionNative,
  snapLimitsToResolution,
  unitSystem,
} from "./uncertaintyMath";
import { getInstrumentRangeRows } from "./instrumentFunctionSelection";
import { assessRangeCompatibility } from "./tmdeCompatibility";
import { formatRangeLabel } from "./rangeFormatting";
import { reconcileTmdeInstances } from "./tmdeReconcile";
import {
  getBudgetComponentsFromTolerance,
  getUutResolutionComponent,
} from "../features/analysis/utils/budgetUtils";
import {
  isUnknownMeasurementTolerance,
  getSingleSidedTolerance,
} from "./risk8/unknownMeasurementRisk8";
import {
  isKnownMeasurementTolerance,
  validateKnownSingleSidedGeometry,
} from "./risk8/knownMeasurementRisk8";

const filled = (v) => v !== "" && v != null && Number.isFinite(Number(v));
const label = (nominal) =>
  `${groupDigits(nominal.value)} ${getUnitDisplayLabel(nominal.unit)}`;
// Budget sources already identify a specific qualifier leaf. Do not require the
// user to duplicate its labels on the measurement point to keep that selection.
const selectedBudgetRangeOptions = { requirePointQualifier: false };

export function getBudgetRangeWarnings({
  components = [],
  measurementType = "direct",
  directNominal,
  qualifier = directNominal?.qualifier,
  groups = [],
  tmdes = [],
} = {}) {
  const nominals = new Map(
    groups
      .filter((g) => g.kind === "input")
      .map((g) => [
        String(g.variableType || g.variable || ""),
        g.nominalPoint || { value: g.nominalValue, unit: g.unit },
      ]),
  );
  const warnings = {};
  for (const component of components) {
    if (!component?.isBudgetInstance || !component.tmdeBudgetRangeId) continue;
    if (component.tmdeTransferSources) {
      for (const input of component.tmdeTransferSources) {
        const master=tmdes.find(t=>String(t.id)===String(input.sourceId));
        const range=master && getInstrumentRangeRows(master, { rangeIds: [input.rangeId] }).find(r=>String(r.rangeId)===String(input.rangeId) && String(r.functionId)===String(input.functionId));
        const reason=!range ? 'The linked TMDE range is missing.'
          : !assessRangeCompatibility(range,input.nominal,'transfer input',selectedBudgetRangeOptions).compatible
            ? `Saved reader input ${label(input.nominal)} is outside ${formatRangeLabel(range,{preferBounds:true})}.` : null;
        if (reason && !(warnings.final || []).some(w=>w.componentId===component.id && w.reason===reason)) {
          (warnings.final ||= []).push({componentId:component.id,name:component.name,reason});
        }
      }
      continue;
    }
    // A UUT uncertainty applies to the instrument, not to one of its ranges.
    if (isUutBudgetSource(component)) continue;
    const key =
      measurementType === "derived"
        ? String(component.variableType || "")
        : "final";
    const nominal =
      measurementType === "derived" ? nominals.get(key) : directNominal;
    if (!key || !filled(nominal?.value) || !nominal?.unit) continue;
    const sourceId = component.tmdeBudgetSourceId ?? component.sourceTmdeId;
    const source = tmdes.find((t) =>
      [t.id, t.sourceId, t.instrument?.id].some(
        (id) => id != null && String(id) === String(sourceId),
      ),
    );
    const rawRange =
      (source &&
        getInstrumentRangeRows(source, { flattenTolerances: true, rangeIds: [component.tmdeBudgetRangeId] }).find(
          (r) =>
            String(r.rangeId ?? r.id) === String(component.tmdeBudgetRangeId),
        )) || component.tmdeBudgetRange;
    if (!rawRange) continue;
    const range = {
      ...rawRange,
      min: rawRange.min ?? rawRange.value,
      max: rawRange.max ?? rawRange.value,
      unit: rawRange.unit || rawRange.functionUnit || "",
    };
    const compatibility = assessRangeCompatibility(
      range,
      { ...nominal, qualifier: nominal.qualifier ?? qualifier },
      "error source range",
      selectedBudgetRangeOptions,
    );
    if (compatibility.compatible) continue;
    const subject =
      measurementType === "derived"
        ? `Equation input ${key}`
        : "Measurement Point";
    (warnings[key] ||= []).push({
      componentId: component.id || component.componentId,
      name: component.name || "TMDE component",
      reason: range.qualifier ? compatibility.reason : `${subject} ${label(nominal)} does not fall within error source range: ${formatRangeLabel(range, { preferBounds: true })}. Choose a range that includes this value and has compatible units.`,
    });
  }
  return warnings;
}

// Readiness is derived from current inputs, never persisted calculation snapshots.
// Range/mismatch warnings are advisory: a user may intentionally explore them.
export function getPointDiagnosticEntries(
  point = {},
  session = {},
  { riskMetrics, riskStatus = {}, visibleColumns = {} } = {},
) {
  const warnings = [];
  const nominal = point.testPointInfo?.parameter || {};
  const tolerance = point.uutTolerance || session.uutTolerance || {};
  const add = (message, category = "input") => {
    if (!warnings.some(entry => entry.message === message)) warnings.push({ message, category });
  };
  if (tolerance.rangeSelection === "required") add("Several UUT ranges cover this point. Choose a range in Measurement Points or the uncertainty budget.");
  if (tolerance.qualifier) {
    const match = assessRangeCompatibility(tolerance, { ...nominal, qualifier: point.testPointInfo?.qualifier }, "UUT range");
    if (!match.compatible) add(`UUT: ${match.reason}`, "warning");
  }
  const unitError = toleranceUnitMismatch(tolerance, nominal.unit, unitSystem);
  if (unitError) add(`UUT tolerance ${unitError} Choose compatible measurement-point and UUT units to calculate limits, uncertainty, and risk.`);
  const specification = { ...tolerance, ...(tolerance.tolerances || tolerance.tolerance || {}) };
  const resolutionUnit = specification.resolutionUnit || specification.measuringResolutionUnit || specification.unit;
  if (filled(specification.resolution ?? specification.measuringResolution)) {
    const mismatch = budgetUnitMismatch(resolutionUnit, nominal.unit, unitSystem);
    if (mismatch) add(`UUT resolution ${mismatch}`, "warning");
  }
  const overrides = getPointRequirementOverrides(point, session);
  if (overrides.length) add(`Point requirements differ from session defaults: ${overrides.map(field => field.sidebarLabel).join(", ")}.`);
  session = sessionForPoint(point, session);
  const validNominal =
    filled(nominal.value) && Boolean(unitSystem.units[nominal.unit]);
  if (nominal.unavailableUnit) add(`The previously selected unit ${getUnitDisplayLabel(nominal.unavailableUnit)} is no longer defined in this Measurement Area. Choose a unit or keep Unassigned.`);
  if (!filled(nominal.value)) add("Enter a numeric measurement point value.");
  if (!unitSystem.units[nominal.unit])
    add("Choose a valid measurement point unit.");
  if (
    Array.isArray(point.associatedUutIds) &&
    point.associatedUutIds.length === 0
  )
    add("Assign a UUT using this point's UUT cell, then check its tolerance.");
  const tmdes = reconcileTmdeInstances(
    point.tmdeTolerances || [],
    session.tmdes || [],
  );
  const components = resolvePointBudgetComponents(point, session);
  components.filter(c => c.dynamicDefinitionId && c.pendingReason).forEach(c => add(`${c.name || "Dynamic uncertainty"}: ${c.pendingReason}`));
  const groups = [];
  if (point.measurementType === "derived") {
    if (!point.equationString?.trim())
      add("Enter the measurement equation in Uncertainty Budget.");
    else if (validNominal) {
      const result = calculateDerivedUncertainty(
        point.equationString,
        point.variableMappings || {},
        tmdes,
        { ...nominal, variableNominals: point.variableNominals || {} },
        components,
        {
          strictUnitValidation: true,
          allowFiniteDifference: point.budgetPropagationMethod === "montecarlo",
        },
      );
      if (result.missingInputs)
        add(
          `Enter a nominal value and unit for each equation input: ${(result.missingTypes || []).filter(Boolean).join(", ") || "map the equation variables first"}.`,
        );
      else if (
        result.error &&
        !(result.degenerate && point.budgetPropagationMethod === "montecarlo")
      )
        add(`Check the measurement equation: ${result.error}`, "warning");
      if (point.budgetPropagationMethod !== "montecarlo") {
        (result.warnings || []).forEach(message => add(message, "warning"));
      }
      if (
        Number.isFinite(result.nominalResult) &&
        Math.abs(result.nominalResult - Number(nominal.value)) >
          Math.max(Math.abs(Number(nominal.value) * 0.0001), 1e-9)
      ) {
        add(
          `Equation result ${groupDigits(Number(result.nominalResult.toPrecision(10)))} ${getUnitDisplayLabel(nominal.unit)} does not equal Measurement Point ${label(nominal)}. Review the input nominals or measurement point value.`, "warning",
        );
      }
    }
    for (const [symbol, type] of Object.entries(point.variableMappings || {})) {
      const value =
        point.variableNominals?.[symbol] ||
        point.variableNominals?.[type] ||
        tmdes.find((t) => t.variableType === type)?.measurementPoint;
      groups.push({
        kind: "input",
        variableType: type,
        nominalPoint: value || {},
      });
    }
  }
  Object.values(
    getBudgetRangeWarnings({
      components,
      measurementType: point.measurementType,
      directNominal: nominal,
      qualifier: point.testPointInfo?.qualifier,
      groups,
      tmdes: session.tmdes || [],
    }),
  )
    .flat()
    .forEach((w) => add(`${w.name}: ${w.reason}`, "warning"));
  if (validNominal) {
    const sources = [
      ...components,
      ...tmdes.flatMap((t) =>
        getBudgetComponentsFromTolerance(
          t.tolerance || t,
          point.measurementType === "derived"
            ? t.measurementPoint || nominal
            : nominal,
        ),
      ),
    ];
    const resolution = getUutResolutionComponent(tolerance, nominal);
    if (resolution) sources.push(resolution);
    if (!sources.length)
      add(
        "No error sources in this budget. Open Uncertainty Budget and use Add component for a TMDE specification, repeatability result, or manual source.",
      );
    else if (point.measurementType === "derived") {
      for (const group of groups) {
        if (
          group.variableType &&
          ![...components, ...tmdes].some(
            (source) => source.variableType === group.variableType,
          )
        )
          add(
            `Input ${group.variableType} has no error sources. Use Add component in that input's budget to include its uncertainty.`,
          );
      }
    }
    for (const source of sources) {
      if (source.pendingReason) add(`${source.name || "Error source"}: ${source.pendingReason}`);
      if (
        source.missingTolerance ||
        (!filled(source.value) && !filled(source.value_native))
      )
        add(
          `Set a numeric uncertainty or tolerance for ${source.name || "the unfinished error source"}.`,
        );
    }
    if (
      sources.length &&
      sources.every((s) => Number(s.value_native ?? s.value) === 0)
    )
      add(
        "All error sources have zero uncertainty. Enter the applicable source uncertainties to calculate risk.",
      );
    if (isKnownMeasurementTolerance(tolerance)) {
      if (!validateKnownSingleSidedGeometry(tolerance, nominal.value).ok)
        add(
          "Set the UUT single-sided limit below the measurement point for a lower limit, or above it for an upper limit.",
        );
    } else if (isUnknownMeasurementTolerance(tolerance)) {
      if (!filled(getSingleSidedTolerance(tolerance)?.limit))
        add("Enter the UUT single-sided acceptance limit.");
      const pfa = Number(session.uncReq?.reqPFA);
      if (!(pfa > 0 && pfa < 50))
        add(
          "Set PFA Required strictly between 0% and 50% for an unknown-measurement acceptance boundary.",
        );
    } else {
      const { breakdown = [] } = calculateUncertaintyFromToleranceObject(
        tolerance,
        nominal,
      );
      const specs = breakdown.filter(
        (c) => c.absoluteHigh !== undefined && c.absoluteLow !== undefined,
      );
      const n = Number(nominal.value);
      const { low, high } = snapLimitsToResolution(
        n + specs.reduce((s, c) => s + c.absoluteLow - n, 0),
        n + specs.reduce((s, c) => s + c.absoluteHigh - n, 0),
        resolveResolutionNative(tolerance, nominal.unit),
      );
      if (
        !specs.length ||
        !Number.isFinite(low) ||
        !Number.isFinite(high) ||
        high <= low
      )
        add(
          "Define a UUT tolerance with distinct lower and upper limits. Check that measuring resolution does not collapse the acceptance band.",
        );
    }
  }
  if (!isUnknownMeasurementTolerance(tolerance)) {
    const reliability = Number(session.uncReq?.reliability);
    if (!(reliability > 0 && reliability < 100))
      add(
        "Set REOP Required between 0% and 100% in session mitigation inputs.",
      );
    const assumed = session.uncReq?.measRelCalcAssumed;
    if (filled(assumed) && !(Number(assumed) > 0 && Number(assumed) < 100))
      add("Set Assumed REOP between 0% and 100% in session risk inputs.");
  }
  if (riskStatus.core === "Assumed REOP exceeds MAX REOP")
    add(explainRiskConstraint(riskStatus.core), "warning");
  if (riskStatus.core === "input exceeds MAX REOP")
    add(
      `Assumed REOP exceeds the maximum achievable REOP${Number.isFinite(riskStatus.maxReop) ? ` (${Number(riskStatus.maxReop.toPrecision(6))}%)` : ""} for this point. Review the assumed REOP, TUR, uncertainty, and tolerance.`, "warning",
    );
  if (riskMetrics === null && !warnings.length)
    add(
      "Risk could not be calculated from these inputs. Check the budget values, units, distributions and UUT acceptance limits in Uncertainty Budget.", "warning",
    );
  if (riskMetrics?.mcStale)
    add(
      "Monte Carlo results are out of date. Recalculate in Uncertainty Budget to refresh risk metrics.", "refresh",
    );
  getMitigationDiagnostics({
    metrics: riskMetrics,
    status: riskStatus,
    requirements: session.uncReq,
    visibleColumns,
    tolerance,
    includeCategories: true,
  }).forEach(entry => add(entry.message, entry.category));
  return warnings;
}

// Keep the text-only API for reports and existing calculation consumers.
export function getPointDiagnostics(...args) {
  return getPointDiagnosticEntries(...args).map(entry => entry.message);
}
