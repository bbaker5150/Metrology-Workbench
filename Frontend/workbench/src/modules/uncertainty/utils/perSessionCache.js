// Each calculation cache holds one session. Keep one for each of the last few
// sessions opened, so switching back does not calculate every point again.
export function createPerSessionCache(createCache, keep = 4) {
  const caches = new Map();
  return (points, session, ...rest) => {
    const id = session?.id;
    const cache = caches.get(id) || createCache();
    caches.delete(id);
    caches.set(id, cache);
    if (caches.size > keep) caches.delete(caches.keys().next().value);
    return cache(points, session, ...rest);
  };
}
