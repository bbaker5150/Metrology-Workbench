import { SharePointError, isBusy, retryDelay } from './spContext';

/** Longest a load may hold the page while SharePoint asks for a pause. */
export const MAX_WAIT_MS = 30_000;
const CONCURRENCY = 6;

const sleep = ms => new Promise(resolve => { setTimeout(resolve, ms); });

/**
 * The module's session list endpoint returns whole nested documents, not
 * summaries, and the module then works entirely from memory. So the list must
 * be hydrated from every session file.
 *
 * Every request here is a read. One that fails for a passing reason is sent
 * once more, never sooner than SharePoint asks. Whatever still cannot be read
 * is reported as `missingSessions`, so that nobody takes a short list for a
 * complete one.
 */
export function createSessionLoader(store) {
  // Kept between loads: "Try again" must respect a pause asked for earlier.
  let busyUntil = 0;
  const secondsLeft = () => Math.max(0, Math.ceil((busyUntil - Date.now()) / 1000));

  return async function loadSessions({ ids, details = {} } = {}) {
    let patience = MAX_WAIT_MS - Math.max(0, busyUntil - Date.now());

    const pause = ms => {
      const until = Date.now() + ms;
      if (until <= busyUntil) return;
      patience -= until - Math.max(busyUntil, Date.now());
      busyUntil = until;
    };
    // One pause holds back every request of the load, not just the one refused.
    const ready = async () => {
      while (busyUntil > Date.now()) {
        if (patience < 0) throw new SharePointError(`SharePoint is busy. Try again in ${secondsLeft()} seconds.`, 429);
        await sleep(busyUntil - Date.now()); // eslint-disable-line no-await-in-loop
      }
    };
    const read = async (request, canRetry = true) => {
      await ready();
      try { return await request(); }
      catch (error) {
        const delay = retryDelay(error);
        if (delay === null) throw error;
        if (isBusy(error)) pause(delay);
        if (!canRetry) throw error;
        if (!isBusy(error)) await sleep(delay);
        return read(request, false);
      }
    };

    try {
      // Every session file is addressed through the library folder. Fetch it
      // alongside the list; a failure matters only if there are sessions.
      const folder = read(async () => store.libraryFolder?.());
      folder.catch(() => {});
      const only = ids && new Set(ids.map(String));
      const summaries = (await read(() => store.listSessions())).filter(({ id }) => !only || only.has(String(id)));
      const missing = [];
      const skip = (summary, error) => {
        console.warn(`[uncertainty] Skipping session ${summary.id} (${summary.name}): ${error.message}`);
        missing.push(summary);
      };

      const results = new Array(summaries.length);
      const noFolder = summaries.length ? await folder.then(() => null, error => error) : null;
      if (noFolder) summaries.forEach(summary => skip(summary, noFolder));
      else {
        // Bounded: one connection per session would invite throttling, and
        // one at a time would make a 30-session site painfully slow to open.
        let cursor = 0;
        const worker = async () => {
          while (cursor < summaries.length) {
            const index = cursor++;
            const summary = summaries[index];
            // One unreadable session must not stop the tool from opening.
            // eslint-disable-next-line no-await-in-loop
            try { results[index] = await read(() => store.getSession(summary.id)); }
            catch (error) { skip(summary, error); }
          }
        };
        await Promise.all(Array.from({ length: Math.min(CONCURRENCY, summaries.length) }, worker));
      }
      if (missing.length) details.missingSessions = missing.map(({ id, name }) => ({ id, name }));
      return results.filter(Boolean);
    } finally {
      if (secondsLeft()) details.retryInSeconds = secondsLeft();
    }
  };
}
