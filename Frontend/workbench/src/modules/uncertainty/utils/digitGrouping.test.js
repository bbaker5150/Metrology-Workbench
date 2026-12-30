import { expect, it } from 'vitest';
import { groupDigits } from './digitGrouping';
import { getUnitDisplayLabel } from './uncertaintyMath';

it.each([
  ['1000', '1,000'], [1234567, '1,234,567'], ['-25000 V', '-25,000 V'], ['999', '999'],
  ['1000.12345', '1,000.12345'], ['0.12345', '0.12345'], ['1.2345e+10', '1.2345e+10'],
  ['1,000 Hz', '1,000 Hz'], ['5522A', '5522A'], [null, ''],
])('groups %s for display as %s', (value, text) => expect(groupDigits(value)).toBe(text));

it('writes prefixed inches without the period used by plain inches', () => {
  expect(getUnitDisplayLabel('uin')).toBe('µin');
  expect(getUnitDisplayLabel('in')).toBe('in.');
});
