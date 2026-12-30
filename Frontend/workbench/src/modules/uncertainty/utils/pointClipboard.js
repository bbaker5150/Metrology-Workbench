import { clearDynamicComponentResults } from "./dynamicBudgetComponents";
import { calculateDerivedUncertainty } from "./uncertaintyMath";

// Cached uncertainty-calculation outputs. These are derived from the point's
// inputs (equation, nominals, tolerances) AND its target UUT range, so they go
// stale the moment a point is copied or moved to a different UUT/range. Only the
// point currently open in the Detailed View recomputes, so a pasted point would
// otherwise keep displaying the SOURCE point's numbers until it is opened. We
// clear them on paste so the copy reads "not calculated" and recomputes cleanly
// when opened, rather than silently showing a stale/wrong result.
const CALCULATION_CACHE_FIELDS = [
  "is_detailed_uncertainty_calculated",
  "calculatedNominalValue",
  "calculatedBudgetComponents",
  "calculatedBudgetGroups",
  "combined_uncertainty",
  "combined_uncertainty_absolute_base",
  "combined_uncertainty_inputs_native",
  "combined_uncertainty_inputs_base",
  "effective_dof",
  "k_value",
  "expanded_uncertainty",
  "expanded_uncertainty_absolute_base",
  "secondOrder",
];

const POINT_RESOLUTION_FIELDS = [
  "includeResolutionInBudget",
  "measuringResolution",
  "measuringResolutionUnit",
  "measuringResolutionDistribution",
  "resolution",
  "resolutionUnit",
  "resolutionDistribution",
];

const hasValue = (value) => value !== undefined && value !== null && value !== "";

export const hasDerivedNominalMismatch = (point) => {
  if (point?.measurementType !== "derived") return false;

  const nominal = point.testPointInfo?.parameter || {};
  const targetNominal = Number.parseFloat(nominal.value);
  if (!Number.isFinite(targetNominal)) return false;

  const result = calculateDerivedUncertainty(
    point.equationString,
    point.variableMappings || {},
    point.tmdeTolerances || [],
    {
      ...nominal,
      variableNominals: point.variableNominals || {},
    },
    [],
  );
  const calculatedNominal = Number(result?.nominalResult);
  if (!Number.isFinite(calculatedNominal)) return false;

  const tolerance = Math.max(Math.abs(targetNominal * 0.0001), 1e-9);
  return Math.abs(calculatedNominal - targetNominal) > tolerance;
};

const resolvePastedTolerance = (sourceTolerance, targetTolerance) => {
  if (!sourceTolerance || targetTolerance?.rangeSelection === "required") return targetTolerance;

  const resolved = targetTolerance
    ? { ...targetTolerance }
    : { ...sourceTolerance };

  POINT_RESOLUTION_FIELDS.forEach((field) => {
    const sourceValue = sourceTolerance[field];
    if (!hasValue(sourceValue)) return;
    if (field === "includeResolutionInBudget" || !hasValue(resolved[field])) {
      resolved[field] = sourceValue;
    }
  });

  return resolved;
};

// Where a copied point belongs in this session when no destination was chosen:
// its own UUT and measurement area, as far as the session still has them. The
// area's name travels with the point, so only its stored id is looked up here.
export const pointHomeInSession = (point, session) => {
  const has = (items, id) => (items || []).find((item) => String(item.id) === String(id));
  const uut = (point?.associatedUutIds || []).map((id) => has(session?.uuts, id)).find(Boolean) || null;
  return {
    uut,
    uutId: uut?.id ?? null,
    areaId: has(session?.measurementAreas, point?.measurementAreaId)?.id ?? null,
  };
};

export const preparePointForPaste = (
  point,
  { mode, targetUutId, targetAreaId, targetTolerance },
) => {
  const preparedPoint = {
    ...point,
    measurementAreaId: targetAreaId,
    associatedUutIds: targetUutId == null ? [] : [targetUutId],
    uutTolerance: resolvePastedTolerance(point.uutTolerance, targetTolerance),
  };

  // A pasted point may land on a different UUT/range than the source, so any
  // cached calculation is no longer valid — drop it and let it recompute.
  CALCULATION_CACHE_FIELDS.forEach((field) => {
    delete preparedPoint[field];
  });
  preparedPoint.is_detailed_uncertainty_calculated = false;
  if (preparedPoint.components) preparedPoint.components = preparedPoint.components.map(clearDynamicComponentResults);

  if (mode === "copy") {
    delete preparedPoint.id;
  }

  return preparedPoint;
};

export const getRemainingCutPoints = (clipboardPoints, movedPoints) => {
  const movedIds = new Set((movedPoints || []).map((point) => point.id));
  return (clipboardPoints || []).filter((point) => !movedIds.has(point.id));
};
