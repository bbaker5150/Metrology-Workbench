import { expect, it } from 'vitest';
import { formatSignificant, groupDigits, groupMathDigits, withoutDigitGroups } from './digitGrouping';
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

it.each([
  [24750, 4, '24,750'], [1234.5678, 4, '1,235'], [-1500, 3, '-1,500'], [0.000675, 3, '0.000675'], [3, 3, '3.00'], [1.5e16, 3, '1.50e+16'],
])('writes %s to %s figures as %s, never as an exponent of a readable number', (value, digits, text) =>
  expect(formatSignificant(value, digits)).toBe(text));

it('groups the numbers inside equations without the gap a bare comma leaves', () => {
  expect(groupMathDigits('Year 2026: $ x = \\frac{12345}{2.5e+4} $')).toBe('Year 2026: $ x = \\frac{12{,}345}{25{,}000} $');
  expect(groupMathDigits('$$ 1,000,000 \\times 0.12345 $$')).toBe('$$ 1,000,000 \\times 0.12345 $$');
});

it('reads grouped input back as the number that was typed', () => {
  expect(withoutDigitGroups('12,000.5')).toBe('12000.5');
  expect(withoutDigitGroups('1, 2')).toBe('1, 2');
});
