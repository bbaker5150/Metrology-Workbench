import { expect, it } from 'vitest';
import release from './finalRelease8Vectors.json';
import { MODE_TWO_SIDED, recommendMitigationDS } from './riskEngine8';
import { applyResolutionToMitigation } from './resolutionMitigation8';

// These GB + Interval solutions are saved Excel V8.00 cells. V8.02 still computes
// them the same way, but then discards them because Interval-only lasts longer.
// The full row therefore no longer shows them, so this step is checked directly.
it.each(release.cases)('$id: rounds the limits inward and solves again, as saved by Excel', ({ input, expected }) => {
  const { tur, reop, turNeeded, pfaTarget: reqPFA, reopTarget: reqREOP } = input;
  const RR = recommendMitigationDS(tur, reop, turNeeded, -1, 1, 0, -1, 1, 0, reqPFA, reqREOP);
  expect(RR.Found).toBe(true);
  const rounded = applyResolutionToMitigation(input, 1, RR, { mode: MODE_TWO_SIDED, TUR_in: tur, TUR_solve: turNeeded,
    reqPFA, reqREOP, mu: 0, XCAL: 0, LTL: -1, UTL: 1 });
  expect(rounded.ok).toBe(true);
  expect(rounded.gbLower).toBeCloseTo(expected.physGbLower, 12);
  expect(rounded.gbUpper).toBeCloseTo(expected.physGbUpper, 12);
  expect(RR.recGB).toBeCloseTo(expected.gbMult, 9);
  expect(RR.recREOP).toBeCloseTo(expected.mitReop, 9);
  expect(RR.pObs).toBeCloseTo(expected.mitObs, 9);
  expect(RR.pPFA).toBeCloseTo(expected.mitPfa, 9);
  expect(RR.pPFR).toBeCloseTo(expected.mitPfr, 9);
});
