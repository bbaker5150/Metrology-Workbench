// Geometry for the tutorial's spotlight and card, kept free of React.
const GAP = 14, EDGE = 12;
// The part of the app a highlight belongs to, which is worth keeping readable.
const SURROUNDINGS = ".panel-card, .budget-stack-section, .results-sidebar";

// Headers that stay put while their pane scrolls, covering what passes below:
// the pane's own and that of a table. They cover only what comes after them.
const headersOver = (pane, element) => !/(auto|scroll)/.test(getComputedStyle(pane).overflowY) ? []
  : [pane.querySelector(".analysis-tabs, .sidebar-column-headers"), element.closest("table")?.tHead]
    .filter(header => pane.contains(header) && header?.compareDocumentPosition(element) === Node.DOCUMENT_POSITION_FOLLOWING)
    .map(header => header.getBoundingClientRect());

const clipToScrollers = (element) => {
  const rect = element.getBoundingClientRect();
  const clipped = { left: rect.left, top: rect.top, right: rect.right, bottom: rect.bottom };
  for (let node = element.parentElement; node && node !== document.body; node = node.parentElement) {
    if (/(auto|scroll|hidden|clip)/.test(getComputedStyle(node).overflow)) {
      const box = node.getBoundingClientRect();
      clipped.left = Math.max(clipped.left, box.left); clipped.right = Math.min(clipped.right, box.right);
      // The outline itself is drawn 5 px outside.
      clipped.top = Math.max(clipped.top, box.top, ...headersOver(node, element).map(header => header.bottom + 5)); clipped.bottom = Math.min(clipped.bottom, box.bottom);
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

const boundsOf = rects => ({ left: Math.min(...rects.map(r => r.left)), top: Math.min(...rects.map(r => r.top)),
  right: Math.max(...rects.map(r => r.right)), bottom: Math.max(...rects.map(r => r.bottom)) });

// Targets are selectors, nested lists that share one outline, or rectangles
// beside an element for a spot with no element of its own.
export const resolveTargets = targets => [targets].flat().filter(Boolean).flatMap(target => {
  if (typeof target === "string") return shownElements(target).map(element => ({ element, rect: clipToScrollers(element) }));
  if (!Array.isArray(target)) return [{ element: target.beside, rect: clipToScrollers(target.beside) && boundsOf([target]) }];
  const parts = resolveTargets(target), rects = parts.map(part => part.rect).filter(Boolean);
  return parts.length ? [{ element: parts[0].element, rect: rects.length ? boundsOf(rects) : null }] : [];
});
export const surroundingsOf = (targets, selector) => [...new Set(selector ? shownElements(selector)
  : targets.map(target => target.element?.closest(SURROUNDINGS)).filter(Boolean))].map(clipToScrollers).filter(Boolean);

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

// The scroll hint sits in the middle of an edge, or beside a card in the way.
export const hintCentre = (away, position, card, viewport) => {
  const middle = viewport.width / 2, end = position.left + card.width;
  const isClear = position.left > middle + 140 || end < middle - 140
    || (away === "down" ? position.top + card.height < viewport.height - 60 : position.top > 60);
  if (isClear) return middle;
  return position.left > viewport.width - end ? position.left / 2 : (end + viewport.width) / 2;
};

export const clampCard = (position, card, viewport) => ({
  left: Math.max(EDGE, Math.min(position.left, viewport.width - card.width - EDGE)),
  top: Math.max(EDGE, Math.min(position.top, viewport.height - card.height - EDGE)),
});

// Beside the highlight when there is room, otherwise wherever it covers least:
// first the highlights themselves, then `around`, the panels they belong to.
// `previous` is kept while it stays clear, so the card does not hop about as
// editors and menus open.
export const placeCard = (rects, card, viewport, previous, around = []) => {
  const covered = (position, areas) => areas.reduce((sum, rect) => sum + overlap(
    { left: position.left - 6, top: position.top - 6, right: position.left + card.width + 6, bottom: position.top + card.height + 6 }, rect), 0);
  const cost = position => covered(position, rects) * 100 + covered(position, around);
  const kept = previous && clampCard(previous, card, viewport);
  if (!rects.length) return kept || clampCard({ left: (viewport.width - card.width) / 2, top: (viewport.height - card.height) / 2 }, card, viewport);
  const box = boundsOf(rects), panel = boundsOf([...around, ...rects]);
  const right = viewport.width - card.width - EDGE, bottom = viewport.height - card.height - EDGE;
  const below = { left: box.left, top: box.bottom + GAP };
  const candidates = [
    // A header or button is best explained from underneath: its neighbours stay usable.
    ...(box.bottom - box.top < 60 ? [below] : []),
    { left: box.right + GAP, top: box.top }, { left: box.left - card.width - GAP, top: box.top },
    below, { left: box.left, top: box.top - card.height - GAP },
    { left: panel.left - card.width - GAP, top: box.top }, { left: panel.right + GAP, top: box.top },
    { left: box.left, top: panel.bottom + GAP }, { left: box.left, top: panel.top - card.height - GAP },
    { left: right, top: bottom }, { left: EDGE, top: bottom }, { left: right, top: EDGE }, { left: EDGE, top: EDGE },
  ].map(position => clampCard(position, card, viewport));
  const best = candidates.reduce((chosen, position) => cost(position) < cost(chosen) - 1 ? position : chosen);
  return kept && !covered(kept, rects) && cost(kept) <= cost(best) + card.width * card.height / 5 ? kept : best;
};

// ---- Scrolling -----------------------------------------------------------
const MARGIN = 12;
// How far a pane must move so that start..end fits between its own two edges.
const shift = (start, end, from, to, align) => {
  if (align === "start") return start - from > (to - from) / 8 || start < from ? start - from - MARGIN : 0;
  if (start >= from - 1 && end <= to + 1) return 0;
  return end - start > (to - from) * 0.6 ? start - from - MARGIN : (start + end - from - to) / 2;
};
const paneOf = element => {
  let node = element.parentElement;
  while (node && !/(auto|scroll)/.test(getComputedStyle(node).overflowY)) node = node.parentElement;
  return node;
};
// The app's own panes to scroll, and by how much, to bring `element` into view
// together with the `others` in its pane. scrollIntoView would also move the
// SharePoint page that frames the app.
const scrollPlan = (element, align, others = []) => {
  const pane = others.length ? paneOf(element) : null;
  let { left, top, right, bottom } = boundsOf([element, ...others.filter(other => paneOf(other) === pane)].map(node => node.getBoundingClientRect()));
  const plan = [];
  for (let node = element.parentElement; node; node = node.parentElement) {
    const style = getComputedStyle(node), isPage = node === document.scrollingElement;
    const box = isPage ? { left: 0, top: 0, right: window.innerWidth, bottom: window.innerHeight } : node.getBoundingClientRect();
    const scale = isPage ? 1 : box.width / node.offsetWidth || 1;
    const move = (overflow, distance, position, range) => !isPage && !/(auto|scroll)/.test(overflow) ? 0
      : Math.max(-position, Math.min(distance / scale, range - position));
    const x = move(style.overflowX, shift(left, right, box.left, box.right), node.scrollLeft, node.scrollWidth - node.clientWidth);
    const from = headersOver(node, element).reduce((start, header) => start + header.height, box.top);
    const y = move(style.overflowY, shift(top, bottom, from, box.bottom, align), node.scrollTop, node.scrollHeight - node.clientHeight);
    if (Math.abs(x) > 1 || Math.abs(y) > 1) plan.push({ node, x, y });
    left -= x * scale; right -= x * scale; top -= y * scale; bottom -= y * scale;
    if (style.position === "fixed") break;
  }
  return plan;
};
export const reveal = (element, align, others) => {
  const behavior = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth";
  if (element) scrollPlan(element, align, others).forEach(({ node, x, y }) => node.scrollBy({ left: x, top: y, behavior }));
};

// The first target that is mostly out of view, though small enough to be seen
// whole, and which way to scroll for it.
export const findHidden = (targets, viewport) => {
  const anyShown = targets.some(target => target.rect);
  for (const { element, rect } of targets) {
    if (!element) continue;
    const full = element.getBoundingClientRect();
    if (anyShown && (full.height > viewport.height / 2 || (rect && rect.bottom - rect.top >= full.height / 2))) continue;
    const plan = scrollPlan(element), y = plan.reduce((sum, item) => sum + item.y, 0), x = plan.reduce((sum, item) => sum + item.x, 0);
    if (plan.length) return { element, away: Math.abs(y) > 1 ? (y > 0 ? "down" : "up") : x > 0 ? "right" : "left" };
  }
  return null;
};
