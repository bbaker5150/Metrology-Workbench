/**
 * Input rows for comparing the app's risk engine with a workbook's own VBA.
 *
 * Each row has the scratch-row inputs named as in computeOneRow8.js. The list is
 * the same on every run, so a difference can be reproduced from its name.
 *
 *   grid     every combination of the choices that send the calculation down a
 *            different path, with the plain numbers rotated through them
 *   edges    values on and just beside the limits where a rule switches
 *   invalid  blank, text, zero, negative and oversized values in every input
 *   random   everything mixed freely
 */
const NOMINALS = [10, 160, -50, 0, 1000, 0.005];
const HALF_WIDTHS = [0.4, 2.5, 0.0001, 25];
const TURS = [1, 1.285, 1.5, 2, 3, 4, 6.5, 10];
const REOPS = [0.55, 0.7, 0.8, 0.85, 0.9, 0.95, 0.98];
const PFA_TARGETS = [0.02, 0.01, 0.005, 0.05, 0.001];
const REOP_TARGETS = [0.85, 0.9, 0.95, 0.8, 0.6];
const INTERVALS = [12, 18, 6, 0.5];
const BETAS = [0.8, 1, 2, 3.5];
const at = (list, index) => list[index % list.length];

/** Physical limits for a tolerance type; `skew` moves the nominal off centre. */
function limits(type, nominal, half, skew = 0) {
  return {
    nominal,
    lowerLimit: type === 4 ? '' : nominal - half * (1 - skew),
    upperLimit: type === 3 ? '' : nominal + half * (1 + skew),
  };
}

function* grid() {
  const shapes = [[1, 0], [2, 0.3], [2, -0.65], [3, 0], [4, 0]];
  const biases = [[0, 0], [0.25, 0], [0, -0.2], [-0.4, 0.15]];
  const guardbands = ['', 1, 0.85];
  const turNeeded = ['', 4, 1.6];
  const models = ['E1', 'E2', 'D', 'W1', 'W2'];
  const resolutions = [0, 5, 40]; // steps in a half-width; 0 means none
  let n = 0;
  for (const [type, skew] of shapes) for (const [mu, xcal] of biases) for (const initialGB of guardbands)
    for (const needed of turNeeded) for (const decayModel of models) for (const steps of resolutions) {
      // Different strides, so the plain numbers do not stay in step with the choices.
      const half = at(HALF_WIDTHS, Math.floor(n / 3));
      yield [`grid-${n}`, {
        ...limits(type, at(NOMINALS, n * 5 + Math.floor(n / 6)), half, skew), mu, xcal, initialGB,
        tur: at(TURS, n * 3 + Math.floor(n / 8)), reop: at(REOPS, n * 2 + Math.floor(n / 7)), turNeeded: needed,
        originalInterval: at(INTERVALS, n), pfaTarget: at(PFA_TARGETS, n * 2 + Math.floor(n / 5)),
        reopTarget: at(REOP_TARGETS, n + Math.floor(n / 5)), decayModel, weibullBeta: at(BETAS, n + Math.floor(n / 4)),
        resolution: steps ? half / steps : '',
      }];
      n += 1;
    }
}

const PLAIN = { mu: 0, xcal: 0, initialGB: 1, tur: 4, reop: 0.85, turNeeded: '', originalInterval: 12,
  pfaTarget: 0.02, reopTarget: 0.85, decayModel: 'E1', weibullBeta: 2, resolution: '' };

function* edges() {
  let n = 0;
  const nudges = [-1e-6, -1e-10, 0, 1e-10, 1e-6];
  for (const type of [1, 2, 3, 4]) {
    const base = { ...PLAIN, ...limits(type, 10, 1, type === 2 ? 0.25 : 0) };
    const make = (change) => [`edge-${n++}`, { ...base, ...change }];
    for (const nudge of nudges) {
      for (const target of [0.5, 0.85, 0.9999, 0.0001]) yield make({ reopTarget: target + nudge });
      for (const target of [0, 0.00005, 0.02, 0.5]) yield make({ pfaTarget: target + nudge });
      for (const reop of [0.5, 0.95, 0.9750021]) yield make({ reop: reop + nudge });
      // The most reliability that TUR 1 allows, seen from above and below.
      for (const reop of [0.95, 0.9750021]) yield make({ reop: reop + nudge, tur: 1 });
      for (const mu of [0.999, 1, -1, -0.75, 1.25]) yield make({ mu: mu + nudge });
      for (const initialGB of [0, 1]) yield make({ initialGB: initialGB + nudge });
    }
    for (const tur of [0.05, 0.3, 0.7, 25, 100, 1000]) yield make({ tur });
    for (const turNeeded of [0.05, 0.3, 0.7, 25, 100, 1000]) yield make({ turNeeded });
    for (const reop of [0.001, 0.2, 0.4, 0.99, 0.999999]) for (const tur of [2, 20]) yield make({ reop, tur });
    for (const mu of [-0.9, -0.5, 0.5, 0.9]) for (const xcal of [-0.9, -0.3, 0.3, 0.9]) yield make({ mu, xcal });
    for (const resolution of [1, 0.6, 0.5, 0.1, 0.3, 2, 1e-9]) for (const reopTarget of [0.85, 0.6]) yield make({ resolution, reopTarget, tur: 1.5 });
    for (const initialGB of [1.2, 2, 0.01, 0.3]) for (const tur of [1.5, 4]) yield make({ initialGB, tur });
    for (const decayModel of ['e1', ' W2 ', 'd']) yield make({ decayModel });
    for (const weibullBeta of [0.01, 50]) for (const decayModel of ['W1', 'W2']) yield make({ weibullBeta, decayModel });
  }
  // Unknown measured value: only a limit, the uncertainty and the PFA target.
  for (const side of ['lowerLimit', 'upperLimit']) for (const uCal of [0.1, 2, 1e-6]) for (const pfaTarget of [0.0001, 0.02, 0.499999, 0.5])
    for (const resolution of ['', 0.01, 1]) for (const tur of ['', 4])
      yield [`unknown-${n++}`, { [side]: 10, uCal, pfaTarget, resolution, tur }];
}

function* invalid() {
  let n = 0;
  const wrong = ['', 'abc', ' ', 0, -1, 1e9, -1e9, 1e-9, '0.9'];
  for (const type of [1, 2, 3, 4]) {
    const base = { ...PLAIN, uCal: 0.25, ...limits(type, 10, 1, type === 2 ? 0.25 : 0) };
    for (const key of Object.keys(base)) for (const value of wrong) yield [`invalid-${key}-${n++}`, { ...base, [key]: value }];
  }
  for (const value of wrong) for (const key of ['lowerLimit', 'uCal', 'pfaTarget', 'resolution', 'tur'])
    yield [`invalid-unknown-${key}-${n++}`, { lowerLimit: 10, uCal: 0.1, pfaTarget: 0.02, [key]: value }];
  yield ['invalid-empty-row', {}];
}

/** Small seeded generator, so "random" means the same rows every time. */
export function generator(seed) {
  let state = seed | 0;
  return () => {
    state = (state + 0x6D2B79F5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function* random(count, seed = 802) {
  const next = generator(seed);
  const between = (low, high) => low + (high - low) * next();
  const pick = (list) => list[Math.floor(next() * list.length)];
  for (let n = 0; n < count; n += 1) {
    const type = pick([1, 1, 2, 2, 3, 4]);
    const half = pick(HALF_WIDTHS) * between(0.5, 2);
    yield [`random-${n}`, {
      ...limits(type, pick([...NOMINALS, between(-100, 100)]), half, type === 2 ? between(-0.9, 0.9) : 0),
      initialGB: pick(['', 1, 1, between(0.5, 1)]), mu: pick([0, between(-0.7, 0.7)]), xcal: pick([0, between(-0.4, 0.4)]),
      tur: pick([1, 4, between(0.7, 4), between(1, 15)]), reop: pick([0.85, 0.95, between(0.52, 0.995)]),
      turNeeded: pick(['', '', 4, between(0.8, 12)]), originalInterval: between(1, 60),
      pfaTarget: pick([0.02, 0.01, between(0.0005, 0.08)]), reopTarget: pick([0.85, 0.95, between(0.52, 0.99)]),
      decayModel: pick(['E1', 'E2', 'D', 'W1', 'W2', '']), weibullBeta: between(0.5, 4),
      resolution: pick(['', half / 3, half / 10, half / 50, half / 1000]),
    }];
  }
}

export function buildCases(randomCount) {
  return [...grid(), ...edges(), ...invalid(), ...random(randomCount)].map(([name, input]) => ({ name, input }));
}
