/**
 * Compares the calculations that sit in the workbook's forms, outside
 * modRiskBackend: tolerance limits, distribution divisors, TAR and TUR, Taylor
 * and Monte Carlo propagation. The numbers on the workbook side come from the
 * workbook's own procedures. Where a form mixes arithmetic with its text boxes,
 * the few lines in between are repeated here with the VBA next to them.
 */
import { compileVba } from './vbaRuntime.mjs';
import { generator } from './cases.mjs';

const DIVISORS = { // workbook name -> the value the app stores
  'Normal (68.3%, k=1)': '1.000', 'Normal (90%, k=1.645)': '1.645', 'Normal (95%, k=1.96)': '1.960',
  'Normal (95.45%, k=2)': '2.000', 'Normal (99%, k=2.576)': '2.576', 'Normal (99.73%, k=3)': '3.000',
  Rayleigh: '4.179', Rectangular: '1.732', 'Rectangular (Resolution)': '3.464', Triangular: '2.449',
  'Triangular (Resolution)': '4.899', 'U-shaped': '1.414',
};

const EQUATIONS = [ // app expression, the same formula for the workbook side, nominal inputs
  ['a * b', ([a, b]) => a * b, [12, 0.35]],
  ['a / b', ([a, b]) => a / b, [5, 0.02]],
  ['a^2 * b / c', ([a, b, c]) => a ** 2 * b / c, [3, -7, 11]],
  ['sqrt(a^2 + b^2)', ([a, b]) => Math.sqrt(a ** 2 + b ** 2), [30, 40]],
  ['a * exp(-b) + log(c)', ([a, b, c]) => a * Math.exp(-b) + Math.log(c), [2, 0.5, 9]],
  ['a * b * sin(c)', ([a, b, c]) => a * b * Math.sin(c), [100, 2.5, 0.7]],
];

/** An Excel table with one row, enough for UpdateTARTURForMainRow. */
function mainRow(values) {
  const names = Object.keys(values);
  const cells = names.map((name) => ({ value: values[name], clearcontents() { this.value = undefined; } }));
  return {
    row: { range: { cells: (_, index) => cells[index - 1] } },
    table: { listcolumns: (name) => ({ index: names.indexOf(name) + 1 }) },
    read: (name) => cells[names.indexOf(name)].value,
  };
}

/** @returns {{name: string, compared: number, worst: number, failures: string[]}[]} */
export function compareForms(modules, app) {
  const results = [];
  const next = generator(8021);
  const between = (low, high) => low + (high - low) * next();
  const pick = (list) => list[Math.floor(next() * list.length)];
  const group = (name, run) => {
    const result = { name, compared: 0, worst: 0, failures: [] };
    const check = (label, workbook, actual, relative = 1e-12) => {
      const difference = Math.abs(actual - workbook) / Math.max(1e-300, Math.abs(workbook));
      result.compared += 1;
      if (workbook === actual) return;
      if (Number.isFinite(difference)) result.worst = Math.max(result.worst, difference);
      if (!(difference <= relative)) result.failures.push(`${label}: workbook ${workbook}, app ${actual}`);
    };
    run(check);
    results.push(result);
  };

  const tolerance = compileVba(modules.frmUUTTolerance,
    ['IVTerm', 'RangeTerm', 'FloorTerm', 'RoundLimitUpToResolution', 'RoundLimitDownToResolution']).procedures;
  const reference = compileVba(modules.frmTMDETolerance, ['IVTerm', 'RangeTerm', 'FloorTerm']).procedures;

  group('Tolerance terms and rounding to resolution', (check) => {
    for (let n = 0; n < 2000; n += 1) {
      const nominal = between(-500, 500);
      const amount = between(0, 5);
      const full = between(0, 1000);
      for (const form of [tolerance, reference]) {
        for (const unit of ['percent', 'ppm', 'units']) check(`IVTerm ${unit}`, form.ivterm(nominal, amount, unit), app.ivTerm(nominal, amount, unit));
        for (const unit of ['percent', 'ppm']) check(`RangeTerm ${unit}`, form.rangeterm(full, amount, unit), app.rangeTerm(full, amount, unit));
        for (const unit of ['Value (microunits)', 'Value (milliunits)', 'Value (units)']) check(`FloorTerm ${unit}`, form.floorterm(amount, unit), app.floorTerm(amount, unit));
      }
      const resolution = pick([0.1, 0.01, 0.25, 1, 5, 1e-6, 0.003]);
      const value = next() < 0.5 ? nominal : Math.round(nominal / resolution) * resolution;
      check('round up', tolerance.roundlimituptoresolution(value, resolution), app.roundLimitUpToResolution(value, resolution));
      check('round down', tolerance.roundlimitdowntoresolution(value, resolution), app.roundLimitDownToResolution(value, resolution));
    }
  });

  group('Tolerance limits, built as the tolerance form builds them', (check) => {
    for (let n = 0; n < 2000; n += 1) {
      const nominal = pick([1, -1]) * between(0.5, 500);
      const full = Math.abs(nominal) * between(1, 4);
      const symmetric = next() < 0.5;
      const high = [between(0.01, 2), between(0.01, 1), between(0.0001, 0.5)];
      const low = symmetric ? high.map((value) => -value) : [-between(0.01, 2), -between(0.01, 1), -between(0.0001, 0.5)];
      const ppm = next() < 0.5;
      const [unit, word, scale] = ppm ? ['ppm', 'ppm', 1000] : ['%', 'percent', 1];
      const resolution = pick([0, 0.001, 0.01]);
      // VBA: highError = IVTerm(...) + RangeTerm(...) + FloorTerm(...); ulOut = nominal + highError
      const limit = (part) => nominal + (tolerance.ivterm(nominal, part[0] * scale, word)
        + tolerance.rangeterm(full, part[1] * scale, word) + tolerance.floorterm(part[2], 'Value (units)'));
      const expected = [limit(low), limit(high)];
      if (resolution) {
        expected[0] = tolerance.roundlimituptoresolution(expected[0], resolution);
        expected[1] = tolerance.roundlimitdowntoresolution(expected[1], resolution);
      }
      const term = (at, termUnit, by) => ({ low: low[at] * by, high: high[at] * by, unit: termUnit, symmetric, distribution: '1.732' });
      const actual = app.getAbsoluteLimits({ reading: term(0, unit, scale), range: { ...term(1, unit, scale), value: full },
        floor: term(2, 'V', 1), ...(resolution ? { resolution, resolutionUnit: 'V' } : {}) }, { value: nominal, unit: 'V' });
      check('lower limit', expected[0], Number(actual.rawLow), 1e-10);
      check('upper limit', expected[1], Number(actual.rawHigh), 1e-10);
    }
  });

  group('Distribution divisors', (check) => {
    const { distributiondivisor } = compileVba(modules.frmUncertaintyBudget, ['DistributionDivisor']).procedures;
    for (const [name, stored] of Object.entries(DIVISORS)) {
      check(name, distributiondivisor(name), app.distributionDivisorValue(stored));
      if (!app.errorDistributions.some((choice) => choice.value === stored)) check(`${name} is offered in the app`, 1, 0);
    }
  });

  group('TAR and TUR', (check) => {
    const { updatetarturformainrow } = compileVba(modules.modTestPointUI, ['UpdateTARTURForMainRow'], {
      columnexists: () => true,
      clearmaincellifexists: (row, table, name) => row.range.cells(1, table.listcolumns(name).index).clearcontents(),
    }).procedures;
    for (let n = 0; n < 2000; n += 1) {
      const type = pick([1, 2, 3, 4]);
      const nominal = between(-100, 100);
      const low = type === 4 ? undefined : nominal - between(0.1, 5);
      const high = type === 3 ? undefined : nominal + between(0.1, 5);
      const reach = between(0.01, 2);
      const uncertainty = between(0.01, 2);
      const main = mainRow({ TolType: type, UUT_LL: low ?? 'none', UUT_UL: high ?? 'none', TMDE_LL: nominal - reach, TMDE_UL: nominal + reach,
        ExpandedUncertainty: uncertainty, MeasurementPoint: nominal, TAR: undefined, TUR: undefined });
      updatetarturformainrow(main.row, main.table);
      check(`TAR type ${type}`, main.read('TAR'), app.calcTAR(nominal, nominal, low ?? '', high ?? '', nominal - reach, nominal + reach), 1e-9);
      check(`TUR type ${type}`, main.read('TUR'), app.calcTUR(nominal, nominal, low ?? '', high ?? '', uncertainty), 1e-9);
    }
  });

  group('Uncertainty budget: combined and expanded uncertainty', (check) => {
    const { distributiondivisor } = compileVba(modules.frmUncertaintyBudget, ['DistributionDivisor']).procedures;
    for (let n = 0; n < 500; n += 1) {
      // VBA: stdUnc = errLimit / DistributionDivisor(dist);  sumSq = sumSq + stdUnc ^ 2
      //      denom = denom + (stdUnc ^ 4) / df;  veff = (uc ^ 4) / denom
      let sumSq = 0;
      let denom = 0;
      const components = Array.from({ length: 1 + Math.floor(next() * 5) }, (_, i) => {
        const [name] = pick(Object.entries(DIVISORS));
        const stdUnc = between(0.001, 2) / distributiondivisor(name);
        const df = pick([Infinity, Infinity, between(1, 60)]);
        sumSq += stdUnc ** 2;
        if (df !== Infinity) denom += stdUnc ** 4 / df;
        return { id: `c${i}`, type: 'B', name, value_native: stdUnc, unit_native: 'V', dof: df };
      });
      const uc = Math.sqrt(sumSq);
      const confidence = pick([90, 95, 99]);
      const result = app.computeUncertaintyForPoint({ id: 'p', measurementType: 'direct', components, tmdeTolerances: [],
        testPointInfo: { parameter: { value: between(1, 100), unit: 'V' } } }, { tmdes: [], uncReq: { uncertaintyConfidence: confidence } });
      check('combined uncertainty', uc, result.combined_uncertainty_absolute_base);
      // Excel's own TInv is not part of the VBA, so the app's coverage factor is used on both sides.
      const veff = denom > 0 ? uc ** 4 / denom : Infinity;
      check('expanded uncertainty', uc * app.getKValueFromTDistribution(veff, 1 - (1 - confidence / 100) / 2), result.expanded_uncertainty_absolute_base);
    }
  });

  group('Correlation between inputs, from their error sources', (check) => {
    for (let n = 0; n < 500; n += 1) {
      const sources = (side) => Array.from({ length: 1 + Math.floor(next() * 3) }, (_, i) => ({ id: `${side}${i}`, uncertainty: between(0.01, 1) }));
      const [left, right] = [sources('a'), sources('b')].map((list) => ({ sources: list, standardUncertainty: Math.hypot(...list.map((item) => item.uncertainty)) }));
      const matrix = {};
      // VBA: cov = cov + rho * ui * uj;  m_CalculatedRij = cov / (m_TotalUi * m_TotalUj)
      let cov = 0;
      for (const a of left.sources) for (const b of right.sources) {
        const rho = between(-0.3, 0.3);
        matrix[app.correlationKey(a.id, b.id)] = rho;
        cov += rho * a.uncertainty * b.uncertainty;
      }
      check('Rij', cov / (left.standardUncertainty * right.standardUncertainty), app.sourcePairCorrelation(left, right, matrix), 1e-11);
    }
  });

  const equation = compileVba(modules.frmCalEquationUncertainty, ['TaylorDerivativeStepSize', 'CholeskyDecompose', 'RandNormal',
    'MCInfluenceScoreForParam', 'EffectiveDegreesFreedomFromDenom']).procedures;

  group('Taylor propagation: sensitivities and combined uncertainty', (check) => {
    for (const [expression, formula, nominals] of EQUATIONS) {
      for (const spread of [1e-6, 1e-3, 0.05]) {
        const symbols = ['a', 'b', 'c'].slice(0, nominals.length);
        const uncertainties = nominals.map((value, i) => Math.abs(value) * spread * (i + 1));
        // VBA: sens(i) = (yPlus - yMinus) / (2# * h);  totalVar = sum of (sens(i) * stds(i)) ^ 2
        let variance = 0;
        const terms = nominals.map((value, i) => {
          const h = equation.taylorderivativestepsize(value, uncertainties[i]);
          const at = (shift) => formula(nominals.map((item, k) => (k === i ? item + shift : item)));
          const term = ((at(h) - at(-h)) / (2 * h)) * uncertainties[i];
          variance += term ** 2;
          return term;
        });
        const point = { value: 1, unit: '', variableNominals: Object.fromEntries(symbols.map((symbol, i) => [symbol, { value: nominals[i], unit: '' }])) };
        const result = app.calculateDerivedUncertainty(expression, Object.fromEntries(symbols.map((symbol) => [symbol, symbol])), [], point,
          symbols.map((symbol, i) => ({ variableType: symbol, variableSymbol: symbol, nominal: nominals[i], value: uncertainties[i], unit: '' })));
        check(`${expression} uc`, Math.sqrt(variance), result.combinedUncertaintyNative, 1e-8);
        check(`${expression} result`, formula(nominals), result.nominalResult);
        terms.forEach((term, i) => check(`${expression} ${symbols[i]}`, Math.abs(term), result.breakdown[i].contribution_native, 1e-8));
        // VBA: totalVar = totalVar + sens(i) * sens(j) * stds(i) * stds(j) * m_Corr(i, j)
        const correlated = terms.reduce((sum, left, i) => sum + terms.reduce((row, right, j) => row + left * right * (i === j ? 1 : 0.4), 0), 0);
        const correlations = {};
        symbols.forEach((left, i) => symbols.slice(i + 1).forEach((right) => { correlations[app.correlationKey(left, right)] = 0.4; }));
        const combined = app.combineWithCorrelation(symbols.map((id, i) => ({ id, contribution: terms[i] })), correlations);
        check(`${expression} uc with correlated inputs`, Math.sqrt(correlated), typeof combined === 'number' ? combined : combined.combined, 1e-10);
      }
    }
  });

  group('Monte Carlo: correlation, sampling, spread and influence', (check) => {
    for (const [expression, formula, nominals] of EQUATIONS) {
      for (const correlation of [0, 0.6, -0.4]) {
        const size = nominals.length;
        const symbols = ['a', 'b', 'c'].slice(0, size);
        const uncertainties = nominals.map((value) => Math.abs(value) * 0.02);
        const trials = 400;
        const matrix = [undefined, ...symbols.map((_, i) => [undefined, ...symbols.map((__, j) => (i === j ? 1 : correlation))])];
        const lower = equation.choleskydecompose(matrix, size);
        const seed = Math.floor(next() * 1e9);
        // The same uniform numbers go to both sides; only the arithmetic differs.
        equation.setRandom(generator(seed));
        const samples = [undefined];
        const outputs = [undefined];
        for (let t = 1; t <= trials; t += 1) {
          const z = [undefined, ...symbols.map(() => equation.randnormal())];
          // VBA: s = s + CDbl(chol(i, kIdx)) * z(kIdx);  samples(t, i) = means(i) + stds(i) * corrZ(i)
          const row = nominals.map((mean, i) => {
            let s = 0;
            for (let k = 1; k <= i + 1; k += 1) s += lower[i + 1][k] * z[k];
            return mean + uncertainties[i] * s;
          });
          samples.push([undefined, ...row]);
          outputs.push(formula(row));
        }
        // VBA: uc = Sqr(sumSq / (trials - 1))
        const mean = outputs.slice(1).reduce((sum, value) => sum + value, 0) / trials;
        const spread = Math.sqrt(outputs.slice(1).reduce((sum, value) => sum + (value - mean) ** 2, 0) / (trials - 1));
        const scores = symbols.map((_, i) => equation.mcinfluencescoreforparam(samples, outputs, trials, i + 1));
        const total = scores.reduce((sum, value) => sum + value, 0);
        const correlations = {};
        symbols.forEach((left, i) => symbols.slice(i + 1).forEach((right) => { correlations[app.correlationKey(left, right)] = correlation; }));
        const result = app.runRisk8EquationMonteCarlo({ equationString: expression, correlations, trials, rng: generator(seed),
          inputs: symbols.map((symbol, i) => ({ symbol, componentId: symbol, meanBase: nominals[i], standardUncertaintyBase: uncertainties[i] })) });
        check(`${expression} uc`, spread, result.standardUncertaintyBase, 1e-10);
        scores.forEach((score, i) => check(`${expression} influence ${symbols[i]}`, score / total, result.influenceFractions[i], 1e-9));
        symbols.forEach((_, i) => symbols.slice(0, i + 1).forEach((__, j) => check('Cholesky', lower[i + 1][j + 1], result.choleskyMatrix[i][j])));
      }
    }
  });
  return results;
}
