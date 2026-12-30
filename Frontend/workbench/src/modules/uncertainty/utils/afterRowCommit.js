import { flushSync } from "react-dom";

const pending = new Set();

const run = () => {
  const jobs = [...pending];
  pending.clear();
  // One render for every row that needs one, still before the browser paints.
  flushSync(() => jobs.forEach(job => job()));
};

/**
 * Run a layout measurement once every row in the current commit has written
 * its cell styles. Rows that write and then measure in turn force the browser
 * to lay out the whole session again for each of them.
 */
export default function afterRowCommit(job) {
  if (!pending.size) queueMicrotask(run);
  pending.add(job);
  return () => pending.delete(job);
}
