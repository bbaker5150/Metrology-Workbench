/**
 * Carries the native-Excel captures from Beta.7 and V8.00 forward to V8.02.
 *
 * Those captures came from desktop Excel and still hold for every output V8.02
 * left alone. V8.02 changed two things that reach these rows. This file applies
 * both to the CAPTURED numbers. It never calls the app, so the expected values
 * stay independent of the code under test.
 *
 *  1. GB + Interval falls back to the Interval-only answer unless its own
 *     interval is longer. Both answers are in the capture, so the V8.02 result
 *     is known exactly: the captured Interval-only values with the original GB.
 *  2. Asymmetric (Type 2) guardbands scale toward the nominal instead of the
 *     middle of the tolerance. Outputs that depend on a guardband below 100%
 *     cannot be worked out from an old capture, so they are dropped here.
 *     release802.test.js checks them against V8.02's own VBA.
 *  3. The searches run longer (80 and 90 halvings, from 32), so searched results
 *     move in about the ninth digit. SEARCH_TOLERANCE allows for that. Three
 *     extreme targets magnify it, and are left to release802.test.js.
 */
/** Relative difference allowed between results of the old and new searches. */
export const SEARCH_TOLERANCE = 1e-7;
const SEARCHED = ['gbInterval', 'intInterval', 'mitPfr', 'intPfr', 'mitPfa', 'intPfa'];
const FALLBACK_STATUS = 'interval-only fallback; original GB retained';
const GB_OUTPUTS = ['gbMult', 'physGbLower', 'physGbUpper', 'mitPfa', 'mitPfr', 'mitReop', 'mitObs', 'gbInterval', 'statusMit'];
const without = (record, keys) => Object.fromEntries(Object.entries(record).filter(([key]) => !keys.includes(key)));
const fallsBack = (gbInterval, intInterval) =>
  intInterval > 0 && (Number(gbInterval) || 0) <= intInterval + 1e-9 * Math.max(1, intInterval);

/** Expected V8.02 scratch-row outputs for one captured row. */
export function expectedInRelease802(vector) {
  const { input } = vector;
  const result = { ...applyRules(vector) };
  if (result.statusCore === 'missing required input') result.statusCore = 'TUR missing or invalid';
  // Interval-only lands REC_TOL (5e-7) below the target. When the target equals
  // the assumed REOP, "current interval retained" is a tie decided by the last bit.
  if (Math.abs(input.reop - input.reopTarget) < 1e-9 && /^solution found/.test(result.statusInt)) delete result.statusInt;
  if (input.reopTarget > 1 - 1e-8 || Math.abs(input.reopTarget - 0.5) < 1e-5) for (const key of SEARCHED) delete result[key];
  return result;
}

function applyRules({ input, expected }) {
  const g = input.initialGB === '' || input.initialGB === undefined ? 1 : Number(input.initialGB);
  const asymmetric = expected.tolType === 2;
  // The starting guardband feeds every risk output, so nothing carries over.
  if (asymmetric && g !== 1) return { tolType: expected.tolType, asymmetry: expected.asymmetry };
  if (expected.statusCore === 'Assumed REOP exceeds MAX REOP') return without(expected, ['statusCore']);
  if (expected.statusCore !== 'OK') return expected;
  if (!fallsBack(expected.gbInterval, expected.intInterval)) {
    return asymmetric && expected.gbMult !== 1 ? without(expected, GB_OUTPUTS) : expected;
  }
  const { nominal, lowerLimit, upperLimit } = input;
  return {
    ...expected, gbMult: g, mitPfa: expected.intPfa, mitPfr: expected.intPfr, mitReop: expected.intReop,
    mitObs: expected.intObs, gbInterval: expected.intInterval, statusMit: FALLBACK_STATUS,
    ...(expected.tolType === 4 ? {} : { physGbLower: nominal - g * (nominal - lowerLimit) }),
    ...(expected.tolType === 3 ? {} : { physGbUpper: nominal + g * (upperLimit - nominal) }),
  };
}

/** The same rule for captures read from MAIN, which use the app's result names. */
export function expectedMetricsInRelease802({ type, low, high, expected }) {
  if (!fallsBack(expected.gbCalInt, expected.noGbCalInt)) {
    return type === 2 && expected.gbMult !== 100
      ? without(expected, ['gbMult', 'gbLow', 'gbHigh', 'gbPfa', 'gbPfr', 'gbCalInt', 'gbMeasRel', 'gbObservedReop']) : expected;
  }
  return {
    ...expected, gbMult: 100, gbPfa: expected.noGbPfa, gbPfr: expected.noGbPfr, gbCalInt: expected.noGbCalInt,
    gbMeasRel: expected.noGbMeasRel, gbObservedReop: expected.noGbObservedReop,
    ...(type === 4 ? {} : { gbLow: low }), ...(type === 3 ? {} : { gbHigh: high }),
  };
}
