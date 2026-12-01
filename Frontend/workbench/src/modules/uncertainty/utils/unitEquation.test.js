import { expect, it } from 'vitest';
import { parseCompoundUnit } from './uncertaintyMath';
import { serializeUnitEquation, tokenizeUnitEquation, unitEquationToTex } from './unitEquation';

it.each(['m(ft/s)', 'm(ft/s^2)*(lb/lbf)', 'u(ft/s^2)', '1/(ft/s^2*(lb/lbf))', '(V/A)^-2'])('preserves the scale and dimensions of pasted %s', expression => {
  const definition = parseCompoundUnit(expression);
  expect(definition).toBeDefined();
  const tokens = tokenizeUnitEquation(expression);
  expect(tokens).not.toBeNull();
  const roundTrip = serializeUnitEquation(tokens);
  expect(parseCompoundUnit(roundTrip)).toMatchObject({ to_si: definition.to_si, dimensions: definition.dimensions });
  expect(unitEquationToTex(tokens)).toBeTruthy();
});
it('keeps registered prefixed compounds in one field', () => {
  expect(tokenizeUnitEquation('m(ft/s^2)')).toEqual([{ kind: 'unit', value: 'm(ft/s^2)' }]);
});
it('rejects unsupported source without dropping tokens', () => {
  expect(tokenizeUnitEquation('m/unknown')).toBeNull();
  expect(tokenizeUnitEquation('m^')).toBeNull();
});
