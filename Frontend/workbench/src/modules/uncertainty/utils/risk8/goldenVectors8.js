/** Historical regression inputs, with the results of the V8.02 workbook's VBA.
 * Full matrix and provenance: beta7Vectors.json and release802Vectors.json.
 * No app-generated expected values are used for workbook parity.
 */
import { beta7Under802 } from './release802.fixtures';
export const GOLDEN_VECTORS = beta7Under802
  .filter((vector) => vector.id.startsWith('legacy-row-'))
  .map((vector) => ({
    name: vector.id,
    source: 'workbook V8.02 VBA, see release802Vectors.json',
    input: vector.input,
    resolution: vector.input.resolution,
    expected: vector.expected,
    tol: 9,
  }));
