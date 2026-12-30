import { useLayoutEffect, useRef } from "react";
import { selectionPerimeter } from "../../utils/instrumentSelectionOutline";

const SVG_NS = "http://www.w3.org/2000/svg";
const outlineClasses = value => (value || '').split(/\s+/)
  .filter(name => name && !['is-cell-hovered', 'is-run-hovered', 'is-point-row-hovered'].includes(name)).sort().join(' ');
const outlineStyles = value => (value || '')
  .replace(/--point-hover-(?:left|right)\s*:[^;]*(?:;|$)/g, '').trim();
const selectionClasses = new Set(['active', 'active-point', 'table-highlight', 'point-grouped-cell--highlighted']);
const geometryClasses = value => outlineClasses(value).split(' ').filter(name => !selectionClasses.has(name)).join(' ');
const selectionOnly = record => record.type === 'attributes' && record.attributeName === 'class' &&
  record.target.closest('.point-grid-item') &&
  geometryClasses(record.oldValue) === geometryClasses(record.target.getAttribute('class'));

export const pointMutationAffectsOutline = record => {
  if (record.type !== 'attributes') return true;
  const current = record.target.getAttribute(record.attributeName);
  // Hover changes only the fill. Remeasuring every row here delays the click
  // that follows the pointer, despite the outline geometry staying identical.
  if (record.attributeName === 'class') return outlineClasses(record.oldValue) !== outlineClasses(current);
  if (record.attributeName === 'style') return outlineStyles(record.oldValue) !== outlineStyles(current);
  return true;
};

/** Paint the union of selected point cells, using the instrument-table edge
 * cancellation algorithm. Shared UUT/section/qualifier cells participate in
 * every row of their run, so the outline follows their actual outer shape
 * without drawing seams through merged labels or between adjacent selections.
 * The overlay never participates in layout or intercepts an editor's pointer.
 */
export default function PointSelectionOutline() {
  const ref = useRef(null);
  useLayoutEffect(() => {
    const overlay = ref.current;
    const content = overlay.parentElement;
    const scroller = content.closest('.measurement-point-list') || content.parentElement;
    let frame = null;
    let previous = "";
    let geometry = null;
    const sync = (changedRows = null) => {
      if (frame !== null) cancelAnimationFrame(frame);
      frame = null;
      const bounds = content.getBoundingClientRect();
      if (!bounds.width) return;
      const scale = bounds.width / content.offsetWidth || 1;
      const measureRow = (row, rowBounds = row.getBoundingClientRect()) => {
        const style = getComputedStyle(row);
        const columnOrder = style.gridTemplateAreas.replaceAll('"', '').split(/\s+/);
        const cells = [...row.querySelectorAll(":scope > [data-sidebar-column]")]
          .filter(cell => cell.getClientRects().length)
          .sort((a, b) => columnOrder.indexOf(a.dataset.sidebarColumn) - columnOrder.indexOf(b.dataset.sidebarColumn));
        const boxes = cells.map(cell => cell.getBoundingClientRect());
        return { row, rowBounds, cells, boxes, area: row.closest('.measurement-area-points'),
          color: style.getPropertyValue('--sidebar-function-color').trim() || 'var(--primary-color)' };
      };
      // Selection changes normally affect only two rows. Retain the other
      // cell boxes, but remeasure changed rows because selection typography
      // may change their contents. If a row moves or grows, refresh the whole
      // list so following rows and merged-cell outlines stay exact.
      let reuse = geometry && changedRows && geometry.scale === scale &&
        ['left', 'top', 'width', 'height'].every(key => geometry.bounds[key] === bounds[key]);
      const updates = new Map();
      if (reuse) {
        for (const row of changedRows) {
          const cached = geometry.rows.get(row), rowBounds = row.getBoundingClientRect();
          if (!cached || ['left', 'right', 'top', 'bottom'].some(key => cached.rowBounds[key] !== rowBounds[key])) {
            reuse = false;
            break;
          }
          updates.set(row, measureRow(row, rowBounds));
        }
      }
      if (reuse) updates.forEach((value, row) => geometry.rows.set(row, value));
      else geometry = { bounds, scale, rows: new Map([...content.querySelectorAll('.point-grid-item')].map(row => [row, measureRow(row)])) };
      const groups = new Map();
      const areas = new Map();
      geometry.rows.forEach(({ row, rowBounds, cells, boxes, area, color }) => {
        const selected = row.matches('.active, .active-point, .table-highlight');
        // Draw one full-height rule per visual boundary, independent of
        // row padding or clipped metric cells. Reuse measured row geometry.
        if (area && cells.length) {
          if (!areas.has(area)) areas.set(area, {
            top: (rowBounds.top - bounds.top) / scale,
            xs: boxes.slice(0, -1).map((box, index) =>
              ((box.right + boxes[index + 1].left) / 2 - bounds.left) / scale),
          });
          areas.get(area).bottom = (rowBounds.bottom - bounds.top) / scale;
        }
        cells.forEach((cell, index) => {
          if (!selected && !cell.classList.contains("point-grouped-cell--highlighted")) return;
          // Tile the row, including its padding/gaps. Tiles abut exactly; their
          // opposing edges therefore cancel at any CSS/browser zoom level.
          const left = index ? (boxes[index - 1].right + boxes[index].left) / 2 : rowBounds.left;
          const right = index === cells.length - 1 ? rowBounds.right : (boxes[index].right + boxes[index + 1].left) / 2;
          if (right <= left) return;
          if (!groups.has(color)) groups.set(color, []);
          groups.get(color).push({
            left: (left - bounds.left) / scale, right: (right - bounds.left) / scale,
            top: (rowBounds.top - bounds.top) / scale, bottom: (rowBounds.bottom - bounds.top) / scale,
          });
        });
      });
      const paths = [...groups].map(([color, rectangles]) => ({ color,
        d: selectionPerimeter(rectangles).map(([x1, y1, x2, y2]) => `M${x1},${y1}L${x2},${y2}`).join(" "),
      }));
      const guides = [...areas.values()].flatMap(({ top, bottom, xs }) =>
        xs.map(x => ({ x, top, bottom })));
      const signature = JSON.stringify({ paths, guides });
      if (signature === previous) return;
      previous = signature;
      overlay.replaceChildren(...guides.map(({ x, top, bottom }) => {
        const line = document.createElementNS(SVG_NS, "line");
        line.classList.add("point-column-guide");
        Object.entries({ x1: x, x2: x, y1: top, y2: bottom }).forEach(([name, value]) => line.setAttribute(name, value));
        return line;
      }), ...paths.map(({ color, d }) => {
        const path = document.createElementNS(SVG_NS, "path");
        path.style.setProperty("--instrument-function-color", color);
        path.setAttribute("d", d);
        return path;
      }));
    };
    const schedule = () => { geometry = null; if (frame === null) frame = requestAnimationFrame(() => sync()); };
    // The outline scrolls with its rows. Only a horizontal scroll moves cells
    // against each other (sticky Value), so a vertical one needs no measuring.
    let scrollLeft = scroller.scrollLeft;
    const scrolled = () => {
      if (scroller.scrollLeft === scrollLeft) return;
      scrollLeft = scroller.scrollLeft;
      schedule();
    };
    // Ignore our own SVG mutations: observing the outline itself creates an
    // unnecessary repaint loop, the same class of issue as table hover jitter.
    const relevant = records => records.filter(record => !overlay.contains(record.target) && pointMutationAffectsOutline(record));
    let changes = null;
    const mutations = new MutationObserver(records => {
      const found = relevant(records);
      if (!found.length) return;
      if (changes) { changes.push(...found); return; }
      changes = found;
      // Editor/column handoffs must move the outline in the same paint as the
      // cells, rather than showing the previous geometry for another frame.
      // The column widths follow the same edit from their own observer. Let
      // them settle first, so that one edit lays the session out only once.
      queueMicrotask(() => {
        const settled = [...changes, ...relevant(mutations.takeRecords())];
        changes = null;
        if (!overlay.isConnected) return;
        sync(settled.every(selectionOnly)
          ? new Set(settled.map(record => record.target.closest('.point-grid-item'))) : null);
      });
    });
    mutations.observe(content, { childList: true, characterData: true, subtree: true, attributes: true, attributeOldValue: true, attributeFilter: ["class", "style"] });
    const theme = new MutationObserver(schedule);
    theme.observe(document.body, { attributes: true, attributeFilter: ['class', 'style'] });
    const resize = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(schedule);
    resize?.observe(content);
    scroller.addEventListener("scroll", scrolled, { passive: true });
    window.addEventListener("resize", schedule);
    document.fonts?.addEventListener('loadingdone', schedule);
    sync();
    return () => {
      mutations.disconnect(); theme.disconnect(); resize?.disconnect();
      scroller.removeEventListener("scroll", scrolled);
      window.removeEventListener("resize", schedule);
      document.fonts?.removeEventListener('loadingdone', schedule);
      if (frame !== null) cancelAnimationFrame(frame);
    };
  }, []);
  return <svg ref={ref} className="instrument-selection-outline point-selection-outline" aria-hidden="true" />;
}
