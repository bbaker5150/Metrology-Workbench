import { useLayoutEffect, useRef } from "react";
import { selectionPerimeter } from "../../utils/instrumentSelectionOutline";

const SVG_NS = "http://www.w3.org/2000/svg";
// Rows repeat the same few class lists, so settle each spelling once.
const knownClasses = new Map();
const outlineClasses = value => {
  let result = knownClasses.get(value);
  if (result !== undefined) return result;
  if (knownClasses.size > 2000) knownClasses.clear();
  knownClasses.set(value, result = readOutlineClasses(value));
  return result;
};
const readOutlineClasses = value => (value || '').split(/\s+/)
  .filter(name => name && !['is-cell-hovered', 'is-run-hovered', 'is-point-row-hovered'].includes(name)).sort().join(' ');
const outlineStyles = value => (value || '')
  .replace(/--point-hover-(?:left|right)\s*:[^;]*(?:;|$)/g, '').trim();
const rowOf = ({ target }) => (target.nodeType === 1 ? target : target.parentElement)?.closest('.point-grid-item');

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
    let columnTemplate = null, columnOrder = new Map();
    const sync = (changedRows = null) => {
      if (frame !== null) cancelAnimationFrame(frame);
      frame = null;
      const bounds = content.getBoundingClientRect();
      if (!bounds.width) return;
      const scale = bounds.width / content.offsetWidth || 1;
      const measureRow = (row, rowBounds = row.getBoundingClientRect()) => {
        const style = getComputedStyle(row);
        const template = style.gridTemplateAreas;
        if (template !== columnTemplate) {
          columnTemplate = template;
          columnOrder = new Map(template.replaceAll('"', '').split(/\s+/).map((name, index) => [name, index]));
        }
        const measured = [];
        for (const cell of row.children) {
          const column = cell.dataset.sidebarColumn;
          if (column === undefined) continue;
          const box = cell.getBoundingClientRect();
          // Only an empty box can belong to a cell that is not displayed.
          if (box.width || box.height || cell.getClientRects().length) measured.push({ cell, box, order: columnOrder.get(column) ?? -1 });
        }
        measured.sort((a, b) => a.order - b.order);
        const cells = measured.map(entry => entry.cell), boxes = measured.map(entry => entry.box);
        return { row, rowBounds, cells, boxes, area: row.closest('.measurement-area-points'),
          color: style.getPropertyValue('--sidebar-function-color').trim() || 'var(--primary-color)' };
      };
      // Every row is a grid of its own, so a change inside one can reach the
      // others only by moving them. Retain the other cell boxes and remeasure
      // the changed rows. If one of them moves or grows, or the list does,
      // refresh it all so following rows and merged-cell outlines stay exact.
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
        const rows = new Set(settled.map(rowOf));
        sync(rows.has(undefined) || rows.has(null) ? null : rows);
      });
    });
    mutations.observe(content, { childList: true, characterData: true, subtree: true, attributes: true, attributeOldValue: true, attributeFilter: ["class", "style"] });
    const theme = new MutationObserver(schedule);
    theme.observe(document.body, { attributes: true, attributeFilter: ['class', 'style'] });
    const resize = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(() => {
      // An edit that resizes the list has already been measured at this size.
      const bounds = geometry && content.getBoundingClientRect();
      if (!bounds || bounds.width !== geometry.bounds.width || bounds.height !== geometry.bounds.height ||
        (bounds.width / content.offsetWidth || 1) !== geometry.scale) schedule();
    });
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
