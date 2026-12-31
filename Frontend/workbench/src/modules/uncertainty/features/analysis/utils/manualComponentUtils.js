import { inputBinding } from "../../../utils/budgetScope";
import { hasNominalValue, toleranceNeedsNominal, unresolvedComponent, absoluteBudgetComponent, relativeBudgetUnit, budgetUnitMismatch } from "../../../utils/incompleteBudget";
import {
  unitSystem,
  calculateUncertaintyFromToleranceObject,
  convertToPPM,
  convertPpmToUnit,
  distributionDivisorValue,
  effectiveFloorTerm,
  getUnitDisplayLabel,
} from "../../../utils/uncertaintyMath";
import { oldErrorDistributions } from "./budgetUtils";

const RELATIVE_UNITS = new Set(["%", "ppm", "ppb"]);

const positiveNumber = (value) => {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
};

const distributionLabel = (divisor) =>
  oldErrorDistributions.find(
    (item) => Number(item.value) === Number(divisor),
  )?.label || `k=${divisor}`;

const TOLERANCE_TERM_KEYS = [
  "reading",
  "range",
  "floor",
  "db",
  "singleSided",
];

// Manual rows use the same structured tolerance editor as instruments, while
// their distribution is authored in the adjacent budget column. Keep both
// surfaces backed by one divisor so selecting a distribution immediately
// updates every entered term (including terms temporarily hidden by the
// symmetry/sidedness toggles).
export const applyManualToleranceDistribution = (
  tolerance = {},
  divisor = "1.732",
) => {
  const next = { ...(tolerance || {}), bandDistribution: String(divisor) };
  const applyToTerms = (terms = {}) =>
    Object.fromEntries(
      Object.entries(terms).map(([key, term]) => [
        key,
        term && typeof term === "object"
          ? { ...term, distribution: String(divisor) }
          : term,
      ]),
    );

  TOLERANCE_TERM_KEYS.forEach((key) => {
    if (key === "singleSided") return;
    if (next[key] && typeof next[key] === "object") {
      next[key] = { ...next[key], distribution: String(divisor) };
    }
  });
  if (next.readings_iv && typeof next.readings_iv === "object") {
    next.readings_iv = {
      ...next.readings_iv,
      distribution: String(divisor),
    };
  }
  if (next._doubleSidedTerms && typeof next._doubleSidedTerms === "object") {
    next._doubleSidedTerms = applyToTerms(next._doubleSidedTerms);
  }
  return next;
};

const toleranceHasMagnitude = (tolerance = {}) =>
  TOLERANCE_TERM_KEYS.some((key) => {
    const term = tolerance?.[key];
    return [term?.value, term?.high, term?.low, term?.limit].some(
      (value) =>
        value !== undefined &&
        value !== null &&
        String(value).trim() !== "" &&
        Number.isFinite(Number(value)),
    );
  });

const toleranceDistributionLabel = (breakdown = [], tolerance = {}) => {
  const labels = Array.from(
    new Set(breakdown.map((item) => item?.distributionLabel).filter(Boolean)),
  );
  if (labels.length === 1) return labels[0];
  if (labels.length > 1) return "Mixed tolerance distributions";

  const authoredDivisors = TOLERANCE_TERM_KEYS.map(
    (key) => tolerance?.[key]?.distribution,
  ).filter(Boolean);
  const authoredLabels = Array.from(
    new Set(
      authoredDivisors.map((divisor) =>
        divisor === "not_set" ? "Not Set" : distributionLabel(divisor),
      ),
    ),
  );
  if (authoredLabels.length === 1) return authoredLabels[0];
  if (authoredLabels.length > 1) return "Mixed tolerance distributions";
  return "Not Set";
};

const nativeStandardUncertainty = ({ ppm, raw, divisor, unit, referencePoint }) => {
  if (!RELATIVE_UNITS.has(unit)) {
    return {
      value: raw / divisor,
      unit,
    };
  }

  const nominal = Number(referencePoint?.value);
  if (!Number.isFinite(nominal)) {
    return {
      value: 0,
      unit: referencePoint?.unit || unit,
    };
  }

  return {
    value: (ppm / 1e6) * Math.abs(nominal),
    unit: referencePoint.unit,
  };
};

export const createInlineManualComponent = ({
  id,
  scope = null,
  referencePoint = null,
}) => {
  const nominalPoint = scope?.nominalPoint || referencePoint || {};
  const unit = nominalPoint.unit ?? "";
  const variableType =
    scope?.kind === "input" && scope.variableType
      ? scope.variableType
      : undefined;

  return {
    id,
    name: "",
    type: "B",
    value: 0,
    value_native: 0,
    unit_native: nominalPoint.unit || unit,
    dof: Infinity,
    distribution: distributionLabel("1.732"),
    distributionDivisor: "1.732",
    isCore: false,
    isManual: true,
    isInlineManual: true,
    inlineDraft: true,
    manualInputMode: "tolerance",
    manualRawValue: "",
    manualUnit: unit,
    ...(variableType
      ? {
          variableType,
          sourcePointLabel: `${scope.label || variableType} - Manual`,
        }
      : { sourcePointLabel: "Manual" }),
    ...inputBinding(scope),
    originalInput: {
      inputMode: "tolerance",
      toleranceLimit: "",
      tolerance: { bandDistribution: "1.732" },
      standardUncertainty: "",
      errorDistributionDivisor: "1.732",
      unit,
      useFiniteDof: false,
    },
  };
};

const legacyManualTolerance = (component = {}) => {
  const original = component.originalInput || {};
  const standard = original.inputMode === "standard" || component.manualInputMode === "standard"
    || (!original.tolerance && original.toleranceLimit == null && component.manualRawValue == null && component.value_native != null);
  const magnitude = positiveNumber(
    (standard ? original.standardUncertainty ?? component.manualRawValue ?? component.value_native : null) ?? original.toleranceLimit ??
      (component.manualInputMode === "tolerance" ? component.manualRawValue : null),
  );
  if (magnitude === null) return {};
  const unit = original.unit ?? component.manualUnit ?? component.unit_native ?? "";
  const distribution = String(
    standard ? "1" : original.errorDistributionDivisor || component.distributionDivisor || "1.732",
  );
  return {
    floor: {
      high: String(magnitude),
      low: String(-magnitude),
      unit,
      distribution,
      symmetric: true,
    },
  };
};

export const getInlineManualDraft = (component = {}) => ({
  name: component.name || "",
  type: component.type || "B",
  inputMode:
    "tolerance",
  toleranceLimit:
    component.originalInput?.toleranceLimit ??
    (component.manualInputMode === "tolerance" ? component.manualRawValue : "") ??
    "",
  tolerance:
    component.originalInput?.tolerance &&
    Object.keys(component.originalInput.tolerance).length > 0
      ? component.originalInput.tolerance
      : component.tolerance && Object.keys(component.tolerance).length > 0
        ? component.tolerance
        : legacyManualTolerance(component),
  standardUncertainty:
    component.originalInput?.standardUncertainty ??
    (component.manualInputMode === "standard" ? component.manualRawValue : "") ??
    "",
  errorDistributionDivisor: String(
    component.originalInput?.errorDistributionDivisor ||
      component.distributionDivisor ||
      "1.732",
  ),
  unit:
    component.originalInput?.unit ??
    component.manualUnit ??
    component.unit_native ??
    "",
});

// The full-scale box is expressed in the floor's physical unit. Convert its
// suggested nominal when possible; incompatible quantities have no default value.
export const manualFullScaleReference = (draft, referencePoint) => {
  const floorUnit = effectiveFloorTerm(draft.tolerance || {})?.unit;
  const unit = (floorUnit && !relativeBudgetUnit(floorUnit) ? floorUnit : "")
    || referencePoint?.unit || draft.unit || "";
  const nominalUnit = referencePoint?.unit;
  const max = !nominalUnit || unit === nominalUnit || !hasNominalValue(referencePoint)
    ? referencePoint?.value
    : budgetUnitMismatch(unit, nominalUnit, unitSystem) ? ""
    : unitSystem.fromBaseUnit(unitSystem.toBaseUnit(referencePoint.value, nominalUnit), unit);
  return { max, unit };
};

export const normalizeInlineManualComponent = ({
  component,
  draft,
  referencePoint,
}) => {
  const physicalUnit = unit => unit && !relativeBudgetUnit(unit) ? unit : "";
  const authoredUnit = ["floor", "reading", "range", "singleSided"]
    .map(key => physicalUnit(draft.tolerance?.[key]?.unit)).find(Boolean) || physicalUnit(draft.unit) || "";
  if (!referencePoint?.unit && authoredUnit) {
    // A blank measurement unit adopts the authored error limit's frame for
    // this component, without changing the measurement input itself.
    const resolved = normalizeInlineManualComponent({ component, draft,
      referencePoint: { ...referencePoint, unit: authoredUnit } });
    return absoluteBudgetComponent(resolved, unitSystem);
  }
  if (!hasNominalValue(referencePoint)) {
    const resolved = normalizeInlineManualComponent({ component, draft,
      referencePoint: { ...referencePoint, value: 1, unit: referencePoint?.unit || "" } });
    if (resolved.pendingReason) return resolved;
    const needsValue = draft.inputMode === "standard" || !toleranceHasMagnitude(draft.tolerance)
      ? relativeBudgetUnit(draft.unit) : toleranceNeedsNominal(draft.tolerance);
    return needsValue ? unresolvedComponent(resolved) : absoluteBudgetComponent(resolved, unitSystem);
  }
  if (Number(referencePoint.value) === 0) {
    // Nothing can be a fraction of zero, so solve at a stand-in value of 1 and
    // keep only the physical uncertainty. Terms relative to the reading are 0
    // at a zero reading; full-scale terms relate to the range and stay.
    const tolerance = { ...draft.tolerance };
    for (const key of ["reading", "floor", "readings_iv"]) if (relativeBudgetUnit(tolerance[key]?.unit)) delete tolerance[key];
    const standard = draft.inputMode === "standard";
    const relativeAmount = relativeBudgetUnit(draft.unit) && (standard || !toleranceHasMagnitude(draft.tolerance));
    const resolved = normalizeInlineManualComponent({ component,
      draft: { ...draft, tolerance, ...(relativeAmount ? { standardUncertainty: "", toleranceLimit: "" } : {}) },
      referencePoint: { ...referencePoint, value: 1 } });
    // Keep what was typed, so it applies again once the reading is not zero.
    return { ...absoluteBudgetComponent(resolved, unitSystem), originalInput: { ...resolved.originalInput,
      tolerance: draft.tolerance ?? {}, standardUncertainty: draft.standardUncertainty ?? "", toleranceLimit: draft.toleranceLimit ?? "" } };
  }
  const type = draft.type === "A" ? "A" : "B";
  const inputMode =
    draft.inputMode === "standard"
      ? "standard"
      : "tolerance";
  const unit = (inputMode === "tolerance" && effectiveFloorTerm(draft.tolerance || {})?.unit)
    || draft.unit || referencePoint?.unit || "";
  const toleranceDivisor =
    positiveNumber(draft.errorDistributionDivisor) !== null
      ? String(draft.errorDistributionDivisor)
      : "1.732";
  const divisor =
    inputMode === "standard"
      ? 1
      : distributionDivisorValue(toleranceDivisor);
  const raw = positiveNumber(
    inputMode === "standard"
      ? draft.standardUncertainty
      : draft.toleranceLimit,
  );

  let value = 0;
  let valueNative = 0;
  let unitNative = referencePoint?.unit || unit;
  let validation = null;
  const tolerance =
    draft.tolerance && typeof draft.tolerance === "object"
      ? draft.tolerance
      : {};
  const usesStructuredTolerance =
    inputMode === "tolerance" && toleranceHasMagnitude(tolerance);
  const fullScaleUnit = manualFullScaleReference(draft, referencePoint).unit;
  const fullScale = tolerance.range?.value;
  const calculationTolerance = fullScale != null && fullScale !== "" && referencePoint?.unit && fullScaleUnit !== referencePoint.unit
    ? { ...tolerance, range: { ...tolerance.range, value: unitSystem.fromBaseUnit(unitSystem.toBaseUnit(fullScale, fullScaleUnit), referencePoint.unit) } }
    : tolerance;
  const mismatch = [unit, ...Object.values(tolerance).map(term => term?.unit)]
    .map(source => budgetUnitMismatch(source, referencePoint?.unit, unitSystem)).find(Boolean);
  const structuredResult = usesStructuredTolerance && !mismatch
    ? calculateUncertaintyFromToleranceObject(calculationTolerance, referencePoint, true)
    : null;

  if (mismatch) {
    validation = mismatch;
  } else if (usesStructuredTolerance && !unit && !referencePoint?.unit) {
    const floor = tolerance.floor || {};
    const high = Number(floor.high ?? floor.value), low = Number(floor.low ?? -(floor.high ?? floor.value));
    const k = distributionDivisorValue(floor.distribution || toleranceDivisor);
    if (Number.isFinite(high) && Number.isFinite(low) && k > 0 && !toleranceNeedsNominal(tolerance)) {
      value = Math.max(Math.abs(high), Math.abs(low)) / k;
      valueNative = value;
      unitNative = "";
    } else if (toleranceNeedsNominal(tolerance) && Number.isFinite(structuredResult?.standardUncertainty)) {
      value = valueNative = structuredResult.standardUncertainty / 1e6 * Math.abs(Number(referencePoint.value));
      unitNative = "";
    } else validation = "Enter a floor tolerance and distribution, or supply a nominal for relative terms.";
  } else if (usesStructuredTolerance) {
    const calculatedPpm = Number(structuredResult?.standardUncertainty);
    if (Number.isFinite(calculatedPpm) && calculatedPpm > 0) {
      value = calculatedPpm;
      const convertedNative = convertPpmToUnit(
        calculatedPpm,
        referencePoint?.unit,
        referencePoint,
      );
      if (Number.isFinite(Number(convertedNative))) {
        valueNative = Number(convertedNative);
        unitNative = referencePoint?.unit || unit;
      } else {
        validation = String(
          convertedNative || "Unable to resolve the tolerance at this nominal.",
        );
      }
    } else {
      validation = tolerance.singleSided
        ? "A single-sided acceptance limit does not define a Type B standard uncertainty by itself."
        : "Set a distribution for each entered tolerance term and provide a valid nominal value.";
    }
  } else if (raw !== null && !unit && !referencePoint?.unit) {
    value = raw / divisor;
    valueNative = value;
    unitNative = "";
  } else if (raw !== null) {
    const converted = convertToPPM(
      raw,
      unit,
      referencePoint?.value,
      referencePoint?.unit,
      null,
      true,
    );
    if (converted.warning || !Number.isFinite(Number(converted.value))) {
      validation =
        converted.warning ||
        `Unable to convert ${raw} ${getUnitDisplayLabel(unit)} at this nominal.`;
    } else {
      value = Number(converted.value) / divisor;
      const native = nativeStandardUncertainty({
        ppm: value,
        raw,
        divisor,
        unit,
        referencePoint,
      });
      valueNative = native.value;
      unitNative = native.unit;
    }
  }

  const label =
    type === "A"
      ? "Normal"
      : inputMode === "standard"
        ? "Standard uncertainty (k=1)"
        : usesStructuredTolerance
          ? toleranceDistributionLabel(
              structuredResult?.breakdown,
              tolerance,
            )
          : distributionLabel(toleranceDivisor);
  const rawValue = raw === null ? "" : raw;

  return {
    ...component,
    name: String(draft.name || "").trim(),
    type,
    value,
    isBaseUnitValue: !unit && !referencePoint?.unit,
    value_native: valueNative,
    unit_native: unitNative,
    dof: type === "A" ? component.dof ?? Infinity : Infinity,
    distribution: label,
    distributionDivisor:
      inputMode === "standard" ? "1" : toleranceDivisor,
    isCore: false,
    isManual: true,
    isInlineManual: true,
    inlineDraft: false,
    inlineValidation: validation,
    pendingReason: mismatch || null,
    manualInputMode: inputMode,
    manualRawValue: rawValue,
    manualUnit: unit,
    originalInput: {
      ...(component.originalInput || {}),
      inputMode,
      toleranceLimit: draft.toleranceLimit ?? "",
      tolerance,
      standardUncertainty: draft.standardUncertainty ?? "",
      // Preserve the user's last tolerance distribution even while direct
      // standard-uncertainty mode is active, so switching back restores the
      // exact custom-select option (including canonical values like "2.000").
      errorDistributionDivisor: toleranceDivisor,
      unit,
      useFiniteDof: type === "A" && Boolean(component.originalInput?.useFiniteDof),
    },
  };
};
