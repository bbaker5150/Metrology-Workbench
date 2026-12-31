import { describe, expect, it } from 'vitest';
import { computeOneRow } from './computeOneRow8';
import { beta7Under802, biasWorkflowUnder802, earlyStopCases, excelRow } from './release802.fixtures';

// Expected values are what the V8.02 workbook's own VBA wrote to its scratch row.
// See release802Vectors.json for the workbook hash and how it was run. Never
// regenerate them from the app. Every output of every case is compared.
//
// Format$(4, "0.###") is "4." in Excel but "4" in LibreOffice, where these ran,
// so the doubled full stop in the "Assumed REOP exceeds" message is ignored.
const text = (value) => String(value).replace('.. MAX REOP', '. MAX REOP');

function differences(vectors) {
  const found = [];
  for (const { id, input, expected } of vectors) {
    const actual = computeOneRow(input);
    for (const [key, workbook] of Object.entries(expected)) {
      const app = actual[key] ?? '';
      const equal = typeof workbook === 'number'
        ? typeof app === 'number' && Math.abs(app - workbook) <= 1e-12 + Math.abs(workbook) * 1e-11
        : text(app) === text(workbook);
      if (!equal) found.push(`${id} ${key}: workbook=${workbook} app=${app}`);
    }
  }
  return found;
}

describe('V8.02 workbook VBA', () => {
  it.each([
    ['the Beta.7 test matrix', beta7Under802, 786],
    ['the bias workflow cases', biasWorkflowUnder802, 48],
    ['a row saved by desktop Excel', [excelRow], 1],
    // The workbook's adaptive integration can stop too early on rare inputs.
    // The app follows it. See "Known limits" in FINAL_V8_AUDIT.md.
    ['cases where the workbook\'s integration stops early', earlyStopCases, 6],
  ])('gives the same outputs for %s', (_, vectors, count) => {
    expect(vectors).toHaveLength(count);
    const found = differences(vectors);
    expect(found.slice(0, 20), `${found.length} differences`).toEqual([]);
  }, 60000);
});
