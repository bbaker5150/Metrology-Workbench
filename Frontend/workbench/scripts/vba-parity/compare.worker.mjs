/** Runs one share of the risk cases through the workbook's VBA and through the app. */
import { parentPort, workerData } from 'node:worker_threads';
import { loadVba } from './vbaSource.mjs';
import { workbookRowCalculator } from './vbaRuntime.mjs';
import { buildCases } from './cases.mjs';

const { workbook, appBundle, randomCount, share, shares } = workerData;
const { computeOneRow } = await import(appBundle);
const { calculate } = workbookRowCalculator(loadVba(workbook).modules.modRiskBackend);

// The app keeps the order of operations of the VBA, so results differ only in
// the last few digits of a Double.
const agrees = (app, vba) => (typeof vba === 'number' && typeof app === 'number'
  ? Math.abs(app - vba) <= 1e-10 + 1e-9 * Math.abs(vba) : String(app ?? '') === String(vba));

const result = { cases: 0, numbers: 0, worst: 0, failures: [] };
buildCases(randomCount).forEach(({ name, input }, index) => {
  if (index % shares !== share) return;
  const vba = calculate(input);
  const app = computeOneRow(input);
  result.cases += 1;
  for (const [key, expected] of Object.entries(vba)) {
    if (typeof expected === 'number') {
      result.numbers += 1;
      if (typeof app[key] === 'number') result.worst = Math.max(result.worst, Math.abs(app[key] - expected) / Math.max(1e-6, Math.abs(expected)));
    }
    if (!agrees(app[key], expected)) result.failures.push({ name, input, output: key, workbook: expected, app: app[key] ?? '' });
  }
});
parentPort.postMessage(result);
