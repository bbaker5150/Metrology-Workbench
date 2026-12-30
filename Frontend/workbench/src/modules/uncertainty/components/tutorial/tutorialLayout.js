// Geometry for the tutorial's spotlight and card, kept free of React.
const GAP = 14, EDGE = 12;

const clipToScrollers = (element) => {
  const rect = element.getBoundingClientRect();
  const clipped = { left: rect.left, top: rect.top, right: rect.right, bottom: rect.bottom };
  for (let node = element.parentElement; node && node !== document.body; node = node.parentElement) {
    if (/(auto|scroll|hidden|clip)/.test(getComputedStyle(node).overflow)) {
      const box = node.getBoundingClientRect();
      clipped.left = Math.max(clipped.left, box.left); clipped.right = Math.min(clipped.right, box.right);
      clipped.top = Math.max(clipped.top, box.top); clipped.bottom = Math.min(clipped.bottom, box.bottom);
    }
    if (getComputedStyle(node).position === "fixed") break;
  }
  clipped.left = Math.max(clipped.left, 0); clipped.right = Math.min(clipped.right, window.innerWidth);
  clipped.top = Math.max(clipped.top, 0); clipped.bottom = Math.min(clipped.bottom, window.innerHeight);
  return clipped.right - clipped.left > 2 && clipped.bottom - clipped.top > 2 ? clipped : null;
};

const isShown = element => {
  const rect = element.getBoundingClientRect(), style = getComputedStyle(element);
  return rect.width > 0 && rect.height > 0 && style.display !== "none" && style.visibility !== "hidden";
};
export const shownElements = selector => selector ? Array.from(document.querySelectorAll(selector)).filter(isShown) : [];

// Targets are selectors, or plain rectangles for a spot with no element of its own.
export const resolveTargets = targets => [targets].flat().filter(Boolean).flatMap(target => typeof target === "string"
  ? shownElements(target).map(element => ({ element, rect: clipToScrollers(element) }))
  : [{ element: null, rect: target }]);

// Rows of one instrument read as one highlight, not a stack of outlines.
export const joinRects = rects => rects.reduce((joined, rect) => {
  const last = joined.at(-1);
  if (last && Math.abs(last.left - rect.left) < 3 && Math.abs(last.right - rect.right) < 3 && rect.top - last.bottom < 8 && rect.bottom >= last.top) {
    last.top = Math.min(last.top, rect.top); last.bottom = Math.max(last.bottom, rect.bottom);
  } else joined.push({ ...rect });
  return joined;
}, []);

const overlap = (a, b) => Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left))
  * Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));

export const clampCard = (position, card, viewport) => ({
  left: Math.max(EDGE, Math.min(position.left, viewport.width - card.width - EDGE)),
  top: Math.max(EDGE, Math.min(position.top, viewport.height - card.height - EDGE)),
});

// Beside the highlight when there is room, otherwise wherever it covers least.
// `previous` is kept while it stays clear, so the card does not hop about as
// editors and menus open.
export const placeCard = (rects, card, viewport, previous) => {
  const covered = position => rects.reduce((sum, rect) => sum + overlap(
    { left: position.left - 6, top: position.top - 6, right: position.left + card.width + 6, bottom: position.top + card.height + 6 }, rect), 0);
  if (previous) {
    const kept = clampCard(previous, card, viewport);
    if (!covered(kept)) return kept;
  }
  if (!rects.length) return clampCard({ left: (viewport.width - card.width) / 2, top: (viewport.height - card.height) / 2 }, card, viewport);
  const box = { left: Math.min(...rects.map(r => r.left)), top: Math.min(...rects.map(r => r.top)),
    right: Math.max(...rects.map(r => r.right)), bottom: Math.max(...rects.map(r => r.bottom)) };
  const right = viewport.width - card.width - EDGE, bottom = viewport.height - card.height - EDGE;
  const below = { left: box.left, top: box.bottom + GAP };
  const candidates = [
    // A header or button is best explained from underneath: its neighbours stay usable.
    ...(box.bottom - box.top < 60 ? [below] : []),
    { left: box.right + GAP, top: box.top }, { left: box.left - card.width - GAP, top: box.top },
    below, { left: box.left, top: box.top - card.height - GAP },
    { left: right, top: bottom }, { left: EDGE, top: bottom }, { left: right, top: EDGE }, { left: EDGE, top: EDGE },
  ].map(position => clampCard(position, card, viewport));
  return candidates.reduce((best, position) => covered(position) < covered(best) - 1 ? position : best);
};
