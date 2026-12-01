import { convertToPPM, unitSystem } from "./uncertaintyMath";
import { budgetUnitMismatch, hasNominalValue } from "./incompleteBudget";

// Keep the observations in their authored unit. Re-resolve the contribution
// whenever its input/point changes, so fixing a mismatch clears the warning.
export function resolveRepeatabilityComponent(component, nominal = {}) {
  const data = component.savedInputs;
  if (!data || component.type !== "A") return component;
  // Older sessions have no averaging count and retain their original uncertainty.
  const sampleCount = Number(data.samplesPerObservation ?? 1);
  const standardUncertainty = data.stdDev / Math.sqrt(
    Number.isSafeInteger(sampleCount) && sampleCount >= 1 ? sampleCount : 1,
  );
  const mismatch = budgetUnitMismatch(data.unit, nominal?.unit, unitSystem);
  const converted = !mismatch && Boolean(nominal.unit) && hasNominalValue(nominal) && Number(nominal.value) !== 0
    ? convertToPPM(standardUncertainty, data.unit, nominal.value, nominal.unit, null, true) : null;
  const pendingReason = mismatch || converted?.warning || null;
  return { ...component, value_native: standardUncertainty, unit_native: data.unit,
    pendingReason, value: pendingReason ? null : converted?.value ?? unitSystem.toBaseUnit(standardUncertainty, data.unit),
    isBaseUnitValue: !converted, distribution: "Normal (Std. Unc.)", distributionDivisor: "1" };
}
