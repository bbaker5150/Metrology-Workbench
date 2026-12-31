// Undo restores a copy of the whole session, so every point would look edited
// and be calculated and drawn again. Give back the current object for every
// part that is still the same, and the restored one only where it differs.
export function keepUnchanged(restored, current) {
  if (Object.is(restored, current)) return current;
  if (!restored || !current || typeof restored !== "object" || typeof current !== "object") return restored;
  const list = Array.isArray(restored);
  const prototype = Object.getPrototypeOf(restored);
  if (prototype !== Object.getPrototypeOf(current) || (!list && prototype !== Object.prototype)) return restored;
  if (list) {
    // Match entries by id, so adding or removing one does not displace the rest.
    const byId = new Map(current.filter(entry => entry?.id !== undefined).map(entry => [entry.id, entry]));
    const next = restored.map((entry, index) => keepUnchanged(entry, byId.get(entry?.id) ?? current[index]));
    return next.length === current.length && next.every((entry, index) => Object.is(entry, current[index])) ? current : next;
  }
  const keys = Object.keys(restored);
  const next = {};
  let same = keys.length === Object.keys(current).length;
  keys.forEach((key, index) => {
    next[key] = Object.hasOwn(current, key) ? keepUnchanged(restored[key], current[key]) : restored[key];
    same &&= Object.hasOwn(current, key) && Object.is(next[key], current[key]);
  });
  return same ? current : next;
}
