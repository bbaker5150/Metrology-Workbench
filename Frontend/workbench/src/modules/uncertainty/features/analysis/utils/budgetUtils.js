import { applyTmdeUncertaintyOverrides } from "../../../utils/tmdeUncertaintySources";
import { hasNominalValue, toleranceNeedsNominal, unresolvedComponent, absoluteBudgetComponent, relativeBudgetUnit, budgetUnitMismatch, budgetToleranceUnitMismatch } from "../../../utils/incompleteBudget";
import { resolveDynamicComponent } from "../../../utils/dynamicBudgetComponents";
import { formatTmdeBudgetLabel } from "../../../utils/instrumentIdentity";
/**
 * * This utility file contains helper functions for breaking down tolerance objects
 * * into individual uncertainty budget components.
 */

import {
  unitSystem,
  convertToPPM,
  convertPpmToUnit,
  calculateUncertaintyFromToleranceObject,
  errorDistributions,
  DISTRIBUTION_NOT_SET,
  distributionDivisorValue,
  resolveErrorDistribution,
  effectiveFloorTerm,
  fullScaleInUnit,
  selectGreatestTolerance,
} from "../../../utils/uncertaintyMath";

export const oldErrorDistributions = [
  { value: "1.732", label: "Rectangular" },
  { value: "3.464", label: "Rectangular (Resolution)" },
  { value: "2.449", label: "Triangular" },
  { value: "1.414", label: "U Shaped" },
  { value: "1.645", label: "Normal (90%, k=1.645)" },
  { value: "1.960", label: "Normal (95%, k=1.960)" },
  { value: "2.000", label: "Normal (95.45%, k=2)" },
  { value: "2.576", label: "Normal (99%, k=2.576)" },
  { value: "3.000", label: "Normal (99.73%, k=3)" },
  { value: "4.179", label: "Rayleigh" },
  { value: "1.000", label: "Normal (k=1)" },
];

/**
 * Resolve the instrument-level associated Type B components carried by a TMDE
 * instance. The instrument definition rides on a TMDE under different keys
 * depending on how the instance was assembled (`instrument` for the inline /
 * builder flow, `sourceInstrument` for some derived/legacy instances), so check
 * both, plus a direct `typeBComponents` on the instance itself.
 */
export const resolveInstrumentTypeB = (tmdeLike = {}) => {
  const candidates = [
    tmdeLike?.instrument?.typeBComponents,
    tmdeLike?.sourceInstrument?.typeBComponents,
    tmdeLike?.typeBComponents,
  ];
  const found = candidates.find((c) => Array.isArray(c) && c.length > 0);
  return found || [];
};

// Saved distributions spell the same divisor as "2" or "2.000". Only a real
// change of distribution is a departure from the instrument's specification.
export const isDistributionOverride = (spec, current) => {
  if (spec == null || String(spec) === String(current)) return false;
  const canonical = value => resolveErrorDistribution(value)?.value ?? String(value);
  return canonical(spec) !== canonical(current);
};

const normalizeScopeText = (value) => String(value || "").trim().toLowerCase();

const typeBScopeMatches = (component, scopeContext) => {
  const scope = normalizeScopeText(component?.scope || "instrument");
  if (scope === "instrument" || scope === "entire instrument") return true;
  // A picker can resolve a Type B directly before it has a range context. In
  // that case preserve the explicit selection and let the user add it once;
  // automatic range inclusion below is strict whenever context is available.
  if (!scopeContext) return true;

  const sameFunction = () => {
    if (component.functionId && scopeContext.functionId) {
      return String(component.functionId) === String(scopeContext.functionId);
    }
    if (component.functionName && scopeContext.functionName) {
      return normalizeScopeText(component.functionName) ===
        normalizeScopeText(scopeContext.functionName);
    }
    return false;
  };

  if (scope === "function" || scope === "entire function") {
    return sameFunction();
  }
  if (scope === "range" || scope === "range specific") {
    return sameFunction() &&
      component.rangeId &&
      scopeContext.rangeId &&
      String(component.rangeId) === String(scopeContext.rangeId);
  }
  return true;
};

export const getBudgetComponentsFromTolerance = (
  rawToleranceObject,
  referenceMeasurementPoint,
  // Type B components associated with the whole instrument (e.g. "head pressure"
  // on a pressure gage). These are NOT tied to a single range and are NOT added
  // automatically — the user opts each one in from the budget's "Add to" menu
  // (see addBudgetTypeB). Passing them here resolves them with the same math as
  // the per-range manual components below, against the point's nominal.
  instrumentTypeBComponents = [],
  scopeContext = undefined,
) => {

  // A blank unit is a valid scale-one numeric frame. Missing VALUES still
  // defer relative terms; do not require a display unit to evaluate numbers.
  if (referenceMeasurementPoint && !hasNominalValue(referenceMeasurementPoint)) {
    const unit = referenceMeasurementPoint.unit || rawToleranceObject?.unit || "V";
    return getBudgetComponentsFromTolerance(rawToleranceObject, { ...referenceMeasurementPoint, value: 1, unit }, instrumentTypeBComponents, scopeContext)
      .map(component => {
        if (component.dynamicDefinitionId) {
          const resolved = resolveDynamicComponent(component, component.dynamicDefinition, referenceMeasurementPoint);
          return component.tmdeUncertaintySourceId && component.tmdeUncertaintySourceId !== "primary"
            ? { ...resolved, name: component.name } : resolved;
        }
        const parentTolerance = rawToleranceObject?.tolerances || rawToleranceObject?.tolerance || rawToleranceObject || {};
        const tolerance = parentTolerance.tmdeSecondaryUncertainties?.find(source => source.id === component.tmdeUncertaintySourceId)?.tolerance || parentTolerance;
        if (!component.isResolution && !component.isManual) component = { ...component,
          authoredTolerance: Object.fromEntries(["reading", "range", "floor", "readings_iv", "db"].filter(key => tolerance[key]).map(key => [key, tolerance[key]])) };
        const needsValue = component.isManual ? relativeBudgetUnit(component.manualUnit)
          : !component.isResolution && (toleranceNeedsNominal(tolerance) || /dB/.test(component.name));
        return !referenceMeasurementPoint.unit || needsValue
          ? unresolvedComponent(component, !referenceMeasurementPoint.unit ? "Assign a measurement unit to calculate uncertainty." : undefined)
          : absoluteBudgetComponent(component, unitSystem);
      });
  }

  const rawScopeSource =
    rawToleranceObject && typeof rawToleranceObject === "object"
      ? rawToleranceObject
      : null;
  const resolvedScopeContext =
    scopeContext !== undefined
      ? scopeContext
      : rawScopeSource &&
          (rawScopeSource.functionId ||
            rawScopeSource.functionName ||
            rawScopeSource.rangeId)
        ? {
            functionId: rawScopeSource.functionId,
            functionName: rawScopeSource.functionName,
            rangeId: rawScopeSource.rangeId,
          }
        : null;

  // --- 1. STRUCTURE NORMALIZATION ---
  let toleranceObject = rawToleranceObject;
  
  if (Array.isArray(toleranceObject)) {
    toleranceObject = toleranceObject[0];
  }

  // NOTE: Automatic resolution handling removed. 
  // Resolution must now be added as a manual component if desired in the budget.

  if (toleranceObject && typeof toleranceObject === 'object') {
     const nested = toleranceObject.tolerance || toleranceObject.tolerances;
     if (nested && typeof nested === "object") {
        const source = toleranceObject;
        toleranceObject = { ...source, ...nested };
        // Range resolution is authored alongside accuracy tolerances. Keep it
        // when unwrapping those tolerances, including the explicit budget opt-in.
        for (const key of ["measuringResolution", "resolution", "measuringResolutionUnit", "resolutionUnit", "measuringResolutionDistribution", "resolutionDistribution", "includeResolutionInBudget"]) {
          if (source[key] !== undefined && source[key] !== null && source[key] !== "") toleranceObject[key] = source[key];
        }
     }
  }

  const hasValidValue = referenceMeasurementPoint && 
                        referenceMeasurementPoint.value !== null && 
                        referenceMeasurementPoint.value !== undefined && 
                        referenceMeasurementPoint.value !== "";

  if (
    !toleranceObject ||
    !referenceMeasurementPoint ||
    !hasValidValue
  ) {
    return [];
  }

  toleranceObject = applyTmdeUncertaintyOverrides(toleranceObject);
  const secondaryComponents = (toleranceObject.tmdeSecondaryUncertainties || []).flatMap(source => {
    const emptySource = { id: `tmde_secondary_${source.id}`, name: source.name, type: "B", dof: Infinity,
      tmdeUncertaintySourceId: source.id, tmdeUncertaintySourceName: source.name,
      tmdeUncertaintyComponentKind: "uncertainty", unit_native: toleranceObject.unit || referenceMeasurementPoint.unit };
    if (source.kind === "table" || source.kind === "equation") {
      const definition = source.dynamicDefinition;
      if (!definition) return [unresolvedComponent(emptySource, "Define this secondary uncertainty.")];
      return [resolveDynamicComponent({
        id: `tmde_secondary_${source.id}`,
        name: source.name,
        type: "B", dof: Infinity, tmdeUncertaintySourceId: source.id, tmdeUncertaintySourceName: source.name,
        tmdeUncertaintyComponentKind: "uncertainty",
        dynamicDefinitionId: definition.id,
        dynamicOutputId: definition.columns?.[0]?.id,
        dynamicDefinition: definition,
      }, { ...definition, name: source.name }, referenceMeasurementPoint)];
    }
    const parametric = { ...source.tolerance };
    delete parametric.bias;
    const components = getBudgetComponentsFromTolerance(
      { unit: toleranceObject.unit, functionUnit: toleranceObject.functionUnit, max: toleranceObject.max, ...parametric, name: source.name || "TMDE uncertainty", id: source.id },
      referenceMeasurementPoint, [], scopeContext,
    );
    return (components.length ? components : [unresolvedComponent(emptySource, "Define this secondary uncertainty.")]).map(component => ({ ...component, tmdeUncertaintySourceId: source.id, tmdeUncertaintySourceName: source.name,
      tmdeUncertaintyComponentKind: component.isResolution ? "Resolution" : component.name.split(" - ").at(-1),
    }));
  }).map(component => ({ ...component, name: formatTmdeBudgetLabel(toleranceObject, component) }));

  // A TMDE can author its primary uncertainty as a table or equation. Keep
  // resolution and any separately authored Type B terms, but do not combine
  // the inactive parametric specification with the selected primary source.
  const primaryDefinition = toleranceObject.tmdeUncertaintyDefinition;
  if (["table", "equation"].includes(primaryDefinition?.kind)) {
    const supplemental = { ...toleranceObject };
    for (const key of ["tmdeUncertaintyOverrides", "tmdeUncertaintyDefinition", "tmdeSecondaryUncertainties", "reading", "range", "floor", "readings_iv", "offset", "linearity", "db", "singleSided", "_doubleSidedTerms", "whicheverIsGreater", "bandDistribution"]) {
      delete supplemental[key];
    }
    delete supplemental.tolerance;
    delete supplemental.tolerances;
    const remaining = getBudgetComponentsFromTolerance(
      supplemental, referenceMeasurementPoint, instrumentTypeBComponents, scopeContext,
    );
    const primary = resolveDynamicComponent({
      id: `tmde_primary_${primaryDefinition.id}`,
      name: "TMDE Error",
      type: "B", dof: Infinity, tmdeUncertaintySourceId: "primary", tmdeUncertaintyComponentKind: "uncertainty",
      dynamicDefinitionId: primaryDefinition.id,
      dynamicOutputId: primaryDefinition.columns?.[0]?.id,
      dynamicDefinition: primaryDefinition,
    }, primaryDefinition, referenceMeasurementPoint);
    return [{ ...primary, name: `${toleranceObject.name || "TMDE"} - TMDE Error`, isCore: true }, ...remaining, ...secondaryComponents];
  }

  const mismatch = budgetToleranceUnitMismatch(toleranceObject, referenceMeasurementPoint.unit, unitSystem);
  toleranceObject = selectGreatestTolerance(toleranceObject, referenceMeasurementPoint, { unitContext: "budget" });
  const budgetComponents = [];
  const nominalValue = parseFloat(referenceMeasurementPoint.value);
  const nominalUnit = referenceMeasurementPoint.unit;
  const prefix = toleranceObject.name || "TMDE";

  // --- ACCUMULATORS FOR LINEAR SUM ---
  let totalAccuracyHalfSpan_Base = 0;
  let activeDistributionDivisor = distributionDivisorValue("1.732"); // Rectangular = √3
  let activeDistributionLabel = "Rectangular";
  // Canonical divisor string (matches an errorDistributions value, e.g.
  // "1.960"). The budget-table dropdown round-trips on this exact string.
  let activeDistributionRaw = "1.732";
  // Preserved (instrument-specced) distribution of the accuracy band, captured
  // alongside the active one so the budget table can flag an override.
  let activeSpecDistributionRaw = null;
  let hasAccuracyComponents = false;
  let missingAccuracyDistribution = false;

  const calculateComponentSpan = (
    tolComp,
    name,
    baseValueForRelative
  ) => {
    // Check for missing data
    if (!tolComp) return 0;
    if (typeof tolComp !== 'object') return 0;

    // Capture distribution from the first valid component we find. Normalize
    // to a canonical errorDistributions entry so the divisor, label, and the
    // round-trip string the dropdown uses all agree.
    if (!hasAccuracyComponents) {
        const rawDistribution =
          tolComp.distribution != null
            ? String(tolComp.distribution)
            : toleranceObject.bandDistribution ?? DISTRIBUTION_NOT_SET;
        const distEntry = resolveErrorDistribution(rawDistribution);
        activeDistributionRaw = distEntry
          ? distEntry.value
          : rawDistribution;
        activeDistributionDivisor =
          activeDistributionRaw === DISTRIBUTION_NOT_SET
            ? NaN
            : distributionDivisorValue(activeDistributionRaw);
        activeDistributionLabel =
          distEntry?.label ||
          (activeDistributionRaw === DISTRIBUTION_NOT_SET ? "Not Set" : "Rectangular");
        activeSpecDistributionRaw =
          tolComp.specDistribution != null
            ? String(tolComp.specDistribution)
            : null;
    }

    const high = parseFloat(tolComp?.high || 0);
    let low = parseFloat(tolComp?.low || -high);

    // --- FIX: HANDLE POSITIVE LOW VALUES ---
    if (tolComp.symmetric && low > 0) {
        low = -Math.abs(low);
    } else if (low > 0 && high > 0 && Math.abs(high - low) < 1e-9) {
        low = -Math.abs(low);
    }
    
    const halfSpan = (high - low) / 2;
    if (halfSpan === 0) return 0;
    const termDistribution = tolComp.distribution ?? toleranceObject.bandDistribution;
    if (!termDistribution || termDistribution === DISTRIBUTION_NOT_SET || !Number.isFinite(distributionDivisorValue(termDistribution))) missingAccuracyDistribution = true;

    const unit = tolComp.unit || nominalUnit;
    let valueInBaseUnits = 0;

    if (["%", "ppm", "ppb"].includes(unit)) {
      let multiplier = 0;
      if (unit === "%") multiplier = 0.01;
      else if (unit === "ppm") multiplier = 1e-6;
      else if (unit === "ppb") multiplier = 1e-9;

      if (isNaN(baseValueForRelative)) return 0;
      
      const absoluteValueInNominalUnit = halfSpan * multiplier * Math.abs(baseValueForRelative);
      valueInBaseUnits = unitSystem.toBaseUnit(absoluteValueInNominalUnit, nominalUnit);
      
    } else {
      valueInBaseUnits = unitSystem.toBaseUnit(halfSpan, unit);
    }

    hasAccuracyComponents = true;
    return valueInBaseUnits;
  };
  
  // --- 1. ACCUMULATE ACCURACY COMPONENTS ---
  // % of Indicated Value
  totalAccuracyHalfSpan_Base += calculateComponentSpan(
      toleranceObject.reading, "% of Indicated Value", nominalValue
  );

  // % Full Scale (relative to Full Scale)
  const rangeFS = fullScaleInUnit(toleranceObject, nominalUnit);
  totalAccuracyHalfSpan_Base += calculateComponentSpan(
    toleranceObject.range, "% Full Scale", rangeFS
  );

  // ONE effective floor term (floor + its legacy readings_iv alias), value-aware
  // so a blank floor never shadows a real readings_iv (see effectiveFloorTerm).
  totalAccuracyHalfSpan_Base += calculateComponentSpan(
      effectiveFloorTerm(toleranceObject), "Floor Value", nominalValue
  );

  // --- 2. CREATE THE UNIFIED ACCURACY COMPONENT ---
  if (hasAccuracyComponents && totalAccuracyHalfSpan_Base > 0) {
      
      // Calculate Standard Uncertainty (u_i) in Base Units
      const u_i_base = totalAccuracyHalfSpan_Base / activeDistributionDivisor;
      
      // Convert u_i back to Nominal Units for display
      const u_i_native = unitSystem.fromBaseUnit(u_i_base, nominalUnit);
      
      // --- CRITICAL FIX: CONVERT TO PPM FOR CALCULATOR ---
      // The useUncertaintyCalculation hook expects 'value' to be in PPM for Direct Measurements.
      // We calculate PPM here so the RSS summation works correctly.
      
      const nominalBase = unitSystem.toBaseUnit(nominalValue, nominalUnit);
      let finalValuePPM = NaN;
      let isBaseUnitValue = false;

      if (nominalBase !== 0 && !isNaN(nominalBase)) {
          finalValuePPM = (u_i_base / Math.abs(nominalBase)) * 1e6;
          // value is PPM
          isBaseUnitValue = false; 
      } else {
          // Fallback for 0 Nominal (Calculator might struggle, but this keeps data accurate)
          finalValuePPM = u_i_base;
          isBaseUnitValue = true;
      }
      
      const uniqueSuffix = toleranceObject.id ? `_${toleranceObject.id}` : '';
      const componentId = `${prefix}_accuracy${uniqueSuffix}`;

      budgetComponents.push({
        id: componentId,
        name: `${prefix} - Accuracy`,
        type: "B",
        value: finalValuePPM,        // Passing PPM to calculation engine
        isBaseUnitValue: isBaseUnitValue, 
        authoredTolerance: toleranceObject,
        toleranceLimit_native: unitSystem.fromBaseUnit(totalAccuracyHalfSpan_Base, nominalUnit),
        value_native: u_i_native,    // Passing Absolute to Table Display
        unit_native: nominalUnit,
        dof: Infinity,
        isCore: true,
        distribution: activeDistributionLabel,
        distributionDivisor: activeDistributionRaw,
        specOverride: isDistributionOverride(activeSpecDistributionRaw, activeDistributionRaw),
        specBaseline: {
          distributionOverridden: isDistributionOverride(activeSpecDistributionRaw, activeDistributionRaw),
          distributionLabel: resolveErrorDistribution(activeSpecDistributionRaw)?.label || activeSpecDistributionRaw,
        },
      });
  }

  // --- 3. HANDLE dB ---
  if (toleranceObject.db && !isNaN(parseFloat(toleranceObject.db.high))) {
      const highDb = parseFloat(toleranceObject.db.high || 0);
      const lowDb = parseFloat(toleranceObject.db.low || -highDb);
      const dbTol = (highDb - lowDb) / 2;

      if (dbTol > 0 && nominalValue > 0) {
        const dbMult = parseFloat(toleranceObject.db.multiplier) || 20;
        const dbRef = parseFloat(toleranceObject.db.ref) || 1;
        
        const dbNominal = dbMult * Math.log10(nominalValue / dbRef);
        const centerDb = (highDb + lowDb) / 2;
        const nominalAtCenterTol = dbRef * Math.pow(10, (dbNominal + centerDb) / dbMult);
        const upperValue = dbRef * Math.pow(10, (dbNominal + highDb) / dbMult);
        const absoluteDeviation = Math.abs(upperValue - nominalAtCenterTol);
  
        const ppm = convertToPPM(absoluteDeviation, nominalUnit, nominalValue, nominalUnit);

        // Use the dB component's own distribution (falling back to the
        // accumulated accuracy distribution). The prior code referenced
        // undefined `distributionDivisor`/`distributionLabel` and threw.
      const rawDbDistribution =
        toleranceObject.db.distribution != null
          ? String(toleranceObject.db.distribution)
          : activeDistributionRaw;
      const dbDistEntry = errorDistributions.find(
        (d) =>
          d.value === rawDbDistribution ||
          parseFloat(d.value) === parseFloat(rawDbDistribution)
      );
      const dbDistRaw = dbDistEntry ? dbDistEntry.value : activeDistributionRaw;
      const dbDivisor =
        dbDistRaw === DISTRIBUTION_NOT_SET
          ? NaN
          : distributionDivisorValue(dbDistRaw) || activeDistributionDivisor;
      const dbLabel = dbDistEntry?.label || activeDistributionLabel;

        if (!isNaN(ppm)) {
          const u_i = Math.abs(ppm / dbDivisor);

          budgetComponents.push({
            id: `${prefix}_db_${toleranceObject.id || "manual"}`,
            name: `${prefix} - dB`,
            type: "B",
            value: u_i,
            value_native: absoluteDeviation / dbDivisor,
            unit_native: nominalUnit,
            dof: Infinity,
            isCore: true,
            distribution: dbLabel,
            distributionDivisor: dbDistRaw,
          });
        }
     }
  }

  // --- 4. OPTIONAL: RESOLUTION COMPONENT ---
  // Only included when the instrument/UUT explicitly opted in (#10). The
  // selected resolution distribution spans one least-significant-digit.
  // The LSD lives under `measuringResolution` (instrument-range tolerances) or
  // `resolution` (inline tables / derived equation tolerances); read both, and
  // mirror the unit/distribution fallbacks the same way.
  const resVal = parseFloat(
    toleranceObject.measuringResolution ?? toleranceObject.resolution,
  );
  if (
    toleranceObject.includeResolutionInBudget &&
    !isNaN(resVal) &&
    resVal > 0
  ) {
    const resUnit =
      toleranceObject.measuringResolutionUnit ||
      toleranceObject.resolutionUnit ||
      nominalUnit;
    const resBase = unitSystem.toBaseUnit(resVal, resUnit);
    if (!isNaN(resBase) && resBase > 0) {
      // Standard distributions apply to the half-LSD error limit. The
      // resolution-specific divisors already incorporate the full LSD.
      const resDistEntry = errorDistributions.find(
        (d) =>
          parseFloat(d.value) ===
          parseFloat(
            toleranceObject.measuringResolutionDistribution ??
              toleranceObject.resolutionDistribution,
          ),
      );
      const resDistRaw = resDistEntry ? resDistEntry.value : "3.464";
      const resDivisor =
        distributionDivisorValue(resDistRaw) || distributionDivisorValue("3.464");
      const resDistLabel = resDistEntry?.label || "Rectangular (resolution)";

      const usesFullLsdDivisor = ["3.464", "4.899"].includes(resDistRaw);
      const u_i_base =
        resBase / (usesFullLsdDivisor ? resDivisor : 2 * resDivisor);
      const u_i_native = unitSystem.fromBaseUnit(u_i_base, nominalUnit);
      const nominalBase = unitSystem.toBaseUnit(nominalValue, nominalUnit);

      let finalValuePPM = NaN;
      let isBaseUnitValue = false;
      if (nominalBase !== 0 && !isNaN(nominalBase)) {
        finalValuePPM = (u_i_base / Math.abs(nominalBase)) * 1e6;
      } else {
        finalValuePPM = u_i_base;
        isBaseUnitValue = true;
      }

      budgetComponents.push({
        id: `${prefix}_resolution${toleranceObject.id ? `_${toleranceObject.id}` : ""}`,
        name: `Resolution – ${prefix}`,
        type: "B",
        value: finalValuePPM,
        isBaseUnitValue,
        value_native: u_i_native,
        unit_native: nominalUnit,
        dof: Infinity,
        isCore: true,
        distribution: resDistLabel,
        distributionDivisor: resDistRaw,
        isResolution: true,
        resolution: resVal, resolutionUnit: resUnit,
      });
    }
  }

  // --- 5. MANUAL / INSTRUMENT-LEVEL TYPE B COMPONENTS ---
  // User-authored Type B components. Stored as raw inputs so they resolve
  // against whichever measurement point the range is used at, just like the
  // accuracy components above. Each is either a tolerance limit (with a
  // distribution divisor) or a directly-entered standard uncertainty.
  //
  // Shared resolver for a "manual-like" Type B component, used for both the
  // per-range manual components (tolerance.manualComponents, authored in the
  // ToleranceForm) and the instrument-level associated components
  // (instrumentTypeBComponents). The `fromInstrument` flag only affects the id
  // namespace + a marker flag so the budget table can route edits to the right
  // source.
  const buildManualLikeComponent = (mc, idx, { fromInstrument = false } = {}) => {
    if (!mc || typeof mc !== "object") return null;

    const isStandard = mc.inputMode === "standard";
    const structuredTolerance =
      !isStandard && mc.tolerance && typeof mc.tolerance === "object" &&
      Object.keys(mc.tolerance).some((key) => mc.tolerance[key]);

    if (structuredTolerance) {
      const resolved = calculateUncertaintyFromToleranceObject(
        mc.tolerance,
        referenceMeasurementPoint,
        false,
        { unitContext: "budget" },
      );
      if (!Number.isFinite(resolved.standardUncertainty) || resolved.standardUncertainty <= 0) {
        return null;
      }
      const firstBreakdown = resolved.breakdown?.[0];
      const distRaw = firstBreakdown?.divisor
        ? String(firstBreakdown.divisor)
        : DISTRIBUTION_NOT_SET;
      const distLabel = firstBreakdown?.distributionLabel || "Tolerance / Error limits";
      const label = (mc.name && String(mc.name).trim()) || "Manual";
      const valueNative = convertPpmToUnit(
        resolved.standardUncertainty,
        nominalUnit,
        referenceMeasurementPoint,
      );
      const nominalBase = unitSystem.toBaseUnit(nominalValue, nominalUnit);
      return {
        id: `${prefix}_${fromInstrument ? "instrTypeB" : "manual"}_${mc.id || idx}${toleranceObject.id ? `_${toleranceObject.id}` : ""}`,
        name: `${prefix} - ${label}`,
        type: "B",
        value: resolved.standardUncertainty,
        isBaseUnitValue: nominalBase === 0 || !Number.isFinite(nominalBase),
        value_native: valueNative,
        unit_native: nominalUnit,
        dof: Infinity,
        isCore: true,
        distribution: distLabel,
        distributionDivisor: distRaw,
        isManual: true,
        fromInstrument,
        manualSourceId: mc.id ?? idx,
        manualInputMode: "tolerance",
        manualRawValue: mc.tolerance,
        manualUnit: nominalUnit,
        specOverride: false,
        specBaseline: {
          value: mc.tolerance,
          unit: nominalUnit,
          distributionLabel: distLabel,
          valueOverridden: false,
          distributionOverridden: false,
        },
      };
    }

    const rawMagnitude = parseFloat(
      isStandard ? mc.standardUncertainty : mc.toleranceLimit,
    );
    if (isNaN(rawMagnitude) || rawMagnitude <= 0) return null;

    const unit = mc.unit;

    // A directly-entered standard uncertainty is already u_i (divisor 1); a
    // tolerance limit is divided by the selected distribution's divisor.
    let distRaw = "1.000";
    let distLabel = "Standard Uncertainty (Input is uᵢ)";
    let divisor = 1;
    if (!isStandard) {
      const rawManualDistribution =
        mc.distribution != null ? String(mc.distribution) : DISTRIBUTION_NOT_SET;
      const distEntry = errorDistributions.find(
        (d) =>
          d.value === rawManualDistribution ||
          parseFloat(d.value) === parseFloat(rawManualDistribution),
      );
      distRaw = distEntry
        ? distEntry.value
        : rawManualDistribution;
      divisor =
        distRaw === DISTRIBUTION_NOT_SET
          ? NaN
          : distributionDivisorValue(distRaw);
      distLabel =
        distEntry?.label ||
        (distRaw === DISTRIBUTION_NOT_SET ? "Not Set" : "Rectangular");
    }

    // Convert the raw magnitude into SI base units. Relative units (%/ppm/ppb)
    // scale with the point's nominal; absolute units convert directly.
    let magnitudeBase;
    if (["%", "ppm", "ppb"].includes(unit)) {
      const multiplier = unit === "%" ? 0.01 : unit === "ppm" ? 1e-6 : 1e-9;
      if (isNaN(nominalValue)) return null;
      const inNominalUnit = rawMagnitude * multiplier * nominalValue;
      magnitudeBase = unitSystem.toBaseUnit(inNominalUnit, nominalUnit);
    } else {
      magnitudeBase = unitSystem.toBaseUnit(rawMagnitude, unit);
    }
    if (isNaN(magnitudeBase)) return null;

    const u_i_base = Math.abs(magnitudeBase) / divisor;
    const u_i_native = unitSystem.fromBaseUnit(u_i_base, nominalUnit);
    const nominalBase = unitSystem.toBaseUnit(nominalValue, nominalUnit);

    let finalValuePPM = NaN;
    let isBaseUnitValue = false;
    if (nominalBase !== 0 && !isNaN(nominalBase)) {
      finalValuePPM = (u_i_base / Math.abs(nominalBase)) * 1e6;
    } else {
      finalValuePPM = u_i_base;
      isBaseUnitValue = true;
    }

    const label = (mc.name && String(mc.name).trim()) || "Manual";

    // Deviation tracking for the budget-table "!" indicator. When the user
    // tweaks the value or distribution away from the instrument spec, the
    // originally-specced figures are preserved on the component as `spec*`
    // snapshots (see handleComponentUpdate). Compare against them so the row can
    // flag that it no longer matches the found spec.
    const specMagnitude = isStandard
      ? mc.specStandardUncertainty
      : mc.specToleranceLimit;
    const valueOverridden =
      specMagnitude != null &&
      Number(specMagnitude) !== Number(isStandard ? mc.standardUncertainty : mc.toleranceLimit);
    const distributionOverridden =
      !isStandard && isDistributionOverride(mc.specDistribution, mc.distribution);
    const specDistLabel =
      errorDistributions.find((d) => parseFloat(d.value) === parseFloat(mc.specDistribution))
        ?.label || mc.specDistribution;

    const idNamespace = fromInstrument ? "instrTypeB" : "manual";

    return {
      id: `${prefix}_${idNamespace}_${mc.id || idx}${toleranceObject.id ? `_${toleranceObject.id}` : ""}`,
      name: `${prefix} - ${label}`,
      type: "B",
      value: finalValuePPM,
      isBaseUnitValue,
      value_native: u_i_native,
      unit_native: nominalUnit,
      dof: Infinity,
      isCore: true,
      distribution: distLabel,
      distributionDivisor: distRaw,
      isManual: true,
      // Marks an instrument-associated Type B (vs a per-range manual component)
      // so the budget table / breakdown can label its origin.
      fromInstrument,
      // Source linkage + raw spec inputs so the budget table can show/edit the
      // entered value and route changes back to this exact manual component.
      manualSourceId: mc.id ?? idx,
      manualInputMode: isStandard ? "standard" : "tolerance",
      manualRawValue: isStandard ? mc.standardUncertainty : mc.toleranceLimit,
      manualUnit: unit,
      specOverride: valueOverridden || distributionOverridden,
      specBaseline: {
        value: specMagnitude,
        unit,
        distributionLabel: specDistLabel,
        valueOverridden,
        distributionOverridden,
      },
    };
  };

  // Per-range manual Type B components authored on the tolerance itself.
  const manualComponents = Array.isArray(toleranceObject.manualComponents)
    ? toleranceObject.manualComponents
    : [];
  manualComponents.forEach((mc, idx) => {
    const comp = buildManualLikeComponent(mc, idx, { fromInstrument: false });
    if (comp) budgetComponents.push(comp);
  });

  // Instrument-level associated Type B components (e.g. head pressure) — added
  // whenever this instrument's accuracy contributes to the budget.
  (Array.isArray(instrumentTypeBComponents) ? instrumentTypeBComponents : []).forEach(
    (mc, idx) => {
      if (!typeBScopeMatches(mc, resolvedScopeContext)) return;
      const comp = buildManualLikeComponent(mc, idx, { fromInstrument: true });
      if (comp) budgetComponents.push(comp);
    },
  );

  return [...budgetComponents.map(component => {
    const resolutionMismatch = component.isResolution ? budgetUnitMismatch(component.resolutionUnit, nominalUnit, unitSystem) : null;
    const manualMismatch = component.isManual ? budgetUnitMismatch(component.manualUnit, nominalUnit, unitSystem) : null;
    const componentMismatch = resolutionMismatch || manualMismatch || mismatch;
    // A missing or incompatible point unit cannot supply the native display
    // frame. Retain the instrument frame; internal PPM/base values stay intact.
    const physicalUnit = unit => unit && !relativeBudgetUnit(unit) ? unit : null;
    const sourceUnit = (component.isResolution
      ? component.resolutionUnit
      : component.isManual ? physicalUnit(component.manualUnit) : null)
      || toleranceObject.unit || toleranceObject.functionUnit
      || ["floor", "readings_iv", "reading", "range"].map(key => physicalUnit(toleranceObject[key]?.unit)).find(Boolean);
    if (sourceUnit && (!nominalUnit || (componentMismatch && budgetUnitMismatch(sourceUnit, nominalUnit, unitSystem)))) {
      const scale = (unitSystem.units[component.unit_native]?.to_si || 1) / (unitSystem.units[sourceUnit]?.to_si || 1);
      component = { ...component, unit_native: sourceUnit,
        value_native: component.value_native == null ? null : component.value_native * scale,
        ...(component.toleranceLimit_native != null ? { toleranceLimit_native: component.toleranceLimit_native * scale } : {}),
      };
    }

    if (componentMismatch) {
      // Preserve the source specification for display. Numeric uncertainty stays
      // unresolved: incompatible dimensions must never be relabeled as the UUT.
      const authoredTolerance = component.isResolution
        ? { floor: { high: component.resolution, symmetric: true, unit: component.resolutionUnit } }
        : component.isManual
          ? { floor: { high: component.manualRawValue, symmetric: true, unit: component.manualUnit } }
        : toleranceObject;
      return unresolvedComponent({ ...component, authoredTolerance }, componentMismatch);
    }
    if (!Number.isFinite(Number(component.value_native)) || component.distribution === "Not Set" || (component.name.endsWith(" - Accuracy") && missingAccuracyDistribution)) {
      return unresolvedComponent(component, "Choose an error limit distribution to calculate standard uncertainty.");
    }
    return component;
  }), ...secondaryComponents];
};

const sameId = (left, right) =>
  left !== undefined &&
  left !== null &&
  right !== undefined &&
  right !== null &&
  String(left) === String(right);

const instrumentIdentityMatches = (left = {}, right = {}) =>
  Boolean(left.manufacturer || left.model) &&
  String(left.manufacturer || "") === String(right.manufacturer || "") &&
  String(left.model || "") === String(right.model || "");

const normalizeTypeBText = (value) =>
  String(value || "").trim().toLowerCase();

const sameLooseValue = (left, right) => {
  if (left === undefined || left === null || left === "") return false;
  if (right === undefined || right === null || right === "") return false;
  const leftNum = Number(left);
  const rightNum = Number(right);
  if (Number.isFinite(leftNum) && Number.isFinite(rightNum)) {
    return Math.abs(leftNum - rightNum) <= Math.max(1e-12, Math.abs(rightNum) * 1e-9);
  }
  return String(left) === String(right);
};

const componentNameMatchesTypeB = (component, typeB) => {
  const typeBName = normalizeTypeBText(typeB?.name);
  if (!typeBName) return false;
  const names = [
    component?.name,
    component?.sourcePointLabel,
    String(component?.sourcePointLabel || "").split(" - ").pop(),
  ].map(normalizeTypeBText);
  return names.includes(typeBName);
};

const storedComponentMatchesTypeB = (component, typeB) => {
  if (!componentNameMatchesTypeB(component, typeB)) return false;
  const original = component?.originalInput || {};
  const mode = original.inputMode === "standard" ? "standard" : "tolerance";
  const typeBMode = typeB?.inputMode === "standard" ? "standard" : "tolerance";
  if (mode !== typeBMode) return false;

  const originalMagnitude =
    mode === "standard"
      ? original.standardUncertainty ?? component.manualRawValue
      : original.toleranceLimit ?? component.manualRawValue;
  const typeBMagnitude =
    mode === "standard" ? typeB?.standardUncertainty : typeB?.toleranceLimit;
  if (!sameLooseValue(originalMagnitude, typeBMagnitude)) return false;

  if (
    original.unit &&
    typeB?.unit &&
    String(original.unit) !== String(typeB.unit)
  ) {
    return false;
  }

  if (
    mode !== "standard" &&
    original.errorDistributionDivisor &&
    typeB?.distribution &&
    !sameLooseValue(original.errorDistributionDivisor, typeB.distribution)
  ) {
    return false;
  }

  return true;
};

const findFreshTypeBListForTmde = (
  sourceTmdeId,
  tmdeTolerances = [],
  sessionTmdes = [],
  instruments = [],
) => {
  const pointInstance = (tmdeTolerances || []).find(
    (tmde) => sameId(tmde?.id, sourceTmdeId) || sameId(tmde?.sourceId, sourceTmdeId),
  );
  const masterId = pointInstance?.sourceId ?? sourceTmdeId;
  const sessionMaster = (sessionTmdes || []).find(
    (tmde) => sameId(tmde?.id, masterId) || sameId(tmde?.sourceId, masterId),
  );
  const sourceInstrument =
    sessionMaster?.instrument ||
    pointInstance?.instrument ||
    pointInstance?.sourceInstrument ||
    {};
  const linkId =
    sourceInstrument.libraryInstrumentId ||
    sourceInstrument.sourceId ||
    sourceInstrument.id;
  const libraryInstrument = (instruments || []).find((instrument) => {
    const candidateLink =
      instrument.libraryInstrumentId || instrument.sourceId || instrument.id;
    return (
      (linkId && sameId(candidateLink, linkId)) ||
      (sourceInstrument.sourceId && sameId(instrument.sourceId, sourceInstrument.sourceId)) ||
      instrumentIdentityMatches(instrument, sourceInstrument)
    );
  });

  const lists = [
    sessionMaster?.instrument?.typeBComponents,
    pointInstance?.instrument?.typeBComponents,
    pointInstance?.sourceInstrument?.typeBComponents,
    pointInstance?.typeBComponents,
    libraryInstrument?.typeBComponents,
  ];
  const list = lists.find((candidate) => Array.isArray(candidate));
  return { list: list || [], sourceFound: Array.isArray(list) };
};

const updateSourcePointLabel = (component, name) => {
  if (!component.variableType) return name;
  const prefix = String(component.sourcePointLabel || "").split(" - ")[0];
  return prefix && prefix !== component.sourcePointLabel
    ? `${prefix} - ${name}`
    : name;
};

const inferLinkedTypeB = (
  component,
  tmdeTolerances = [],
  sessionTmdes = [],
  instruments = [],
) => {
  if (!component?.originalInput || component?.sourceTmdeId) return null;
  const matches = [];
  const seen = new Set();

  (tmdeTolerances || []).forEach((tmde) => {
    const sourceTmdeId = tmde?.id ?? tmde?.sourceId;
    if (sourceTmdeId === undefined || sourceTmdeId === null) return;
    const freshTypeBList = findFreshTypeBListForTmde(
      sourceTmdeId,
      tmdeTolerances,
      sessionTmdes,
      instruments,
    );
    if (!freshTypeBList.sourceFound) return;
    freshTypeBList.list.forEach((candidate) => {
      if (!storedComponentMatchesTypeB(component, candidate)) return;
      const key = `${String(sourceTmdeId)}::${String(candidate?.id)}`;
      if (seen.has(key)) return;
      seen.add(key);
      matches.push({ sourceTmdeId, typeB: candidate });
    });
  });

  return matches.length === 1 ? matches[0] : null;
};

export const refreshLinkedTypeBComponents = ({
  components = [],
  tmdeTolerances = [],
  sessionTmdes = [],
  instruments = [],
  getReferencePoint = () => null,
} = {}) => {
  if (!Array.isArray(components) || components.length === 0) return [];

  return components.map((component) => {
    const inferred = !component?.typeBSourceId
      ? inferLinkedTypeB(component, tmdeTolerances, sessionTmdes, instruments)
      : null;
    const typeBSourceId = component?.typeBSourceId || inferred?.typeB?.id;
    const typeBSourceTmdeId =
      component?.typeBSourceTmdeId || inferred?.sourceTmdeId;

    if (!typeBSourceId || !typeBSourceTmdeId) {
      return component;
    }

    const freshTypeBList = findFreshTypeBListForTmde(
      typeBSourceTmdeId,
      tmdeTolerances,
      sessionTmdes,
      instruments,
    );
    if (!freshTypeBList.sourceFound) return component;
    const freshTypeB = freshTypeBList.list.find((candidate) =>
      sameId(candidate?.id, typeBSourceId),
    );
    if (!freshTypeB) return null;

    const name =
      (freshTypeB.name && String(freshTypeB.name).trim()) ||
      component.name ||
      "Type B";
    const referencePoint = getReferencePoint(component);
    const [resolved] = getBudgetComponentsFromTolerance(
      { name },
      referencePoint,
      [freshTypeB],
    );
    const isStandard = freshTypeB.inputMode === "standard";
    const divisor = String(
      resolved?.distributionDivisor ||
        freshTypeB.distribution ||
        component.originalInput?.errorDistributionDivisor ||
        "1.732",
    );

    return {
      ...component,
      typeBSourceId,
      typeBSourceTmdeId,
      name,
      ...(resolved
        ? {
            pendingReason: resolved.pendingReason || null,
            value: resolved.value,
            isBaseUnitValue: resolved.isBaseUnitValue,
            value_native: resolved.value_native,
            unit_native: resolved.unit_native,
            distribution: resolved.distribution,
            distributionDivisor: resolved.distributionDivisor,
          }
        : {}),
      sourcePointLabel: updateSourcePointLabel(component, name),
      originalInput: {
        ...(component.originalInput || {}),
        inputMode: isStandard ? "standard" : "tolerance",
        standardUncertainty: freshTypeB.standardUncertainty || "",
        toleranceLimit: freshTypeB.toleranceLimit || "",
        errorDistributionDivisor: divisor,
        unit: freshTypeB.unit,
        useFiniteDof: false,
      },
    };
  }).filter(Boolean);
};

/**
 * Build the single resolution budget component contributed by the *UUT itself*
 * (its measuring resolution / least-significant digit), when the user has ticked
 * "Include resolution in uncertainty budget". This is what replaces the old
 * manually-added "TI Resolution" component.
 *
 * Tolerant of the several shapes a UUT tolerance can take: the flattened test-
 * point object (measuringResolution at top level), a nested `.tolerances`, or an
 * instrument range that carries the value in its `resolution` column.
 *
 * Returns one component (stable `componentId: "UUT Resolution"`, `isResolution`)
 * or null when not opted in / no usable resolution. The math mirrors the
 * resolution block of getBudgetComponentsFromTolerance. Standard distribution
 * divisors describe the half-LSD error limit, while the resolution-specific
 * divisors (sqrt(12), sqrt(24)) already describe the full LSD.
 */
export const getUutResolutionComponent = (
  uutTolerance,
  referenceMeasurementPoint
) => {
  // A blank unit is a valid scale-one numeric frame. Missing VALUES still
  // defer relative terms; do not require a display unit to evaluate numbers.
  if (referenceMeasurementPoint && !hasNominalValue(referenceMeasurementPoint)) {
    const component = getUutResolutionComponent(uutTolerance, { ...referenceMeasurementPoint, value: 1 });
    return component ? absoluteBudgetComponent(component, unitSystem) : null;
  }
  let tol = uutTolerance;
  if (Array.isArray(tol)) tol = tol[0];
  if (!tol || typeof tol !== "object") return null;

  const nested = tol.tolerances && typeof tol.tolerances === "object" ? tol.tolerances : {};

  const optedIn = tol.includeResolutionInBudget ?? nested.includeResolutionInBudget;
  if (!optedIn) return null;

  const hasValidNominal =
    referenceMeasurementPoint &&
    referenceMeasurementPoint.value !== null &&
    referenceMeasurementPoint.value !== undefined &&
    referenceMeasurementPoint.value !== "" &&
    referenceMeasurementPoint.unit;
  if (!hasValidNominal) return null;

  const resVal = parseFloat(
    tol.measuringResolution ?? tol.resolution ?? nested.measuringResolution ?? nested.resolution
  );
  if (isNaN(resVal) || resVal <= 0) return null;

  const nominalValue = parseFloat(referenceMeasurementPoint.value);
  const nominalUnit = referenceMeasurementPoint.unit;
  const resUnit =
    tol.measuringResolutionUnit || tol.resolutionUnit || nested.measuringResolutionUnit || nested.resolutionUnit || nominalUnit;
  const resBase = unitSystem.toBaseUnit(resVal, resUnit);
  if (isNaN(resBase) || resBase <= 0) return null;

  const resDistRawSource =
    tol.measuringResolutionDistribution ?? nested.measuringResolutionDistribution;
  const resDistEntry = errorDistributions.find(
    (d) => parseFloat(d.value) === parseFloat(resDistRawSource)
  );
  const resDistRaw = resDistEntry ? resDistEntry.value : "3.464";
  const resDivisor =
    distributionDivisorValue(resDistRaw) || distributionDivisorValue("3.464");
  const resDistLabel = resDistEntry?.label || "Rectangular (resolution)";

  // Do not halve the resolution twice. "Rectangular (resolution)" uses
  // LSD/sqrt(12), and "Triangular (resolution)" uses LSD/sqrt(24). The regular
  // rectangular/triangular options describe a +/- LSD/2 limit and therefore
  // retain the explicit factor of two.
  const usesFullLsdDivisor = ["3.464", "4.899"].includes(resDistRaw);
  const u_i_base = resBase / (usesFullLsdDivisor ? resDivisor : 2 * resDivisor);
  const u_i_native = unitSystem.fromBaseUnit(u_i_base, nominalUnit);
  const nominalBase = unitSystem.toBaseUnit(nominalValue, nominalUnit);

  let finalValuePPM = NaN;
  let isBaseUnitValue = false;
  if (nominalBase !== 0 && !isNaN(nominalBase)) {
    finalValuePPM = (u_i_base / Math.abs(nominalBase)) * 1e6;
  } else {
    finalValuePPM = u_i_base;
    isBaseUnitValue = true;
  }

  const mismatch = budgetUnitMismatch(resUnit, nominalUnit, unitSystem);
  return {
    id: "uut_resolution",
    pendingReason: mismatch,
    componentId: "UUT Resolution",
    name: "UUT Resolution",
    type: "B",
    value: mismatch ? null : finalValuePPM,
    isBaseUnitValue,
    value_native: mismatch ? null : u_i_native,
    unit_native: nominalUnit,
    dof: Infinity,
    isCore: true,
    distribution: resDistLabel,
    distributionDivisor: resDistRaw,
    isResolution: true,
    resolution: resVal, resolutionUnit: resUnit,
    sourcePointLabel: `${resVal} ${resUnit} LSD`,
  };
};

export const removeSavedBudgetComponent = (components = [], componentId) => {
  const savedComponents = Array.isArray(components) ? components : [];
  const id = String(componentId);
  const hasMatch = savedComponents.some(
    (component) => String(component?.id) === id,
  );
  return {
    removed: hasMatch,
    components: hasMatch
      ? savedComponents.filter((component) => String(component?.id) !== id)
      : savedComponents,
  };
};
