// Browsers scroll ahead of script, so an element that script moves on each
// scroll event trails the content. A scroll-driven transform is applied by the
// browser together with the scroll itself and cannot fall behind.
const active = new WeakMap();

export function releaseScroll(element) {
  active.get(element)?.animation.cancel();
  active.delete(element);
}

// Between the `start` and `end` scroll offsets the element travels from `from`
// to `to` pixels vertically; outside them it holds the nearest value.
// Returns false when the browser cannot do this, so callers can position it.
export function followScroll(element, { scroller, start, end, from = 0, to }) {
  if (!scroller || !(end > start) || typeof window.ScrollTimeline !== 'function') {
    releaseScroll(element);
    return false;
  }
  const key = [start, end, from, to].map(value => value.toFixed(2)).join();
  const current = active.get(element);
  if (current?.key === key && current.scroller === scroller) return true;
  try {
    const animation = element.animate(
      [{ transform: `translateY(${from}px)` }, { transform: `translateY(${to}px)` }],
      { fill: 'both', easing: 'linear', timeline: new window.ScrollTimeline({ source: scroller, axis: 'block' }),
        rangeStart: `${start}px`, rangeEnd: `${end}px` },
    );
    current?.animation.cancel();
    active.set(element, { animation, key, scroller });
    return true;
  } catch {
    releaseScroll(element);
    return false;
  }
}

// The ancestor that scrolls the page past this element. Nested scrollers need
// more than one timeline, so they are left to the caller.
export const verticalScroller = ancestors => {
  const scrolling = ancestors.filter(node => node.scrollHeight > node.clientHeight + 1 && /(auto|scroll)/.test(getComputedStyle(node).overflowY));
  return scrolling.length === 1 ? scrolling[0] : null;
};
