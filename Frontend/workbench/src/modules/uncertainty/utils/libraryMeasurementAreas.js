import { conversionQuantity } from './unitConversion';
import { instrumentFunctions } from './functionGrouping';
import { makeMeasurementAreaKey } from './measurementAreaGrouping';
import { MEASUREMENT_AREA_COLORS } from './measurementAreaColors';

export const UNASSIGNED_LIBRARY_AREA = 'Measurement';
const clean = value => String(value ?? '').trim();

// A library definition has no measurement area of its own: that belongs to the
// session it is used in. To group the library like the session tables, name
// the area from what the instrument measures. This is display only.
export function libraryInstrumentArea(instrument = {}) {
  if (clean(instrument.measurementArea)) return clean(instrument.measurementArea);
  const functions = instrumentFunctions(instrument);
  const unit = functions.flatMap(fn => fn.units || []).map(clean).find(Boolean);
  const quantity = unit ? conversionQuantity(unit) : null;
  if (quantity && quantity !== 'Ratio' && !quantity.startsWith('Compound:')) return quantity.replace(/([a-z])([A-Z])/g, '$1 $2');
  return functions.map(fn => clean(fn.name)).find(Boolean) || UNASSIGNED_LIBRARY_AREA;
}

const areaOrder = (a, b) => Number(b === UNASSIGNED_LIBRARY_AREA) - Number(a === UNASSIGNED_LIBRARY_AREA)
  || a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' });

// Areas in the open session keep their color here. `known` remembers the rest,
// so adding an instrument never recolors the areas already on screen.
export function libraryAreaGroups(rows = [], sessionColors = new Map(), known = new Map()) {
  const names = new Map();
  for (const row of rows) for (const name of row.measurementAreaNames || []) {
    const key = makeMeasurementAreaKey(name);
    if (!names.has(key)) names.set(key, clean(name) || UNASSIGNED_LIBRARY_AREA);
  }
  const areas = [...names].sort(([, a], [, b]) => areaOrder(a, b));
  areas.forEach(([key]) => { if (sessionColors.get(key)) known.set(key, sessionColors.get(key)); });
  return areas.map(([key, name]) => {
    if (!known.has(key)) {
      const used = [...known.values()].map(color => clean(color).toLowerCase());
      known.set(key, MEASUREMENT_AREA_COLORS.find(color => !used.includes(color)) || MEASUREMENT_AREA_COLORS[known.size % MEASUREMENT_AREA_COLORS.length]);
    }
    return { name, unit: '', color: known.get(key) };
  });
}
