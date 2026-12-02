import { expect, it } from 'vitest';
import katex from 'katex';
import { getUnitDisplayLabel, parseCompoundUnit, unitSystem } from './uncertaintyMath';
import { replaceUnitEquationUnit, validateTypedUnitEquation } from './unitEquation';

const dimensions = (overrides = {}) => ({ M: 0, L: 0, T: 0, I: 0, Th: 0, N: 0, J: 0, ...overrides });
// The persisted resolver can produce -0 after negative powers; it represents
// the same dimension exponent as +0.
const unsignedZeroDimensions = source => Object.fromEntries(Object.entries(source).map(([key, value]) => [key, value + 0]));

it.each([
  ['m/m/s', 1, { T: -1 }],
  ['ft/ft/s^2', 1, { T: -2 }],
  ['m/s*m', 1, { L: 2, T: -1 }],
  ['m/s^-2', 1, { L: 1, T: 2 }],
  ['m/(m/s)', 1, { T: 1 }],
  ['(m/s)^-2', 1, { L: -2, T: 2 }],
  ['m^(-2)', 1, { L: -2 }],
  ['ft/s²', 0.3048, { L: 1, T: -2 }],
  ['s⁻²', 1, { T: -2 }],
  ['µV/V', 1e-6, {}],
  ['μA/A', 1e-6, {}],
  ['mΩ/Ohm', 1e-3, {}],
  ['Ω*A/V', 1, {}],
  ['m(ft/s^2)', 0.0003048, { L: 1, T: -2 }],
  ['m(ft/s)', 0.0003048, { L: 1, T: -1 }],
  ['m(ft/s^2)*(lb/lbf)', 0.00003108093610477899, {}],
  ['1/(ft/s^2*(lb/lbf))', 1 / 0.03108093610477899, {}],
  ['(V/A)^-2', 1, { M: -2, L: -4, T: 6, I: 4 }],
  ['µ(ft/s^2)', 0.3048e-6, { L: 1, T: -2 }],
  ['(m(ft/s^2))^-2', 1 / (0.0003048 ** 2), { L: -2, T: 4 }],
  ['lb-ft/degC', 1.35582, { M: 1, L: 2, T: -2, Th: -1 }],
  ['N-m', 1, { M: 1, L: 2, T: -2 }],
  ['kg·m/s^2', 1, { M: 1, L: 1, T: -2 }],
  ['1/(s^2)', 1, { T: -2 }],
  ['km/h', 1000 / 3600, { L: 1, T: -1 }],
  ['L/min', 0.001 / 60, { L: 3, T: -1 }],
  ['m*(L/min)', 0.001 / 60, { L: 4, T: -1 }],
  ['g/kg', 0.001, {}],
  ['V/°C', 1, { M: 1, L: 2, T: -3, I: -1, Th: -1 }],
  ['°F', 0.55555555, { Th: 1 }],
  ['ppm/°C²', 1e-6, { Th: -2 }],
  ['g₀', 9.80665, { L: 1, T: -2 }],
  ['inH₂O', 249.089, { M: 1, L: -1, T: -2 }],
  ['% RH', 1, {}],
  ['°C dp', 1, { Th: 1 }],
  ['°/s', 0.0174532925, { T: -1 }],
  ['′', 0.000290888, {}],
  ['″', 4.84814e-6, {}],
  ['RPM', 0.10471975512, { T: -1 }],
  ['SCCM', 1.66667e-8, { L: 3, T: -1 }],
  ['m(lbf·ft)', 0.00135582, { M: 1, L: 2, T: -2 }],
])('saves conventional typed arithmetic for %s with its correct SI scale and dimensions', (input, scale, exponents) => {
  const result = validateTypedUnitEquation(input);
  expect(result.error).toBeNull();
  expect(result.status).toBe('ok');
  expect(unsignedZeroDimensions(result.definition.dimensions)).toEqual(dimensions(exponents));
  expect(result.definition.to_si / scale).toBeCloseTo(1, 12);
  const persisted = parseCompoundUnit(result.expression);
  expect(unsignedZeroDimensions(persisted.dimensions)).toEqual(dimensions(exponents));
  expect(persisted.to_si / scale).toBeCloseTo(1, 12);
  expect(() => katex.renderToString(result.tex, { throwOnError: true })).not.toThrow();
});

it('keeps the requested text when existing resolution agrees and preserves legacy saved meaning otherwise', () => {
  const input = 'ft/s^2*(lb/lbf)';
  const result = validateTypedUnitEquation(` ${input} `);
  expect(result.status).toBe('ok');
  expect(result.expression).toBe(input);
  expect(result.definition.dimensions).toEqual(dimensions());
  expect(result.definition.to_si).toBeCloseTo(0.03108093610477899, 14);

  const ungrouped = validateTypedUnitEquation('m/m/s');
  expect(ungrouped.expression).not.toBe('m/m/s');
  expect(parseCompoundUnit('m/m/s').dimensions).toEqual(dimensions({ T: 1 }));
  expect(parseCompoundUnit(ungrouped.expression).dimensions).toEqual(dimensions({ T: -1 }));
  expect(ungrouped.tex).toBe('\\frac{\\frac{\\mathrm{m}}{\\mathrm{m}}}{\\mathrm{s}}');
});

it.each(['m/', 'm^', 'm^1.5', 'm^(1+1)', 'm^13', 'm^2^2', '(m/s', 'm/unknown', 'm m', 'm(s)', 'm+s', 'sqrt(m)', '2*m', 'dBm/W', 'm'.repeat(201)])
('rejects incomplete or unsupported typed %s without a misleading preview', input => {
  const result = validateTypedUnitEquation(input);
  expect(result.status).toBe('invalid');
  expect(result.definition).toBeNull();
  expect(result.tex).toBe('');
  expect(result.error).toEqual(expect.any(String));
});

it('treats empty draft input separately from an invalid equation', () => {
  expect(validateTypedUnitEquation('  ')).toEqual({ status: 'empty', expression: '', definition: null, tex: '', interactiveTex: '', units: [], error: null });
});

it('accepts the registered linear units and their displayed spellings without losing their persisted SI meaning', () => {
  const entries = Object.entries(unitSystem.units).filter(([key, unit]) => key !== 'dBm' && unit.prefixBase !== 'dBm');
  for (const [key] of entries) {
    for (const spelling of new Set([key, getUnitDisplayLabel(key)])) {
      const result = validateTypedUnitEquation(spelling);
      expect(result.status, `${key}: ${spelling} — ${result.error}`).toBe('ok');
      const persisted = parseCompoundUnit(result.expression);
      expect(unsignedZeroDimensions(persisted.dimensions), spelling).toEqual(unsignedZeroDimensions(result.definition.dimensions));
      expect(persisted.to_si, spelling).toBe(result.definition.to_si);
    }
  }
});

it('renders the requested equation as three independently selectable units', () => {
  const source = 'ft/s^2*(lb/lbf)';
  const result = validateTypedUnitEquation(source);
  expect(result.units).toEqual([
    { id: 0, value: 'ft/s^2', label: 'ft/s²', start: 0, end: 6 },
    { id: 1, value: 'lb', label: 'lb', start: 8, end: 10 },
    { id: 2, value: 'lbf', label: 'lbf', start: 11, end: 14 },
  ]);
  const html = katex.renderToString(result.interactiveTex, {
    throwOnError: true, strict: 'ignore', trust: context => context.command === '\\htmlData',
  });
  const container = document.createElement('div');
  container.innerHTML = html;
  // KaTeX positions fraction children with CSS, so DOM order need not match
  // visual numerator/denominator order. Occurrence IDs still map unambiguously.
  expect([...container.querySelectorAll('[data-unit-index]')].map(element => element.dataset.unitIndex).sort()).toEqual(['0', '1', '2']);
  expect(container.querySelector('[data-unit-index="1"]').textContent).toBe('lb');
  expect(container.querySelector('[data-unit-index="2"]').textContent).toBe('lbf');
  expect(result.tex).not.toContain('htmlData');
});

it.each([
  ['m/m/s', ['m', 'm', 's']],
  ['m/(m/s)', ['m', 'm/s']],
  ['L/min', ['L', 'min']],
  ['g/kg', ['g', 'kg']],
  ['(ft/s²)^-2', ['ft/s^2']],
  ['m(ft/s²)*(lb/lbf)', ['m(ft/s^2)', 'lb', 'lbf']],
])('groups only registered compounds with matching typed semantics in %s', (source, expected) => {
  expect(validateTypedUnitEquation(source).units.map(unit => unit.value)).toEqual(expected);
});

it('maps expanded Unicode aliases and superscripts back to exact original source spans', () => {
  const source = '  (µΩ / Ω) * (ft / s²) * (lb / lbf)  ';
  const result = validateTypedUnitEquation(source);
  expect(result.status).toBe('ok');
  expect(result.units.map(unit => source.slice(unit.start, unit.end))).toEqual(['µΩ', 'Ω', 'ft / s²', 'lb', 'lbf']);
  expect(replaceUnitEquationUnit(source, 1, 'kOhm')).toBe('  (µΩ / kOhm) * (ft / s²) * (lb / lbf)  ');
  expect(replaceUnitEquationUnit(source, 2, 'm/s^2')).toBe('  (µΩ / Ω) * ((m/s^2)) * (lb / lbf)  ');
});

it('replaces only the selected repeated occurrence and preserves surrounding draft text', () => {
  const source = '  ft/s² * (lb / lb)  ';
  const result = replaceUnitEquationUnit(source, '2', 'kg');
  expect(result).toBe('  ft/s² * (lb / kg)  ');
  expect(validateTypedUnitEquation(result).definition.to_si).toBeCloseTo(0.3048 * 0.453592, 12);
});

it.each([
  ['m/m/s', 1, 'ft/s^2', 'm/(ft/s^2)/s', { L: 0, T: 1 }, 1 / 0.3048],
  ['(ft/s²)^-2', 0, 'm/s', '((m/s))^-2', { L: -2, T: 2 }, 1],
  ['m/s^2', 0, 'm(ft/s^2)', 'm(ft/s^2)', { L: 1, T: -2 }, 0.0003048],
  ['ft/s^2*(lb/lbf)', 1, 'kg/m^3', 'ft/s^2*((kg/m^3)/lbf)', { L: -3 }, 0.3048 / 4.44822],
  ['m/s', 0, '((m)/(m))/s', '(((m)/(m))/s)', { T: -1 }, 1],
])('groups replacement expressions safely in %s', (source, id, replacement, expected, exponents, scale) => {
  const updated = replaceUnitEquationUnit(source, id, replacement);
  expect(updated).toBe(expected);
  const validated = validateTypedUnitEquation(updated);
  expect(validated.status).toBe('ok');
  expect(unsignedZeroDimensions(validated.definition.dimensions)).toEqual(dimensions(exponents));
  expect(validated.definition.to_si / scale).toBeCloseTo(1, 12);
});

it.each([
  ['m/s', 99, 'ft'], ['m/s', -1, 'ft'], ['m/s', 0.5, 'ft'],
  ['m/s', null, 'ft'], ['m/s', '', 'ft'],
  ['m/', 0, 'ft'], ['m/s', 0, 'm/'], ['m/s', 0, 'unknown'],
  ['m/s', 0, 'dBm'], ['m/s', 0, '\\htmlData{unit-index=9}{m}'],
])('rejects invalid replacement of %s occurrence %s with %s', (source, id, replacement) => {
  expect(replaceUnitEquationUnit(source, id, replacement)).toBeNull();
});
