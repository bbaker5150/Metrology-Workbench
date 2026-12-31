/**
 * Results of the V8.02 workbook's own VBA, ready to compare with the app.
 *
 * release802Vectors.json stores one list of outputs per case, in the order of
 * its `columns`. Inputs are not repeated there: they are the ones in
 * beta7Vectors.json and biasWorkflowVectors.json, matched by id.
 */
import beta7 from './beta7Vectors.json';
import biasWorkflow from './biasWorkflowVectors.json';
import release from './release802Vectors.json';

const toRecord = (outputs) => Object.fromEntries(release.columns.map((key, at) => [key, outputs[at] ?? '']));
const join = (cases, results) => cases.map(({ id, input }) => ({ id, input, expected: toRecord(results[id]) }));

export const beta7Under802 = join(beta7.cases, release.beta7);
export const biasWorkflowUnder802 = join(biasWorkflow.cases, release.biasWorkflow);
export const earlyStopCases = release.earlyStop.map(({ id, input, outputs }) => ({ id, input, expected: toRecord(outputs) }));
export const excelRow = { ...release.excelRow, expected: toRecord(release.excelRow.outputs) };

/** What the V8.02 VBA returned for one of the beta7Vectors.json inputs. */
export const release802 = (id) => toRecord(release.beta7[id]);
