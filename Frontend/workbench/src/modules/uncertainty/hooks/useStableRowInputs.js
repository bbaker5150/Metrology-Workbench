import { useMemo, useRef } from "react";

const sameFields = (a, b) => {
  const keys = Object.keys(b);
  return keys.length === Object.keys(a).length && keys.every(key => Object.hasOwn(a, key) && Object.is(a[key], b[key]));
};

// Point rows read their own point plus shared session definitions, never other
// points. Keep one object until a definition changes, so saving a point leaves
// every other row untouched. Relies on the workspace's immutable updates.
export function useSessionDefinitions(session) {
  const previous = useRef(null);
  return useMemo(() => {
    if (!session) return undefined;
    const { testPoints: _testPoints, ...definitions } = session;
    if (!previous.current || !sameFields(previous.current, definitions)) previous.current = definitions;
    return previous.current;
  }, [session]);
}

// Menu choices are rebuilt from the session on each save. Reuse an area's lists
// while their contents are the same.
export function useStableChoices(choices) {
  const previous = useRef(new Map());
  return useMemo(() => {
    const next = new Map([...choices].map(([id, value]) => {
      const signature = JSON.stringify(value);
      const kept = previous.current.get(id);
      return [id, kept?.signature === signature ? kept : { signature, value }];
    }));
    previous.current = next;
    return new Map([...next].map(([id, { value }]) => [id, value]));
  }, [choices]);
}
