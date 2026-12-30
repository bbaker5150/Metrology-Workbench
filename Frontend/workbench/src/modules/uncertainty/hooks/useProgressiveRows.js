import { useCallback, useEffect, useRef, useState } from "react";

const PAGE = 40;

// A large library is a long table of live editors. Mount the first rows, then
// more as the end of the list comes near the visible part of its scroller.
// `resetKey` starts over for a new search; `keepIndex` is always mounted.
export default function useProgressiveRows(count, { enabled = true, resetKey = null, keepIndex = -1 } = {}) {
  const active = enabled && typeof IntersectionObserver !== "undefined";
  const [state, setState] = useState({ resetKey, limit: PAGE });
  const limit = Math.max(state.resetKey === resetKey ? state.limit : PAGE, keepIndex + 1);
  const latest = useRef(null);
  latest.current = () => setState({ resetKey, limit: limit + PAGE });
  const observer = useRef(null);
  const sentinelRef = useCallback(node => {
    observer.current?.disconnect();
    if (!node) return;
    observer.current = new IntersectionObserver(entries => { if (entries.some(entry => entry.isIntersecting)) latest.current(); },
      { root: node.closest(".instrument-table-scroll"), rootMargin: "600px 0px" });
    observer.current.observe(node);
  }, []);
  useEffect(() => () => observer.current?.disconnect(), []);
  return { limit: active ? limit : count, hasMore: active && limit < count, sentinelRef };
}
