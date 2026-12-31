import { describe, expect, it } from 'vitest';
import { computeOneRow } from './computeOneRow8';
import { computeRiskRow8 } from './riskBridge8';
import release from './finalRelease8Vectors.json';
import { expectedInRelease802 } from './release802Expectations.fixtures';

/**
 * Final V8.00 saved-result oracle — independent of the app implementation.
 *
 * Each expected number is a literal saved cell in the supplied release workbook,
 * read without executing VBA. The extractor checks MAIN against RISK_DATA and
 * preserves full numeric precision. See extract-final-release8-fixtures.py and
 * the fixture's SHA-256 / sourceMap for exact provenance and reproducibility.
 *
 * This is deliberately separate from beta7Vectors.json: a broad Beta.7 capture
 * remains historical evidence, not a substitute for final-release evidence.
 * The final workbook contains five distinct Type 1 / E1 cases plus a duplicate;
 * these tests do not claim to be a native-Excel capture of every type/model.
 *
 * V8.02 changed the answer for all of these rows: their GB + Interval interval is
 * shorter than Interval-only, so V8.02 falls back to Interval-only. The saved
 * numbers are carried forward by release802Expectations. The rounding facts below
 * describe V8.00; resolutionMitigation8.test.js still checks that step directly.
 *
 * The 160-point case includes the subtle acceptance-grid regression:
 *   UUT limits     159.6–160.4; resolution 0.1
 *   final GB       159.7–160.3; multiplier 0.75
 *   observed REOP  0.85 at the final limits
 *   Cal Int        4.421331946491825 (not the Beta.4 value 11.734263719927311)
 * Matching every saved output together detects a partial fix that rounds only
 * displayed limits while retaining a continuous multiplier, risk, or interval.
 */
function expectWorkbookNumber(actual, expected, location, relative = 1e-10) {
  expect(typeof actual, `${location}: output must be numeric, not a cleared cell`).toBe('number');
  expect(Number.isFinite(actual), `${location}: output must be finite`).toBe(true);
  // Allow floating-point operation order, never display rounding (e.g. 2.00%).
  // Intervals also carry the V8.00 file's shorter search, under 1e-9 relative.
  const tolerance = 1e-10 + Math.abs(expected) * relative;
  expect(Math.abs(actual - expected), `${location}: saved Excel=${expected}, app=${actual}`)
    .toBeLessThanOrEqual(tolerance);
}

// MAIN has no status columns, but every saved row has a complete core result.
const withStatus = (vector) => ({ ...vector, expected: { ...vector.expected, statusCore: 'OK' } });

describe('V8.00 saved workbook results under V8.02 rules', () => {
  it.each(release.cases)('$id: matches every populated numeric risk output', (vector) => {
    const actual = computeOneRow(vector.input);
    for (const [key, expected] of Object.entries(expectedInRelease802(withStatus(vector)))) {
      if (key === 'statusCore' || key === 'statusMit') { expect(actual[key], key).toBe(expected); continue; }
      const cell = `${release.sourceMap.outputMainColumns[key]}${vector.source.mainRow}`;
      expectWorkbookNumber(actual[key], expected, `MAIN!${cell} (${key})`, key.endsWith('Interval') ? 1e-9 : undefined);
    }
    // MAIN has no status columns. Only the verified last scratch case carries
    // captured status expectations; do not invent an Excel capture for others.
    for (const [key, expected] of Object.entries(vector.expectedSavedStatuses ?? {})) {
      if (key === 'statusMit') continue; // V8.02 reports the fallback instead.
      const cell = `${release.sourceMap.savedStatusScratchColumns[key]}${vector.source.scratchRow}`;
      expect(actual[key], `RISK_CALC_SCRATCH!${cell} (${key})`).toBe(expected);
    }
  });

  it.each(release.cases)('$id: exposes the same saved values under the workbook field names', (vector) => {
    const { fields } = computeRiskRow8(vector.input);
    for (const [key, expected] of Object.entries(expectedInRelease802(withStatus(vector)))) {
      if (key.startsWith('status')) continue;
      // Type/asymmetry belong to the tolerance columns, not the risk-result map.
      if (key === 'tolType' || key === 'asymmetry') continue;
      // Names were read from MAIN row 4, independently of the app's field map.
      const field = release.sourceMap.outputMainFieldNames[key];
      expectWorkbookNumber(fields[field], expected, `${vector.id}/${field}`, key.endsWith('Interval') ? 1e-9 : undefined);
    }
  });
});
