import { canonicalUnit, getUniqueUnits, getUnitDisplayLabel, unitSystem } from './uncertaintyMath';

const modelFor = unit => {
  const key = canonicalUnit(unit || 'Units');
  const model = unitSystem.units[key];
  if (!model || !Number.isFinite(model.to_si) || model.to_si <= 0) throw Error('Choose a recognized unit.');
  return { key, ...model, base: model.prefixBase || key };
};
const quantityFamily = quantity => ['Ratio', 'Unitless'].includes(quantity) ? 'Ratio' : quantity;
export const conversionQuantity = unit => quantityFamily(unitSystem.getQuantity(unit || 'Units'));
export const conversionUnitBase = unit => {
  const key = canonicalUnit(unit || 'Units');
  return unitSystem.units[key]?.prefixBase || key;
};

/** Complete registry-backed catalog; custom choices remain scoped to this session. */
export function unitConverterCatalog(customUnits = []) {
  const units = getUniqueUnits([...Object.keys(unitSystem.units), ...customUnits])
    .filter(unit => unitSystem.units[unit]);
  const groups = new Map();
  for (const unit of units) {
    const quantity = conversionQuantity(unit);
    const label = quantity.startsWith('Compound:') ? 'Custom unit' : quantity === 'Ratio' ? 'Ratio / unitless'
      : quantity.replace(/([a-z])([A-Z])/g, '$1 $2');
    if (!groups.has(label)) groups.set(label, []);
    groups.get(label).push({value:unit, label:getUnitDisplayLabel(unit), functionName:label});
  }
  return [...groups].sort(([a], [b]) => a.localeCompare(b)).map(([label, options]) => ({label, options}));
}

// Absolute coordinates are distinct from uncertainty magnitudes. The budget's
// toBaseUnit/fromBaseUnit retain their scale-only contract. Temperature formulas:
// https://www.nist.gov/pml/owm/si-units-temperature
// Log ratios: https://www.nist.gov/pml/special-publication-811/nist-guide-si-chapter-8
export function convertMeasurementUnit(raw, fromUnit, toUnit, {temperatureMode = 'absolute', decibelMode = 'power'} = {}) {
  if (raw === null || raw === undefined || String(raw).trim() === '' || !Number.isFinite(Number(raw))) throw Error('Enter a finite number.');
  const value = Number(raw), from = modelFor(fromUnit), to = modelFor(toUnit);
  const quantity = quantityFamily(from.quantity);
  if (quantity !== quantityFamily(to.quantity)) throw Error('Choose units for the same quantity.');
  if (from.key === to.key) return value;
  const fromScale = unitSystem.toBaseUnit(1, from.key), toScale = unitSystem.toBaseUnit(1, to.key);
  let result;
  // Prefix changes within one coordinate family need no offset/log round trip.
  // This also preserves very small values instead of cancelling against 273.15.
  if (from.base === to.base) result = unitSystem.fromBaseUnit(unitSystem.toBaseUnit(value, from.key), to.key);
  else if (['Temperature', 'DewPoint'].includes(quantity) && temperatureMode === 'absolute') {
    const celsiusRoots = ['degC', 'degC dp'];
    const fahrenheitRoots = ['degF', 'degF dp'];
    const known = base => [...celsiusRoots, ...fahrenheitRoots, 'K'].includes(base);
    if (!known(from.base) || !known(to.base)) throw Error('Use Temperature difference for compound temperature units.');
    const fromPrefixScale = fromScale / unitSystem.units[from.base].to_si;
    const toPrefixScale = toScale / unitSystem.units[to.base].to_si;
    const coordinate = value * fromPrefixScale;
    const celsius = fahrenheitRoots.includes(from.base) ? (coordinate - 32) * 5 / 9 : from.base === 'K' ? coordinate - 273.15 : coordinate;
    const target = fahrenheitRoots.includes(to.base) ? celsius * 9 / 5 + 32 : to.base === 'K' ? celsius + 273.15 : celsius;
    result = target / toPrefixScale;
  } else if (quantity === 'Power' && (from.base === 'dBm' || to.base === 'dBm')) {
    // dBm is a power level referenced to 1 mW, including scaled dBm selectors.
    const watts = from.base === 'dBm' ? 1e-3 * 10 ** (value * fromScale / 10) : unitSystem.toBaseUnit(value, from.key);
    if (to.base === 'dBm' && watts <= 0) throw Error('Power must be greater than zero to convert to dBm.');
    result = to.base === 'dBm' ? 10 * Math.log10(watts / 1e-3) / toScale : unitSystem.fromBaseUnit(watts, to.key);
  } else if (quantity === 'Ratio' && (from.base === 'dB' || to.base === 'dB')) {
    const divisor = decibelMode === 'amplitude' ? 20 : 10;
    const ratio = from.base === 'dB' ? 10 ** (value * fromScale / divisor) : unitSystem.toBaseUnit(value, from.key);
    if (to.base === 'dB' && ratio <= 0) throw Error('A ratio must be greater than zero to convert to dB.');
    result = to.base === 'dB' ? divisor * Math.log10(ratio) / toScale : unitSystem.fromBaseUnit(ratio, to.key);
  } else {
    if ([from.base, to.base].includes('psig') && [from.base, to.base].includes('psia')) throw Error('Gauge-to-absolute pressure conversion needs the reference pressure.');
    result = unitSystem.fromBaseUnit(unitSystem.toBaseUnit(value, from.key), to.key);
  }
  if (!Number.isFinite(result)) throw Error('The result is outside the supported numeric range.');
  return Object.is(result, -0) ? 0 : result;
}
