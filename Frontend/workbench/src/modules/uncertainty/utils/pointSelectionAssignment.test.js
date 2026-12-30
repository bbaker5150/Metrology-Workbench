import { expect, it } from 'vitest';
import { pointsToAssign, shareRangeChoice } from './pointSelectionAssignment';
import { choosePointRange, getPointUutRanges } from './pointUutRange';

const uut = { id: 'u', instrument: { functions: [{ id: 'f', name: 'Voltage', unit: 'V', ranges: [
  { id: 'low', min: 0, max: 10, unit: 'V', tolerances: { floor: { high: 1, low: -1, unit: 'V' } } },
  { id: 'high', min: 0, max: 100, unit: 'V', tolerances: { floor: { high: 2, low: -2, unit: 'V' } } },
] }] } };
const point = (id, value, extra = {}) => ({ id, activeUutId: 'u', associatedUutIds: ['u'], uutTolerance: { rangeSelection: 'required' },
  testPointInfo: { parameter: { name: 'Voltage', value, unit: 'V' } }, ...extra });
const rangeId = entry => entry.uutTolerance?.rangeId ?? entry.uutTolerance?.id;

it('applies an edit to the whole selection only when the edited point belongs to it', () => {
  expect([...pointsToAssign(['a', 'b'], ['b'])]).toEqual(['a', 'b']);
  expect([...pointsToAssign(['a', 'b'], ['c', 'd'])]).toEqual(['c']);
  expect([...pointsToAssign(['a', 'b'], ['c', 'a'])]).toEqual(['a', 'b']);
});

it('shares a UUT range with the selected points it can measure', () => {
  const points = [point('a', 5), point('b', 6), point('c', 50), point('d', 7), point('e', 8, { activeUutId: 'other' })];
  const range = getPointUutRanges(uut)[0];
  const updated = { ...points[0], uutTolerance: choosePointRange(range) };
  const next = shareRangeChoice(points, ['a', 'b', 'c', 'e'], points[0], updated, uut);
  expect(rangeId(next[1])).toBe('low');
  expect(next[1].uutTolerance.rangeSelection).toBe('explicit');
  // Out of range, not selected, and on another UUT.
  expect([next[2], next[3], next[4]]).toEqual([points[2], points[3], points[4]]);
  expect(shareRangeChoice(points, ['b', 'c'], points[0], updated, uut)).toBe(points);
});
