import { isUutBudgetSource } from "./budgetInstrumentSource";
import { groupDigits } from "./digitGrouping";
import { toleranceUnitMismatch, budgetUnitMismatch, relativeBudgetUnit } from "./incompleteBudget";
import { belongsToInput, inputSymbol } from "./budgetScope";
import { validateEquation } from "./equationValidation";
import { resolveMeasurementBias } from "./measurementBias";
import { getBiasToleranceFrame } from "./biasToleranceFrame";
import { getPointUutRanges, matchingPointRanges } from "./pointUutRange";
import { SYM_CENTER_LIMIT } from "./risk8/toleranceTypes8";
import { getPointRequirementOverrides, sessionForPoint } from "./pointRequirements";
import { resolvePointBudgetComponents } from "./resolvePointBudgetComponents";
import { assumedReopExceedsMaximum, getMitigationDiagnostics, explainRiskConstraint } from "./mitigationDiagnostics";
import {
  calculateDerivedUncertainty,
  calculateUncertaintyFromToleranceObject,
  getAbsoluteLimits,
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

// The mitigation targets that cannot be used. A blank one leaves the core risk
// alone; one with an impossible value is a mistake worth pointing out anyway.
const getMitigationTargetReasons = ({ reqPFA, reliability } = {}) => {
  const isBlank = (value) => value == null || String(value).trim() === "";
  const reasons = [];
  if (reqPFA !== undefined && !(filled(reqPFA) && Number(reqPFA) >= 0 && Number(reqPFA) < 100))
    reasons.push({ blank: isBlank(reqPFA), message: "Set PFA Required from 0% up to (but not including) 100% in session mitigation inputs." });
  if (!(filled(reliability) && Number(reliability) > 0 && Number(reliability) < 100))
    reasons.push({ blank: isBlank(reliability), message: "Set REOP Required between 0% and 100% in session mitigation inputs." });
  return reasons;
};
const label = (nominal) =>
  `${groupDigits(nominal.value)} ${nominal.unit ? getUnitDisplayLabel(nominal.unit) : ""}`.trim();
const present = (v) => v != null && String(v).trim() !== "";
const physicalUnit = (unit) => (unit && !relativeBudgetUnit(unit) && unitSystem.units[unit] ? unit : null);
// Compares two values that both carry no unit; never shown to the user.
const NO_UNIT = "(no unit)";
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
        String(g.variableType || g.variableSymbol || g.variable || ""),
        g.nominalPoint || { value: g.nominalValue, unit: g.unit },
      ]),
  );
  const warnings = {};
  const mappings = Object.fromEntries(groups.filter((g) => g.kind === "input" && g.variableSymbol)
    .map((g) => [g.variableSymbol, g.variableType || ""]));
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
        ? String(component.variableType || inputSymbol(component, mappings) || "")
        : "final";
    const nominal =
      measurementType === "derived" ? nominals.get(key) : directNominal;
    if (!key || !filled(nominal?.value)) continue;
    const sourceId = component.tmdeBudgetSourceId ?? component.sourceTmdeId;
    const source = tmdes.find((t) =>
      [t.id, t.sourceId, t.instrument?.id].some(
        (id) => id != null && String(id) === String(sourceId),
      ),
    );
    const liveRange =
      source &&
      getInstrumentRangeRows(source, { flattenTolerances: true, rangeIds: [component.tmdeBudgetRangeId] }).find(
        (r) =>
          String(r.rangeId ?? r.id) === String(component.tmdeBudgetRangeId),
      );
    const rawRange = liveRange || component.tmdeBudgetRange;
    if (!rawRange) continue;
    const authoredUnit = rawRange.unit || rawRange.functionUnit || "";
    // The row already says its instrument, range or units do not fit. The saved
    // copy of a deleted range must not add a second, outdated reason.
    if (component.pendingReason && (!liveRange || budgetUnitMismatch(authoredUnit, nominal.unit, unitSystem))) continue;
    // Without a point unit there is nothing to compare a physical range with.
    if (!nominal.unit && authoredUnit) continue;
    const range = {
      ...rawRange,
      min: rawRange.min ?? rawRange.value,
      max: rawRange.max ?? rawRange.value,
      // A range without a unit is evaluated in the measurement's own unit.
      unit: authoredUnit || nominal.unit || NO_UNIT,
    };
    const compatibility = assessRangeCompatibility(
      range,
      { ...nominal, unit: nominal.unit || NO_UNIT, qualifier: nominal.qualifier ?? qualifier },
      "error source range",
      selectedBudgetRangeOptions,
    );
    if (compatibility.compatible) continue;
    const subject =
      measurementType === "derived"
        ? `Equation input ${key}`
        : "Test Point";
    (warnings[key] ||= []).push({
      componentId: component.id || component.componentId,
      name: component.name || "TMDE component",
      reason: range.qualifier ? compatibility.reason.replaceAll(` ${NO_UNIT}`, "") : `${subject} ${label(nominal)} does not fall within error source range: ${formatRangeLabel({ ...range, unit: authoredUnit || nominal.unit || "" }, { preferBounds: true })}. Choose a range that includes this value and has compatible units.`,
    });
  }
  return warnings;
}

// Every equation input with the nominal it is evaluated at.
function pointInputGroups(point, tmdes = []) {
  if (point.measurementType !== "derived") return [];
  return Object.entries(point.variableMappings || {}).map(([symbol, type]) => ({
    kind: "input",
    variableSymbol: symbol,
    variableType: type,
    nominalPoint:
      point.variableNominals?.[symbol] ||
      (type && point.variableNominals?.[type]) ||
      tmdes.find((t) => belongsToInput(t, symbol, point.variableMappings))?.measurementPoint ||
      {},
  }));
}

/** Range warnings for one point. The budget headers and the point list share
 * this, so both name the same sources for the same reasons. */
export function getPointRangeWarnings(point = {}, session = {}, components = resolvePointBudgetComponents(point, session)) {
  const tmdes = reconcileTmdeInstances(point.tmdeTolerances || [], session.tmdes || []);
  return getBudgetRangeWarnings({
    components,
    measurementType: point.measurementType,
    directNominal: point.testPointInfo?.parameter || {},
    qualifier: point.testPointInfo?.qualifier,
    groups: pointInputGroups(point, tmdes),
    tmdes: [...(session.tmdes || []), ...tmdes],
  });
}

// An unfinished row differs from an explicit zero, which is a valid entry.
const isBlankManualSource = (source) => {
  if (!source.isInlineManual || Number(source.value_native ?? source.value) > 0) return false;
  const input = source.originalInput || {};
  if (input.inputMode === "standard") return !filled(input.standardUncertainty);
  return !filled(input.toleranceLimit) &&
    !Object.values(input.tolerance || {}).some((term) => [term?.high, term?.low, term?.value, term?.limit].some(filled));
};

// Limits are compared with the point in the point's own unit, as risk does.
const singleSidedInPointUnit = (tolerance, nominal) => {
  const single = getSingleSidedTolerance(tolerance);
  const limits = getAbsoluteLimits(tolerance, nominal);
  return { ...tolerance, singleSided: { ...single, unit: nominal.unit,
    limit: single.direction === "low" ? limits.rawLow : limits.rawHigh } };
};

// The two-sided model cannot place a mean on or beyond a tolerance limit.
const biasLeavesTolerance = (point, session) => {
  const bias = resolveMeasurementBias(point, session);
  const frame = !bias.error && getBiasToleranceFrame(point, session);
  return Boolean(frame) && Math.abs(bias.uutBias + bias.calBias) >= SYM_CENTER_LIMIT * frame.halfSpan;
};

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
  // Worth knowing, but never the reason that a result is missing.
  const advisories = new Set();
  const advise = (message, category = "warning") => { advisories.add(message); add(message, category); };
  const explained = () => warnings.some(entry => !advisories.has(entry.message));
  if (tolerance.rangeSelection === "required") add("Several UUT ranges cover this point. Choose a range in Test Points or the uncertainty budget.");
  const unitError = toleranceUnitMismatch(tolerance, nominal.unit, unitSystem);
  const uutRange = { ...tolerance,
    ...(tolerance.isSingleValue ? { min: tolerance.value ?? tolerance.min, max: tolerance.value ?? tolerance.min } : {}) };
  // An unqualified point still has to sit inside its UUT range. Leave blank
  // inputs and unit problems to their own messages.
  if (!unitError && filled(nominal.value) && unitSystem.units[nominal.unit] &&
    (tolerance.qualifier || (tolerance.unit && (present(uutRange.min) || present(uutRange.max))))) {
    const match = assessRangeCompatibility(uutRange, { ...nominal, qualifier: point.testPointInfo?.qualifier }, "UUT range");
    if (!match.compatible) advise(`UUT: ${match.reason}`);
  }
  if (unitError) add(`UUT tolerance: ${unitError} Choose compatible test point and UUT units to calculate limits, uncertainty, and risk.`);
  const specification = { ...tolerance, ...(tolerance.tolerances || tolerance.tolerance || {}) };
  const resolutionUnit = specification.resolutionUnit || specification.measuringResolutionUnit || specification.unit;
  if (!unitError && filled(specification.resolution ?? specification.measuringResolution) &&
    !getUutResolutionComponent(tolerance, nominal)?.pendingReason) {
    const mismatch = budgetUnitMismatch(resolutionUnit, nominal.unit, unitSystem);
    if (mismatch) advise(`UUT resolution: ${mismatch}`);
  }
  const overrides = getPointRequirementOverrides(point, session);
  if (overrides.length) advise(`Point requirements differ from session defaults: ${overrides.map(field => field.sidebarLabel).join(", ")}.`, "info");
  session = sessionForPoint(point, session);
  const validNominal =
    filled(nominal.value) && (!nominal.unit || Boolean(unitSystem.units[nominal.unit]));
  if (nominal.unavailableUnit) advise(`The previously selected unit ${getUnitDisplayLabel(nominal.unavailableUnit)} is no longer defined in this Measurement Area. Choose a unit or keep Unassigned.`, "input");
  if (!filled(nominal.value)) add("Enter a numeric test point value.");
  if (nominal.unit && !unitSystem.units[nominal.unit])
    add("Choose a valid test point unit.");
  const uutMissing = Array.isArray(point.associatedUutIds) && point.associatedUutIds.length === 0;
  if (uutMissing)
    add("Assign a UUT using this point's UUT cell, then check its tolerance.");
  const tmdes = reconcileTmdeInstances(
    point.tmdeTolerances || [],
    session.tmdes || [],
  );
  const components = resolvePointBudgetComponents(point, session);
  components.filter(c => c.dynamicDefinitionId && c.pendingReason).forEach(c => add(`${c.name || "Dynamic uncertainty"}: ${c.pendingReason}`));
  if (!nominal.unit && !nominal.unavailableUnit) {
    // Unassigned is a valid choice while every number is unitless. A physical
    // tolerance or source needs a unit to be compared with.
    const physical = [tolerance.unit, tolerance.functionUnit,
      ...["reading", "range", "floor", "readings_iv", "singleSided"].map(key => specification[key]?.unit),
      ...(point.measurementType === "derived" ? [] : components.map(c => c.manualUnit || c.unit_native))]
      .map(physicalUnit).find(Boolean);
    if (physical) advise(`Choose a test point unit. The UUT tolerance or an error source is in ${getUnitDisplayLabel(physical)}.`, "input");
  }
  const groups = pointInputGroups(point, tmdes);
  // Two inputs may share a name; the equation symbol tells them apart.
  const inputName = ({ variableType, variableSymbol }) => !variableType ? variableSymbol
    : groups.filter(group => group.variableType === variableType).length > 1 ? `${variableType} (${variableSymbol})` : variableType;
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
        (result.warnings || []).forEach(message => advise(message));
      }
      if (
        Number.isFinite(result.nominalResult) &&
        // Relative to the point, so picoamp results are checked too. Only a zero
        // point needs a fixed allowance for floating-point residue.
        Math.abs(result.nominalResult - Number(nominal.value)) >
          (Number(nominal.value) === 0 ? 1e-9 : Math.abs(Number(nominal.value) * 0.0001))
      ) {
        advise(
          `Equation result ${label({ value: Number(result.nominalResult.toPrecision(10)), unit: nominal.unit })} does not equal Test Point ${label(nominal)}. Review the input nominals or test point value.`,
        );
      }
    } else {
      // The equation can be checked before the point has a value.
      const equation = validateEquation(point.equationString);
      if (equation.status === "invalid") add(`Check the measurement equation: ${equation.error}`, "warning");
      const missing = groups.filter(group => !filled(group.nominalPoint.value)).map(inputName);
      if (missing.length) add(`Enter a nominal value and unit for each equation input: ${missing.join(", ")}.`);
    }
  }
  Object.values(getPointRangeWarnings(point, session, components))
    .flat()
    .forEach((w) => advise(`${w.name}: ${w.reason}`));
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
        if (![...components, ...tmdes].some(source =>
          belongsToInput(source, group.variableSymbol, point.variableMappings) ||
          (!source.variableSymbol && group.variableType && source.variableType === group.variableType)))
          advise(
            `Input ${inputName(group)} has no error sources. Use Add component in that input's budget to include its uncertainty.`, "input",
          );
      }
    }
    let unfinished = false;
    for (const source of sources) {
      const reason = source.pendingReason || source.inlineValidation;
      if (reason) {
        unfinished = true;
        add(`${source.name || "Error source"}: ${reason}`);
      } else if (
        source.missingTolerance || isBlankManualSource(source) ||
        (!filled(source.value) && !filled(source.value_native))
      ) {
        unfinished = true;
        add(
          `Set a numeric uncertainty or tolerance for ${source.name || "the unfinished error source"}.`,
        );
      }
    }
    if (
      sources.length && !unfinished &&
      sources.every((s) => Number(s.value_native ?? s.value) === 0)
    )
      add(
        "All error sources have zero uncertainty. Enter the applicable source uncertainties to calculate risk.",
      );
    if (uutMissing || unitError || tolerance.rangeSelection === "required") {
      // Already explained above; limits cannot exist until that is settled.
    } else if (isKnownMeasurementTolerance(tolerance)) {
      if (!filled(getSingleSidedTolerance(tolerance).limit))
        add("Enter the UUT single-sided acceptance limit.");
      else if (!validateKnownSingleSidedGeometry(singleSidedInPointUnit(tolerance, nominal), nominal.value).ok)
        add(
          "Set the UUT single-sided limit below the test point for a lower limit, or above it for an upper limit.",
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
      const uut = (session.uuts || []).find(item => String(item.id) === String(point.activeUutId || point.associatedUutIds?.[0]));
      const uutRanges = specs.length ? [] : getPointUutRanges(uut);
      const { low, high } = snapLimitsToResolution(
        n + specs.reduce((s, c) => s + c.absoluteLow - n, 0),
        n + specs.reduce((s, c) => s + c.absoluteHigh - n, 0),
        resolveResolutionNative(tolerance, nominal.unit),
      );
      if (uutRanges.length && nominal.unit && !matchingPointRanges(uutRanges, point.testPointInfo).length)
        add(`No range on the assigned UUT covers this test point (${label(nominal)}). Change the point, its qualifiers or the UUT's ranges.`);
      else if (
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
  const riskMissing = !riskMetrics || riskMetrics.riskAvailability === "unavailable";
  const targetReasons = isUnknownMeasurementTolerance(tolerance) ? [] : getMitigationTargetReasons(session.uncReq);
  const confidence = session.uncReq?.uncertaintyConfidence;
  if (filled(confidence) && !(Number(confidence) > 0 && Number(confidence) < 100))
    add("Set Confidence Level between 0% and 100% in session risk inputs.");
  if (!isUnknownMeasurementTolerance(tolerance)) {
    const turNeeded = session.uncReq?.neededTUR;
    if (turNeeded !== undefined && !(Number(turNeeded) > 0))
      add("Set TUR Needed to a positive number in session risk inputs.");
    targetReasons.filter(({ blank }) => !blank || riskMissing)
      .forEach(({ message }) => add(message));
    const assumed = session.uncReq?.measRelCalcAssumed;
    if (filled(assumed) && !(Number(assumed) > 0 && Number(assumed) < 100))
      add("Set Assumed REOP between 0% and 100% in session risk inputs.");
  }
  if (assumedReopExceedsMaximum(riskStatus.core))
    add(explainRiskConstraint(riskStatus.core), "warning");
  if (riskStatus.core === "input exceeds MAX REOP")
    add(
      `Assumed REOP exceeds the maximum achievable REOP${Number.isFinite(riskStatus.maxReop) ? ` (${Number(riskStatus.maxReop.toPrecision(6))}%)` : ""} for this point. Review the assumed REOP, TUR, uncertainty, and tolerance.`, "warning",
    );
  if (riskStatus.message) add(`Bias: ${riskStatus.message}`, "warning");
  // The engine can return an object whose PFA and PFR are blank.
  if (riskMetrics?.riskAvailability === "unavailable" && !explained())
    add(biasLeavesTolerance(point, session)
      ? "The bias moves the expected value to or beyond a UUT tolerance limit, so risk cannot be calculated. Review the UUT and measurement system biases."
      : explainRiskConstraint(riskStatus.core, isKnownMeasurementTolerance(tolerance)) ||
        "Risk could not be calculated from these inputs. Check the test point, UUT acceptance limits and session risk inputs.", "warning");
  if (riskMetrics === null && !explained())
    add(
      "Risk could not be calculated from these inputs. Check the budget values, units, distributions and UUT acceptance limits in Uncertainty Budget.", "warning",
    );
  if (riskMetrics?.mcStale)
    add(
      "Monte Carlo results are out of date. Recalculate in Uncertainty Budget to refresh risk metrics.", "refresh",
    );
  // Without a risk result the mitigation columns are blank for the same reason,
  // so a second warning only sends the user around in a circle.
  const riskExplained = riskMissing && explained();
  const mitigation = getMitigationDiagnostics({
    metrics: riskMetrics,
    status: riskStatus,
    requirements: session.uncReq,
    visibleColumns,
    tolerance,
    includeCategories: true,
  });
  // Since V8.02 risk is calculated without the mitigation targets. A blank
  // target then blanks only the mitigation columns, in both groups: say so once.
  const targetExplains = targetReasons.length > 0 && mitigation.some(entry => entry.category === "warning");
  if (targetExplains && !riskMissing)
    targetReasons.filter(({ blank }) => blank).forEach(({ message }) => add(message));
  mitigation.filter(entry => !((riskExplained || targetExplains) && entry.category === "warning"))
    .forEach(entry => add(entry.message, entry.category));
  return warnings;
}

// Keep the text-only API for reports and existing calculation consumers.
export function getPointDiagnostics(...args) {
  return getPointDiagnosticEntries(...args).map(entry => entry.message);
}
