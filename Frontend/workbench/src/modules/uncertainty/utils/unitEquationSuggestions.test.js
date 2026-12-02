import { describe, expect, it } from 'vitest';
import { getUnitEquationToken, replaceUnitEquationToken, suggestUnitEquationOptions } from './unitEquationSuggestions';

const options = [
  { value: 'mV', label: 'mV', keywords: ['voltage'] },
  { value: 'MV', label: 'MV' },
  { value: 'V', label: 'V' },
  { value: 'lb', label: 'lb' },
  { value: 'lbf', label: 'lbf' },
  { value: 'lb-ft', label: 'lbf·ft' },
  { value: 'L', label: 'L' },
  { value: 'mL', label: 'mL' },
  { value: 'uV', label: 'µV' },
  { value: 'Ohm', label: 'Ω' },
  { value: 'mOhm', label: 'mΩ' },
  { value: 'm^2', label: 'm²' },
  { value: 'ft/s^2', label: 'ft/s²' },
  { value: 'm(ft/s^2)', label: 'm(ft/s²)' },
  { value: 'degC dp', label: '°C dp' },
  { value: '%RH', label: '% RH' },
];
const values = matches => matches.map(option => option.value);

describe('unit equation prefix suggestions', () => {
  it('matches lb and lbf by prefix without matching arbitrary names or descriptions', () => {
    expect(values(suggestUnitEquationOptions(options, 'lb'))).toEqual(['lb', 'lbf', 'lb-ft']);
    expect(values(suggestUnitEquationOptions(options, 'l'))).toEqual(['L', 'lb', 'lbf', 'lb-ft']);
    expect(suggestUnitEquationOptions(options, 'voltage')).toEqual([]);
    expect(suggestUnitEquationOptions(options, 'bf')).toEqual([]);
  });
  it.each([
    ['MV', ['MV', 'mV']], ['mV', ['mV', 'MV']],
    ['µV', ['uV']], ['μV', ['uV']], ['uV', ['uV']],
    ['Ω', ['Ohm']], ['Ohm', ['Ohm']], ['mΩ', ['mOhm']],
    ['m²', ['m^2']], ['ft/s²', ['ft/s^2']],
    ['°C d', ['degC dp']], ['% R', ['%RH']],
  ])('prioritizes case and normalizes aliases for %s', (query, expected) => {
    expect(values(suggestUnitEquationOptions(options, query))).toEqual(expected);
  });
  it('returns original option objects and accepts plain string options', () => {
    expect(suggestUnitEquationOptions(options, 'lb')[0]).toBe(options[3]);
    expect(suggestUnitEquationOptions(['lb', 'lbf', 'm'], 'lb')).toEqual(['lb', 'lbf']);
    expect(suggestUnitEquationOptions(options, ' ')).toEqual([]);
  });
  it('deduplicates registered and session choices by value while preserving the first option', () => {
    const registered = { value: 'ft/s^2', label: 'ft/s²' };
    const customDuplicate = { value: 'ft/s^2', label: 'ft/s^2' };
    expect(suggestUnitEquationOptions([registered, customDuplicate, 'ft/s^2'], 'ft')).toEqual([registered]);
    expect(suggestUnitEquationOptions([registered, customDuplicate], 'ft')[0]).toBe(registered);
  });
});

describe('caret-aware unit tokens', () => {
  it.each([
    ['lb', 2, { start: 0, end: 2, query: 'lb' }],
    ['ft/s^2*(lb/lbf)', 10, { start: 8, end: 10, query: 'lb' }],
    ['ft/s^2*(lb/lbf)', 12, { start: 11, end: 14, query: 'l' }],
    ['(lb/', 3, { start: 1, end: 3, query: 'lb' }],
    ['m * lbf / s', 5, { start: 4, end: 7, query: 'l' }],
    ['  lb-ft/s', 5, { start: 2, end: 7, query: 'lb-' }],
    ['µΩ/lbf', 2, { start: 0, end: 2, query: 'µΩ' }],
    ['m(ft/s²)*lb', 4, { start: 0, end: 8, query: 'm(ft' }],
    ['m(ft/s', 6, { start: 0, end: 6, query: 'm(ft/s' }],
    ['°C dp / s', 4, { start: 0, end: 5, query: '°C d' }],
    ['°C d', 4, { start: 0, end: 4, query: '°C d' }],
    ['% RH * m', 3, { start: 0, end: 4, query: '% R' }],
    ['lb*ft/s', 7, { start: 6, end: 7, query: 's' }],
    ['m/m/s', 5, { start: 4, end: 5, query: 's' }],
  ])('finds only the active token in %s at %s', (source, caret, expected) => {
    expect(getUnitEquationToken(source, caret, caret, options)).toEqual(expected);
  });
  it.each(['', 'm/', 'm*', 's^', 's^2', 's^-2', 's^(-', 's^(2', 's²', 's⁻²', '12', '(m/s)^2'])
  ('does not open unit suggestions on operators, numbers, or exponent input: %s', source => {
    expect(getUnitEquationToken(source, source.length, source.length, options)).toBeNull();
  });
  it.each(['m^l', 'm^-lb', 'm^+lb', 'm^(l', 'm^(l * m', 'm²l'])
  ('keeps unit suggestions closed while editing malformed exponent text: %s', source => {
    expect(getUnitEquationToken(source, source.length, source.length, options)).toBeNull();
  });
  it('suppresses completion inside a closed exponent group and resumes after an operator', () => {
    expect(getUnitEquationToken('m^(l)', 4, 4, options)).toBeNull();
    expect(getUnitEquationToken('m^l*lb', 6, 6, options)).toEqual({ start: 4, end: 6, query: 'lb' });
    expect(getUnitEquationToken('m^(-2)*lb', 9, 9, options)).toEqual({ start: 7, end: 9, query: 'lb' });
    expect(getUnitEquationToken('m²/lb', 5, 5, options)).toEqual({ start: 3, end: 5, query: 'lb' });
  });
  it('uses a selected token and rejects selections across ordinary operators', () => {
    expect(getUnitEquationToken('m * lb / s', 4, 6, options)).toEqual({ start: 4, end: 6, query: 'lb' });
    expect(getUnitEquationToken('m * lb / s', 0, 6, options)).toBeNull();
    expect(getUnitEquationToken('lb', -1, 2, options)).toBeNull();
  });
});

describe('unit token replacement', () => {
  it.each(['·', '×', '⋅'])('preserves the accepted %s multiplication operator during completion', operator => {
    const source = `lb${operator}m`;
    const token = getUnitEquationToken(source, source.length, source.length, options);
    expect(token).toEqual({ start: 3, end: 4, query: 'm' });
    expect(replaceUnitEquationToken(source, token, 'mV')).toEqual({ expression: `lb${operator}mV`, caret: 5 });
  });
  it.each([
    ['lb', 2, 'lbf', 'lbf', 3],
    ['ft/s^2*(lb/lbf)', 9, 'kg', 'ft/s^2*(kg/lbf)', 10],
    ['m * lbf / s', 5, 'lb', 'm * lb / s', 6],
    ['(lb/', 3, 'lbf', '(lbf/', 4],
    ['ft/lb/s', 5, 'm/s^2', 'ft/(m/s^2)/s', 10],
    ['m(ft/s²)*lb', 4, 'm/s', '(m/s)*lb', 5],
    ['°C dp / s', 4, 'degF dp', 'degF dp / s', 7],
    ['µΩ/lbf', 2, 'mOhm', 'mOhm/lbf', 4],
  ])('replaces one token in %s without changing its suffix', (source, caret, value, expected, nextCaret) => {
    const token = getUnitEquationToken(source, caret, caret, options);
    expect(replaceUnitEquationToken(source, token, value)).toEqual({ expression: expected, caret: nextCaret });
  });
  it('rejects stale token ranges and invalid chosen values', () => {
    const token = getUnitEquationToken('lb/', 2);
    expect(replaceUnitEquationToken('kg/', token, 'm')).toBeNull();
    expect(replaceUnitEquationToken('lb/', token, 'not-a-unit')).toBeNull();
    expect(replaceUnitEquationToken('lb/', token, 'dBm')).toBeNull();
    expect(replaceUnitEquationToken('lb/', { ...token, end: 50 }, 'm')).toBeNull();
  });
});
