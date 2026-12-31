import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { computeOneRow } from './computeOneRow8';
import committedVectors from './beta7Vectors.json';
import { computeRiskRow8 } from './riskBridge8';
import { expectedInRelease802, SEARCH_TOLERANCE } from './release802Expectations.fixtures';
import { buildKnownMeasurementDiagnostics, buildKnownTwoSidedDiagnostics, toKnownMeasurementSummary, toKnownRiskDistribution } from './knownMeasurementRisk8';

// Expected values come from Excel's own VBA execution. The capture script records
// the workbook hash and reads Value2 (full precision), including empty cells and
// status strings. Test tolerances cover floating-point evaluation order only;
// they never round probabilities to their displayed percentages.
// Audit runs may compare a fresh read-only Excel capture directly, without
// replacing committed evidence or regenerating expected outputs from app code.
const vectors = process.env.RISK_BETA7_CAPTURE
  ? JSON.parse(readFileSync(process.env.RISK_BETA7_CAPTURE, 'utf8').replace(/^\uFEFF/, ''))
  : committedVectors;
// release802Expectations carries them forward to V8.02's two rule changes.
describe('Beta.7 native-Excel captures under V8.02 rules', () => {
  it('matches every core and mitigation output across the captured matrix', () => {
    const failures = [];
    for (const vector of vectors.cases) {
      const actual = computeOneRow(vector.input);
      for (const [key, expected] of Object.entries(expectedInRelease802(vector))) {
        const received = actual[key];
        const tolerance = 1e-10 + Math.abs(expected) * SEARCH_TOLERANCE;
        const equal = typeof expected === 'number'
          ? typeof received === 'number' && Number.isFinite(received) && Math.abs(received - expected) <= tolerance
          : received === expected;
        if (!equal) failures.push(`${vector.id} ${key}: Excel=${JSON.stringify(expected)} App=${JSON.stringify(received)}`);
      }
    }
    expect(failures.slice(0, 35), `${failures.length} mismatched outputs across ${vectors.cases.length} cases`).toEqual([]);
  }, 120000);

  it('keeps bridge outputs and displayed probability diagnostics on the same rounded limits', () => {
    for (const vector of vectors.cases) {
      const { input } = vector;
      const result = computeRiskRow8(input, { enforceMinimumInputs: false });
      expect(result.out, vector.id).toEqual(computeOneRow(input));
      const { out } = result;
      if (out.statusCore !== 'OK' || out.tolType > 4) continue;
      const twoSided = out.tolType <= 2;
      const halfSpan = twoSided ? (input.upperLimit - input.lowerLimit) / 2
        : out.tolType === 3 ? input.nominal - input.lowerLimit : input.upperLimit - input.nominal;
      const enriched = { ...result, input, meta: { frame: { center: input.nominal, halfSpan } } };
      const diagnostics = twoSided ? buildKnownTwoSidedDiagnostics(enriched)
        : buildKnownMeasurementDiagnostics(enriched, out.tolType === 3 ? 'low' : 'high');
      for (const withGuardband of [false, true]) {
        if (withGuardband && !diagnostics.recommended) continue;
        const physical = toKnownRiskDistribution({ ...enriched, diagnostics }, withGuardband);
        expect(physical.uDev ** 2, `${vector.id}/physical variance`).toBeCloseTo(physical.uUUT ** 2 + physical.riskCalSigma ** 2, 7);
        if (withGuardband) {
          if (typeof out.physGbLower === 'number') expect(physical.ALow).toBe(out.physGbLower);
          if (typeof out.physGbUpper === 'number') expect(physical.AUp).toBe(out.physGbUpper);
        }
      }
      for (const [state, pfa, pfr, obs] of [
        ['core', 'pfa', 'pfr', 'obs'], ['recommended', 'mitPfa', 'mitPfr', 'mitObs'],
        ['reopOnly', 'intPfa', 'intPfr', 'intObs'],
      ]) {
        if (typeof out[pfa] !== 'number') continue;
        expect(diagnostics[state]?.pPFA, `${vector.id}/${state}/PFA`).toBeCloseTo(out[pfa], 8);
        expect(diagnostics[state]?.pPFR, `${vector.id}/${state}/PFR`).toBeCloseTo(out[pfr], 8);
        expect(diagnostics[state]?.pObs, `${vector.id}/${state}/observed`).toBeCloseTo(out[obs], 8);
      }
      expect(result.fields.Observed_REOP_With_GB).toBe(out.mitObs);
      expect(result.fields.Observed_REOP_Interval_Only).toBe(out.intObs);
    }
  });

  // The same physical limits and mean, described once as a bias and once as an
  // off-centre nominal. Beta.7 gave both the same guardband. V8.02 does not: it
  // shrinks toward the nominal. Results at the original limits still agree.
  it('gives the same risk without a guardband for a bias or an off-centre nominal', () => {
    for (const vector of vectors.cases.filter(v => v.id.startsWith('equivalent/symmetric/'))) {
      const counterpart = vectors.cases.find(v => v.id === vector.id.replace('/symmetric/', '/asymmetric/'));
      const first = computeOneRow(vector.input), second = computeOneRow(counterpart.input);
      if ((vector.input.initialGB || 1) !== 1) continue;
      for (const key of ['pfa', 'pfr', 'obs', 'trueReop', 'intPfa', 'intPfr', 'intInterval']) {
        if (typeof first[key] === 'number') expect(second[key], `${vector.id}/${key}`).toBeCloseTo(first[key], 7);
        else expect(second[key]).toBe(first[key]);
      }
    }
  });

  it('publishes unavailable risk, not zero or stale risk, for an impossible assumed reliability', () => {
    const input = vectors.cases.find(v => v.id === 'symmetric/assumed-0.99').input;
    const result = computeRiskRow8(input);
    expect(result.out.statusCore).toMatch(/^Assumed REOP \(99\.00%\) exceeds /);
    const summary = toKnownMeasurementSummary(result);
    expect(summary.riskAvailability).toBe('unavailable');
    for (const field of ['pfa', 'pfr', 'observedReop', 'trueReop', 'gbPfa', 'gbCalInt', 'noGbPfa'])
      expect(summary[field], field).toBeUndefined();
    expect(summary.maxReop).toBeTypeOf('number');
  });
});
