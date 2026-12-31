import { alignEmptyHintArrows } from "../utils/alignEmptyHintArrows";
import { useLayoutEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";

const WIDTH_ATTRIBUTES = new Set(['class', 'style', 'value', 'hidden', 'data-sidebar-column']);
const PAINT_CLASSES = new Set(['is-cell-hovered', 'is-point-row-hovered', 'is-run-hovered', 'active', 'active-point', 'table-highlight', 'point-grouped-cell--highlighted']);
const CELL = "[data-sidebar-column], [data-sidebar-header]";
const CELLS = ".point-grid-item > [data-sidebar-column], [data-sidebar-header]";
// A session repeats the same few class lists and inline styles in every row.
const remembered = normalize => {
  let known = new Map();
  return value => {
    if (!value) return '';
    let result = known.get(value);
    if (result === undefined) {
      if (known.size > 2000) known = new Map();
      known.set(value, result = normalize(value));
    }
    return result;
  };
};
const widthClasses = remembered(value => value.split(/\s+/).filter(name => name && !PAINT_CLASSES.has(name)).sort().join(' '));
const widthStyles = remembered(value => value.split(';').map(rule => rule.trim())
  .filter(rule => rule && !rule.startsWith('--point-hover-')).sort().join(';'));
const COPIED_STYLES = ["display", "font", "font-variant-numeric", "font-feature-settings", "text-transform", "letter-spacing", "padding", "border-width", "border-style", "box-sizing", "gap", "flex-direction", "align-items", "margin", "line-height"];
const familyName = value => value.trim().replace(/^["']|["']$/g, '').toLowerCase();

const paintsOnly = ({ type, attributeName, oldValue, target }) => type === 'attributes' && (
  (attributeName === 'class' && widthClasses(oldValue) === widthClasses(target.getAttribute('class'))) ||
  (attributeName === 'style' && widthStyles(oldValue) === widthStyles(target.getAttribute('style'))));

export const sidebarMutationAffectsWidths = record => {
  const target = record.target.nodeType === 1 ? record.target : record.target.parentElement;
  if (paintsOnly(record) || target?.closest('.point-selection-outline')) return false;
  if (target?.closest('.point-grid-item, .sidebar-column-headers')) return true;
  return [...(record.addedNodes || []), ...(record.removedNodes || [])].some(node =>
    node.nodeType === 1 && (node.matches('.point-grid-item, .sidebar-column-headers') || node.querySelector('.point-grid-item, .sidebar-column-headers')));
};

// Measure rendered content without its current column constraints. Auto widths
// stay transient; only explicit user resizing is stored in session preferences.
export default function useSidebarAutoWidths(rootRef) {
  const [widths, setWidths] = useState({});
  const measurementsRef = useRef({ context: null, cells: new Map() });
  const publishedRef = useRef("{}");
  const measuredFontsRef = useRef(null);
  const layoutRef = useRef(null);
  useLayoutEffect(() => {
    const root = rootRef.current?.querySelector(".results-sidebar") || rootRef.current;
    if (layoutRef.current && layoutRef.current.root === root) {
      layoutRef.current.check();
      return;
    }
    layoutRef.current?.dispose();
    layoutRef.current = null;
    if (!root) return;
    let frame;
    let disposed = false;
    const alignHints = () => { if (!disposed) alignEmptyHintArrows(root); };
    const measurementContext = () => JSON.stringify([
      document.body.className, getComputedStyle(root).font,
      Boolean(root.getClientRects().length),
      window.innerWidth, window.innerHeight,
      root.querySelector('.measurement-points-zoom-surface > .scoped-zoom-content')?.style.cssText,
    ]);
    // What each cell measured last time. A cell keeps its entry until something
    // inside it changes, so an edit reads that one cell and not the session.
    let known = new WeakMap();
    let recheckShown = false;
    let shownAtWidth = null;
    let hintsWaiting = false;
    const cellFamilies = new Set();
    // Returns whether any of these changes can alter a column width.
    const noteChanges = records => {
      let affected = false;
      for (const record of records) {
        const target = record.target.nodeType === 1 ? record.target : record.target.parentElement;
        // Hover and selection mark rows and whole cells, thousands at a time.
        if (paintsOnly(record) && !target.parentElement?.closest(CELL)) continue;
        const cell = target?.closest(CELL);
        if (cell) {
          // Cells can hold marked cells of their own; the measured one is outermost.
          for (let node = cell; node && node !== root; node = node.parentElement) known.delete(node);
        } else if (record.type === 'attributes' && !(record.attributeName === 'style' && target.matches('.point-grid-item, .sidebar-column-headers')) &&
          target.querySelector(CELLS)) recheckShown = true; // A row's own style only sets its column tracks.
        affected ||= WIDTH_ATTRIBUTES.has(record.attributeName ?? 'class') && sidebarMutationAffectsWidths(record);
      }
      return affected;
    };
    const measure = () => {
      // Opening one editor must not clone and force layout for every metric.
      // Reuse unchanged cell measurements across both local editor mutations
      // and owner renders. Theme, typography, zoom and viewport changes still
      // invalidate the cache; each pass retains only cells currently present.
      const context = measurementContext();
      const sameContext = measurementsRef.current.context === context;
      const previousMeasurements = sameContext ? measurementsRef.current.cells : new Map();
      const width = root.clientWidth;
      if (!sameContext) { known = new WeakMap(); cellFamilies.clear(); }
      const checkShown = !sameContext || recheckShown || width !== shownAtWidth;
      recheckShown = false;
      shownAtWidth = width;
      const measurements = new Map();
      // A selection-only render normally reuses all measurements. Do not
      // mutate the document (and dirty layout) unless a cell needs measuring.
      let host;
      const probes = [];
      const next = {};
      root.querySelectorAll(CELLS).forEach(cell => {
        let entry = known.get(cell);
        if (!entry || checkShown) {
          const shown = cell.getClientRects().length > 0;
          if (!entry) known.set(cell, entry = { key: cell.dataset.sidebarColumn || cell.dataset.sidebarHeader });
          entry.shown = shown;
        }
        if (!entry.shown) return;
        const { key } = entry;
        next[key] ||= 44;
        const signature = entry.signature ??= `${key}:${widthClasses(cell.className)}:${widthStyles(cell.getAttribute('style'))}:${cell.innerHTML}`;
        // Set again below once probed; until then it marks the signature as seen.
        if (measurements.has(signature)) return;
        const cachedWidth = previousMeasurements.get(signature);
        measurements.set(signature, cachedWidth);
        if (cachedWidth !== undefined) {
          next[key] = Math.max(next[key], cachedWidth);
          return;
        }
        if (!host) {
          host = document.createElement("div");
          host.style.display = 'contents';
          host.setAttribute("aria-hidden", "true");
        }
        // Retain the same isolated containing block for each cell. Sharing a
        // block between probes can change intrinsic widths and sibling rules.
        const probeHost = document.createElement('div');
        probeHost.style.cssText = "position:fixed;left:-100000px;top:0;visibility:hidden;pointer-events:none;width:max-content;contain:layout style;";
        probeHost.setAttribute('data-sidebar-width-probe', '');
        const clone = cell.cloneNode(true);
        const sources = [cell, ...cell.querySelectorAll("*")];
        const copies = [clone, ...clone.querySelectorAll("*")];
        sources.forEach((source, index) => {
          const copy = copies[index];
          const style = getComputedStyle(source);
          cellFamilies.add(style.fontFamily);
          // Written as one string: thousands of single writes were most of the cost.
          copy.style.cssText = `${copy.style.cssText};${COPIED_STYLES.map(property => `${property}:${style.getPropertyValue(property)}`).join(";")}`;
          if (style.display === "grid") copy.style.gridTemplateColumns = `repeat(${style.gridTemplateColumns.split(" ").length}, max-content)`;
          if (source.matches('.point-value-with-unit > .point-edit-affordance')) {
            copy.style.display = 'flex';
            copy.style.flexDirection = 'row';
            copy.style.flexWrap = 'nowrap';
          }
          copy.removeAttribute("id");
          copy.style.setProperty("width", "max-content");
          copy.style.setProperty("min-width", "0");
          copy.style.setProperty("max-width", "none");
          // These inputs overlay a sizing mirror. Counting both as in-flow
          // content doubles Section/Qualifier width whenever editing opens.
          copy.style.setProperty("position", source.matches(".point-value-input-slot > input, .point-label-editing > input") ? "absolute" : "static");
          copy.style.setProperty("transform", "none");
          copy.style.setProperty("white-space", "nowrap");
          copy.style.setProperty("flex", "none");
          if (source.tagName === "INPUT") {
            copy.style.width = `${Math.max(1, source.value.length)}ch`;
            copy.value = source.value;
          }
          if (source.matches(".point-unit-control .inline-unit-combobox, .point-information")) {
            // Keep the picker width and reserved diagnostics track even when
            // this point has no icons. Otherwise Value's auto-fit clips them.
            copy.style.width = style.width;
            copy.style.minWidth = style.width;
          }
          if (source.tagName === "SELECT") {
            copy.replaceChildren(new Option(source.selectedOptions[0]?.textContent || ""));
            // Unit selects have an authored width including their picker arrow.
            // Native intrinsic sizing alone can be narrower than the live control.
            copy.style.width = style.width;
            copy.style.minWidth = style.width;
            copy.style.appearance = style.appearance;
          }
          if (source.tagName.toLowerCase() === "svg") {
            copy.style.width = style.width;
            copy.style.height = style.height;
          }
        });
        probeHost.appendChild(clone);
        host.appendChild(probeHost);
        probes.push({ clone, signature, key });
      });
      if (host) {
        // Finish reading source styles before attaching any probes. A large
        // session now needs one intrinsic layout, rather than alternating DOM
        // writes and forced layouts once for every distinct point/metric cell.
        document.body.appendChild(host);
        try {
          for (const { clone, signature, key } of probes) {
            const measuredWidth = clone.offsetWidth + 2;
            measurements.set(signature, measuredWidth);
            next[key] = Math.max(next[key] || 44, measuredWidth);
          }
        } finally { host.remove(); }
      }
      measurementsRef.current = { context, cells: measurements };
      const published = JSON.stringify(next);
      // New widths move the hints too. Wait for the rows to take them, instead
      // of laying the session out once for the old columns and once for the new.
      hintsWaiting = published !== publishedRef.current;
      if (!hintsWaiting) { alignHints(); return; }
      publishedRef.current = published;
      setWidths(next);
    };
    const schedule = () => { if (disposed) return; cancelAnimationFrame(frame); frame = requestAnimationFrame(() => { alignHints(); measure(); }); };
    // Layout refreshes can change a descendant's font without changing the
    // viewport or root font (for example, a newly applied typography rule).
    // Recheck intrinsic sizes on resize while keeping point selection cached.
    const resize = () => { measurementsRef.current.context = null; schedule(); };
    // The budget and notes bring fonts of their own. Only a font the cells use
    // can change what they measure.
    const fontsLoaded = event => {
      const loaded = [...(event.fontfaces || [])].map(face => familyName(face.family));
      const used = new Set([...cellFamilies].flatMap(list => list.split(',').map(familyName)));
      if (!loaded.length || !used.size || loaded.some(family => used.has(family))) resize();
    };
    // Child editors update independently of this hook's owner. Reconcile their
    // intrinsic widths in the mutation microtask, before the browser paints a
    // new editor into the previous editor's column widths.
    const observer = new MutationObserver(records => {
      if (!disposed && noteChanges(records)) flushSync(measure);
    });
    // Watch every attribute, so a cell is read again whatever changed in it.
    // Only WIDTH_ATTRIBUTES start a measurement of their own.
    observer.observe(root, { childList: true, subtree: true, characterData: true, attributes: true, attributeOldValue: true });
    const theme = new MutationObserver(resize);
    theme.observe(document.body, { attributes: true, attributeFilter: ['class'] });
    // The split-pane divider changes this panel without resizing the window.
    // Update only hint geometry; intrinsic column widths remain cached.
    const panelResize = new ResizeObserver(alignHints);
    panelResize.observe(root);
    window.addEventListener("resize", resize);
    document.fonts?.addEventListener('loadingdone', fontsLoaded);
    root.addEventListener("scroll", alignHints, true);
    const fontLoading = document.fonts?.ready;
    const fontsReady = () => {
      if (disposed || measuredFontsRef.current === fontLoading) return;
      measuredFontsRef.current = fontLoading;
      measurementsRef.current.context = null;
      schedule();
    };
    fontLoading?.then(fontsReady);
    measure();
    layoutRef.current = {
      root,
      check() {
        // Keep subscriptions alive across owner renders. React has already
        // committed DOM updates, so consume only relevant pending mutations;
        // unrelated menus, cursor state and save status no longer walk all cells.
        const changed = noteChanges(observer.takeRecords());
        theme.takeRecords();
        if (changed || measurementsRef.current.context !== measurementContext()) measure();
        else if (hintsWaiting) { hintsWaiting = false; alignHints(); }
      },
      dispose() {
        root.removeEventListener("scroll", alignHints, true);
        disposed = true;
        observer.disconnect(); theme.disconnect(); panelResize.disconnect();
        cancelAnimationFrame(frame);
        window.removeEventListener("resize", resize);
        document.fonts?.removeEventListener('loadingdone', fontsLoaded);
      },
    };
  });
  useLayoutEffect(() => () => { layoutRef.current?.dispose(); layoutRef.current = null; }, []);
  return widths;
}
