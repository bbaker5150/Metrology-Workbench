import { expect, it } from 'vitest';
import { libraryAreaGroups, libraryInstrumentArea } from './libraryMeasurementAreas';
import { MEASUREMENT_AREA_COLORS } from './measurementAreaColors';

const instrument = (unit, name = '', extra = {}) => ({ functions: [{ name, unit, ranges: unit ? [{ id: 'r', unit }] : [] }], ...extra });

it.each([
  ['the quantity of its unit', instrument('kPa'), 'Pressure'],
  ['its unit before its function name', instrument('V', 'DC Voltage'), 'Voltage'],
  ['the area it was stored with', instrument('ozf', 'Weight', { measurementArea: 'Bearing Torque' }), 'Bearing Torque'],
  ['its function name when a ratio says nothing', instrument('%', 'Gain'), 'Gain'],
  ['its first function', { functions: [...instrument('V').functions, ...instrument('Ohm').functions] }, 'Voltage'],
  ['nothing yet', instrument(''), 'Measurement'],
  ['nothing at all', undefined, 'Measurement'],
])('files an instrument under %s', (_, value, area) => expect(libraryInstrumentArea(value)).toBe(area));

it('lists new instruments first, uses session colors and keeps a color once given', () => {
  const rows = names => names.map(name => ({ measurementAreaNames: [name] }));
  const known = new Map(), session = new Map([['pressure', '#123456']]);
  const first = libraryAreaGroups(rows(['Voltage', 'Pressure', 'Measurement', 'pressure']), session, known);
  expect(first.map(area => area.name)).toEqual(['Measurement', 'Pressure', 'Voltage']);
  expect(first[1].color).toBe('#123456');
  expect(new Set(first.map(area => area.color)).size).toBe(3);
  const later = libraryAreaGroups(rows(['Voltage', 'Pressure', 'Length', 'Measurement']), session, known);
  expect(later.find(area => area.name === 'Voltage').color).toBe(first[2].color);
  expect(MEASUREMENT_AREA_COLORS).toContain(later.find(area => area.name === 'Length').color);
});
