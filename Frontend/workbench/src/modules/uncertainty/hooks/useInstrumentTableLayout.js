import { measureDynamicTableEditorWidth } from "../utils/measureDynamicTableEditorWidth";
import { alignEmptyHintArrows } from "../utils/alignEmptyHintArrows";
import { claimWorkspaceSelection } from "../utils/workspaceSelection";
import { createInstrumentCellHighlighter, instrumentRowAtY } from "../utils/instrumentCellSelection";
import { attachInstrumentPointerDrag } from "../utils/instrumentPointerDrag";
import { useCallback, useLayoutEffect, useState } from "react";
import { preserveTableTextSelection } from "../utils/tableTextSelection";
import { createInstrumentSelectionOutline } from "../utils/instrumentSelectionOutline";
import { syncInstrumentActions, updateInstrumentActionHover } from "../utils/instrumentActionLayout";
import { getDocumentZoom } from "../utils/anchoredMenuPosition";
import { measureTableColumnWidths } from "../utils/measureTableColumnWidths";
import { followScroll, releaseScroll, verticalScroller } from "../utils/scrollFollow";
import { createInstrumentFloatingScrollbar } from "../utils/instrumentFloatingScrollbar";
import { measureQualifierColumnWidths } from "../utils/measureQualifierColumnWidths";

const EDITORS = ".inline-desc-fields, .inline-range-editor.is-editing, .qualifier-range-cell .inline-range-editor, .inline-tolerance-editor, .inline-resolution-editor, .inline-distribution-editor, .instrument-custom-field-input";
const OPEN_EDITORS = ".inline-desc-fields, .inline-range-editor.is-editing, .inline-tolerance-editor, .inline-resolution-editor, .inline-distribution-editor";
export const qualifierColumnKey = cell => {
  const depth = Number(cell.getAttribute('data-qualifier-cell')) || 1;
  return depth > 1 ? `qualifier${depth}` : 'qualifier';
};
// Library text wraps inside these widths, so one long name or qualifier never
// pushes the uncertainty, notes and status columns out of view.
const LIBRARY_WRAP_WIDTHS = { description: 210, qualifier: 104, tolerance: 200, notes: 180 };
// On a small screen these give way first, so that Status stays in view.
const LIBRARY_SMALL_WIDTHS = { notes: 130, description: 160 };
const HOVER_CLASSES = new Set(['row-hovered', 'col-hovered', 'hovered-spec-row']);
const SELECTION_CLASSES = new Set(['instrument-selected', 'is-selected-range', 'is-active-range']);
const layoutClasses = value => (value || '').split(/\s+/).filter(name => name && !HOVER_CLASSES.has(name) && !SELECTION_CLASSES.has(name)).sort().join(' ');
const selectionClasses = value => (value || '').split(/\s+/).filter(name => SELECTION_CLASSES.has(name)).sort().join(' ');
const instrumentMutationAffectsSelection = record => record.type === 'attributes' && (
  record.attributeName === 'data-range-selected' || record.attributeName === 'data-selection-mode' ||
  (record.attributeName === 'class' && selectionClasses(record.oldValue) !== selectionClasses(record.target.getAttribute('class')))
);

// Measure a detached copy at its intrinsic width. Never feed an editor's
// allocated column width back into that column's next size requirement.
const equationEditorWidth = editor => {
  const host = document.createElement('div');
  host.className = 'uncertainty-module';
  host.style.cssText = 'position:fixed;left:-100000px;top:0;visibility:hidden;pointer-events:none;width:max-content;';
  const context = document.createElement('div');
  context.className = 'instrument-equipment-table';
  const probe = editor.cloneNode(true);
  probe.querySelectorAll('[id]').forEach(node => node.removeAttribute('id'));
  probe.style.cssText = 'width:max-content;min-width:0;max-width:none;';
  probe.querySelectorAll('.dynamic-table-scroll, .dynamic-variable-table').forEach(node => {
    node.style.width = 'max-content'; node.style.minWidth = '0'; node.style.maxWidth = 'none';
  });
  probe.querySelectorAll('.dynamic-variable-table').forEach(node => { node.style.tableLayout = 'auto'; });
  context.appendChild(probe); host.appendChild(context); document.body.appendChild(host);
  const width = Math.max(probe.offsetWidth, probe.scrollWidth);
  host.remove();
  return width;
};

const authoredStyle = value => (value || '').split(';')
  .map(rule => rule.trim()).filter(rule => rule && !rule.startsWith('--instrument-live-') && !rule.startsWith('--instrument-natural-')).sort().join(';');
export const instrumentMutationAffectsLayout = record => {
  if (record.type !== 'attributes') return true;
  if (record.attributeName === 'data-range-selected' || record.attributeName === 'data-selection-mode') return false;
  if (record.attributeName === 'class') return layoutClasses(record.oldValue) !== layoutClasses(record.target.getAttribute('class'));
  if (record.attributeName === 'style') {
    // These are our own positioning/measurement writes. Observing them caused
    // another full-table layout every frame, even while the app was idle.
    if (record.target?.matches('.instrument-column-insert-button')) return false;
    if (record.target?.matches('table, col')) return authoredStyle(record.oldValue) !== authoredStyle(record.target.getAttribute('style'));
  }
  return true;
};

export const expandedInstrumentWidths = (weights, baseline, requirements, absolute = false, fillIndex = weights.length - 1) => {
  const total = weights.reduce((sum, weight) => sum + weight, 0) || 1;
  const scale = absolute ? 1 : baseline / total;
  // Preserve authored peers and editor requirements. Only the designated
  // trailing column absorbs unused viewport space; excess content scrolls.
  const widths = weights.map((weight, index) => Math.max(weight * scale, requirements[index] || 0));
  if (fillIndex >= 0) widths[fillIndex] += Math.max(0, baseline - widths.reduce((sum, width) => sum + width, 0));
  return widths;
};

// A badge or qualifier can ask for more than its column's share. Take that from
// the wrapping columns first so Status stays in view; past a fifth of their
// width, or while an editor is open, the table scrolls instead.
export const fitInstrumentWidths = (widths, room, requirements) => {
  const over = widths.reduce((sum, width) => sum + width, 0) - room;
  const slack = widths.map((width, index) => Math.max(0, Math.min(width * .2, width - (requirements[index] || 0))));
  const total = slack.reduce((sum, width) => sum + width, 0);
  if (over <= 0 || over > total) return widths;
  return widths.map((width, index) => width - over * slack[index] / total);
};

// Keep saved proportional widths untouched. Only the live colgroup receives
// temporary pixel widths, so closing an editor restores the user's layout.
export default function useInstrumentTableLayout(containerRef) {
  const [container, setContainer] = useState(null);
  const attach = useCallback(node => {
    containerRef.current = node;
    setContainer(node);
  }, [containerRef]);
  useLayoutEffect(() => {
    const table = container?.querySelector(":scope > table");
    if (!table) return undefined;
    const claim = () => claimWorkspaceSelection(container.closest('.instrument-library-window') ? "library" : "instruments");
    table.addEventListener("pointerdown", claim, true);
    const releaseTextSelection = preserveTableTextSelection(table);
    const releasePointerDrag = attachInstrumentPointerDrag(table);
    // A sibling overlay stays outside the table observer and cannot trigger
    // another layout pass when its perimeter changes.
    const selectionOutline = createInstrumentSelectionOutline(container, table);
    const viewport = container.closest('.instrument-table-viewport');
    const library = container.closest('.instrument-library-window');
    const floatingScrollbar = createInstrumentFloatingScrollbar(container);
    let contentWidths = null;
    let widestTable = 0;
    let widestColumns = {};
    let widestRangeGroups = {};
    let descriptionShare = Infinity;
    const forgetWidths = () => { widestTable = 0; widestColumns = {}; widestRangeGroups = {}; descriptionShare = Infinity; };
    let authoredWidths = {};
    let namesOnly = false;
    const qualifierWidths = new WeakMap();
    let actionPointer = null;
    let headerFollow = null;
    let scrollFrame = null;
    const actionLayer = () => viewport?.querySelector(':scope > .instrument-action-layer');
    const syncActions = () => {
      syncInstrumentActions(container, table, actionLayer(), actionPointer, headerFollow);
      selectionOutline.sync();
    };
    const moveActions = event => { actionPointer = { x:event.clientX, y:event.clientY }; updateInstrumentActionHover(actionLayer(), actionPointer); };
    const leaveActions = () => { actionPointer = null; updateInstrumentActionHover(actionLayer()); };
    viewport?.addEventListener('pointermove', moveActions);
    viewport?.addEventListener('pointerleave', leaveActions);
    viewport?.addEventListener('focusin', syncActions);
    viewport?.addEventListener('focusout', syncActions);
    viewport?.addEventListener('instrument-actions-change', syncActions);
    let hoveredRow = null;
    let hoveredCell = null;
    const highlighter = createInstrumentCellHighlighter(table);
    const hover = event => {
      const cell = event.target?.closest?.('td');
      let row = cell?.closest('tr[data-selection-key], tr.instrument-function-row') || null;
      if (row && cell.rowSpan > 1) {
        // Moving within a shared cell emits no new pointerover. Resolve the
        // physical range by Y so shared cells follow exactly that range.
        row = instrumentRowAtY(highlighter.rows, event.clientY, row.dataset.selectionKey) || row;
      }
      if (row === hoveredRow && cell === hoveredCell) return;
      hoveredRow = row; hoveredCell = cell;
      highlighter.hover(hoveredRow, hoveredCell);
    };
    const leave = () => { hoveredRow = null; hoveredCell = null; highlighter.hover(); };
    table.addEventListener("pointerover", hover);
    table.addEventListener("pointermove", hover);
    table.addEventListener("pointerleave", leave);
    const card = container.closest(".panel-card");
    let frame = null;
    let needsLayout = false;
    let selectionRows = new Set();
    const setProperty = (node, name, value) => {
      if (node.style.getPropertyValue(name) !== value) node.style.setProperty(name, value);
    };
    const scrollAncestors = [];
    for (let parent = container.parentElement; parent; parent = parent.parentElement) {
      if (/(auto|scroll|hidden)/.test(getComputedStyle(parent).overflowY)) scrollAncestors.push(parent);
    }
    const tabs = container.closest(".analysis-container")?.querySelector(":scope > .analysis-tabs");
    const syncHeaderOffset = () => {
      floatingScrollbar.sync();
      if (!container.getClientRects().length) return;
      const zoom = parseFloat(getComputedStyle(table).zoom) || 1;
      // Sticky cells normally stop at their own scroller's top, even when that
      // scroller has moved behind the analysis tabs. Offset them to the visible
      // page edge; the native table/scroller still clips them at its bottom.
      const rect = container.getBoundingClientRect();
      const containerScale = rect.width / container.offsetWidth || 1;
      let top = 0;
      for (const parent of scrollAncestors) top = Math.max(top, parent.getBoundingClientRect().top + parent.clientTop);
      // The same edge once the page has scrolled the table up against it.
      // Clipping panels between the two move with the page, so they never hold it.
      const scroller = verticalScroller(scrollAncestors);
      let restingTop = scroller ? scroller.getBoundingClientRect().top + scroller.clientTop : top;
      if (tabs) {
        const bounds = tabs.getBoundingClientRect();
        top = Math.max(top, bounds.bottom);
        if (getComputedStyle(tabs).position === 'sticky') restingTop += bounds.height;
      }
      const headerHeight = table.tHead?.getBoundingClientRect().height || 0;
      // The library continues the heading row to the edges of its window.
      if (library && headerHeight) setProperty(library, "--instrument-library-header-height", `${headerHeight / (containerScale * zoom)}px`);
      const containerTop = rect.top + container.clientTop * containerScale;
      const travel = Math.max(0, container.clientHeight * containerScale - headerHeight);
      const scrollerScale = scroller ? scroller.getBoundingClientRect().width / scroller.offsetWidth || 1 : 1;
      const start = scroller ? scroller.scrollTop + (containerTop - restingTop) / scrollerScale : 0;
      headerFollow = { scroller, start, end: start + travel / scrollerScale, travel };
      if (!table.tHead || !followScroll(table.tHead, { ...headerFollow, to: travel / (containerScale * zoom) })) {
        headerFollow = null;
        // Keep scroll-only styling outside the observed table subtree.
        setProperty(container, "--instrument-header-offset", `${Math.min(Math.max(0, top - containerTop), travel) / (containerScale * zoom)}px`);
      }
      // Top-layer controls stay above the header without needing padding in
      // the scrolling container. Keep their DOM ownership in the header for
      // keyboard navigation, labels and the existing insertion workflow.
      // Read every header before repositioning popovers. Interleaving a read
      // after each top-layer write forces layout once per column during scroll.
      const placements = [...table.querySelectorAll('.instrument-column-insert-button')]
        .filter(button => button.showPopover)
        .map(button => ({ button, header: button.closest('th').getBoundingClientRect() }));
      placements.forEach(({ button, header }) => {
        const center = header.right;
        const visible = center >= rect.left && center <= rect.right + 1 && header.bottom > top;
        if (!visible) {
          if (button.matches(':popover-open')) button.hidePopover();
          // A closed popover can still match the authored display:flex rule.
          // Its stale fixed coordinates then create phantom scroll overflow.
          setProperty(button, 'display', 'none');
          return;
        }
        setProperty(button, 'display', '');
        setProperty(button, 'position', 'fixed');
        setProperty(button, 'margin', '0px');
        setProperty(button, 'right', 'auto');
        setProperty(button, 'bottom', 'auto');
        setProperty(button, 'zoom', String(1 / (containerScale * zoom)));
        setProperty(button, 'left', `${Math.min(center - 8, rect.right - 17)}px`);
        setProperty(button, 'top', `${header.top - 16}px`);
        if (!button.matches(':popover-open')) button.showPopover();
      });
    };
    const sync = () => {
      // Hidden tables (and non-layout test renderers) have no geometry to
      // synchronize. ResizeObserver will schedule again when they are shown.
      if (!container.getClientRects().length) { floatingScrollbar.sync(); forgetWidths(); return; }
      // Names alone need a smaller window than specifications, so neither view
      // keeps the widths of the other.
      if (namesOnly !== table.hasAttribute('data-names-only')) { namesOnly = !namesOnly; forgetWidths(); contentWidths = null; }
      const cols = [...table.querySelectorAll(":scope > colgroup > col")];
      const absolute = cols.every(col => col.style.width.endsWith("px"));
      // Editor requirements grow only their own columns. The panel fills the
      // workspace and scrolls when authored/editor widths exceed the viewport.
      const requirements = [];
      // A library popout follows its contents, including read-only summaries
      // (long bias values, names and custom fields), not the viewport width.
      // Cache the intrinsic measurement: scrolling and our own width writes
      // must not clone/reflow the whole library again.
      if (library) {
        contentWidths ||= measureTableColumnWidths(table, 'instrumentColumn', { exclude: '.inline-tolerance-editor', span: 'td[data-range-cell]:not([data-qualifier-cell])' });
        [...table.tHead.rows[0].cells].forEach((header, index) => {
          const key = header.dataset.instrumentColumn;
          const measured = contentWidths[key] || 0;
          // Respect a narrower authored width while retaining a usable default.
          const wrapped = LIBRARY_WRAP_WIDTHS[key.replace(/^(qualifier)\d+$/, '$1')];
          requirements[index] = wrapped ? Math.min(measured, absolute ? parseFloat(cols[index]?.style.width) || wrapped : wrapped) : measured;
        });
      }
      const headers = [...(table.tHead?.rows[0]?.cells || [])];
      const automaticQualifiers = library ? [] : headers.filter((header, index) => cols[index]?.dataset.qualifierAuto === 'true').map(header => header.dataset.instrumentColumn);
      const qualifierRequirements = measureQualifierColumnWidths(table, automaticQualifiers, qualifierWidths);
      headers.forEach((header, index) => {
        if (!library && header.dataset.instrumentColumn?.startsWith('qualifier')) {
          const automatic = cols[index]?.dataset.qualifierAuto === 'true';
          requirements[index] = Math.max(automatic ? 220 : 48, requirements[index] || 0, automatic ? qualifierRequirements[header.dataset.instrumentColumn] || 0 : 0);
        }
      });
      if (!absolute) {
        // "Distribution" is the one heading longer than its column's share.
        const distribution = headers.findIndex(header => header.dataset.instrumentColumn === 'distribution');
        const label = headers[distribution]?.querySelector('.instrument-resizable-header-content');
        if (!library && label?.offsetWidth) {
          const text = document.createRange();
          text.selectNodeContents(label);
          const style = getComputedStyle(headers[distribution]);
          const scale = label.getBoundingClientRect().width / label.offsetWidth || 1;
          requirements[distribution] = Math.max(requirements[distribution] || 0,
            Math.ceil(text.getBoundingClientRect().width / scale) + 2 + parseFloat(style.paddingLeft) + parseFloat(style.paddingRight));
        }
        // Preserve wrapping in descriptions, but reserve space for their badges.
        table.querySelectorAll('.uut-description-content').forEach(wrapper => {
          const badge = wrapper.querySelector('.instrument-usage-badge, .active-uut-badge');
          if (!badge) return;
          const cell = wrapper.closest('td'), style = getComputedStyle(cell);
          const index = [...table.tHead.rows[0].cells].findIndex(header => header.dataset.instrumentColumn === 'description');
          requirements[index] = Math.max(requirements[index] || 0, badge.scrollWidth + 100 + parseFloat(style.paddingLeft) + parseFloat(style.paddingRight));
        });
      }
      // A library range spans the qualifier columns that only other instruments use.
      const spanning = [];
      table.querySelectorAll(EDITORS).forEach(editor => {
        if (library && editor.matches('.inline-range-editor:not(.is-editing)')) return;
        const cell = editor.closest("td");
        if (!cell || (cell.colSpan !== 1 && !library)) return;
        // Both the collapsed label and text editor fit the selected qualifier
        // width. Measuring their unwrapped text would undo a user's resize.
        if (cell.hasAttribute('data-qualifier-cell')) return;
        const style = getComputedStyle(cell);
        // Include adjacent add/delete controls and the cell's real padding.
        const content = editor.closest(".range-row-cell") || editor;
        // scrollWidth/offsetWidth are layout pixels; client rects include CSS
        // zoom and cannot be mixed into colgroup widths.
        let width = Math.max(editor.scrollWidth, editor.offsetWidth);
        const equation = editor.querySelector('.dynamic-budget-editor[data-dynamic-kind="equation"]');
        if (equation) width = equationEditorWidth(editor);
        const lookup = editor.querySelector('.dynamic-budget-editor[data-dynamic-kind="table"] .dynamic-lookup-table');
        if (lookup) width = measureDynamicTableEditorWidth(editor);

        if (content !== editor) {
          // The range wrapper stretches to the cell. Measure intrinsic children,
          // never feed that already-expanded width back into its own requirement.
          const children = [...content.children].filter(node => node.getClientRects().length);
          width = children.reduce((sum, node) => sum + (node === editor && (equation || lookup) ? width : Math.max(node.scrollWidth, node.offsetWidth)), 0)
            + Math.max(0, children.length - 1) * (parseFloat(getComputedStyle(content).columnGap) || 0);
        }
        // "2 more" shares the last range's line, after the editor and its buttons.
        if (library && cell.dataset.rangeToggle === 'inline') width += cell.querySelector(':scope > .library-range-toggle')?.offsetWidth || 0;
        if (editor.matches('.inline-desc-fields')) {
          const wrapper = editor.closest('.uut-description-content');
          const badge = wrapper?.querySelector('.instrument-usage-badge');
          if (badge) width += badge.offsetWidth + (parseFloat(getComputedStyle(wrapper).columnGap) || 0);
        }
        const padding = parseFloat(style.paddingLeft) + parseFloat(style.paddingRight) + 2;
        // Later range rows omit row-spanned description cells, so cellIndex
        // is not their logical column index. Resolve via the actual header.
        const key = editor.matches('.inline-desc-fields') ? 'description'
          : editor.matches('.inline-range-editor') ? (cell.hasAttribute('data-qualifier-cell') ? qualifierColumnKey(cell) : 'range')
          : editor.matches('.inline-tolerance-editor') ? 'tolerance'
          : editor.matches('.inline-resolution-editor') ? 'resolution' : editor.matches('.instrument-custom-field-input') ? cell.dataset.customColumn : 'distribution';
        const index = [...(table.tHead?.rows[0]?.cells || [])].findIndex(header => header.dataset.instrumentColumn === key);
        if (index >= 0 && cell.colSpan > 1) spanning.push({ index, span: cell.colSpan, width: width + padding });
        else if (index >= 0) requirements[index] = Math.max(requirements[index] || 0, width + padding);
      });
      if (library && contentWidths.spanned) {
        const index = headers.findIndex(header => header.dataset.instrumentColumn === 'range');
        const span = 1 + headers.filter(header => header.dataset.instrumentColumn?.startsWith('qualifier')).length;
        if (index >= 0) spanning.push({ index, span, width: contentWidths.spanned });
      }
      const zoom = parseFloat(getComputedStyle(table).zoom) || 1;
      const baseline = Math.max(container.clientWidth / zoom, parseFloat(table.style.minWidth) || 1200);
      const fillIndex = cols.findIndex(col => col.dataset.fill === "true");
      const weights = cols.map(col => parseFloat(col.style.width) || 1);
      let smallestTable = parseFloat(table.style.minWidth) || 1200;
      if (library && !absolute) {
        // The shares are percentages, so all of them change when the qualifier
        // columns come and go. Description is always the first column: keeping
        // its smallest share keeps the others as they were too.
        const share = weights[0] / weights.reduce((sum, weight) => sum + weight, 0);
        descriptionShare = Math.min(descriptionShare, smallestTable * share);
        smallestTable = descriptionShare / share;
      }
      const naturalWidths = expandedInstrumentWidths(weights, smallestTable, requirements, absolute, fillIndex < 0 ? cols.length - 1 : fillIndex);
      spanning.forEach(({ index, span, width }) => {
        naturalWidths[index] += Math.max(0, width - naturalWidths.slice(index, index + span).reduce((sum, value) => sum + value, 0));
      });
      setProperty(table, "--instrument-natural-table-width", `${naturalWidths.reduce((sum, width) => sum + width, 0)}px`);
      let libraryChrome = 0;
      if (library) {
        const scroller = container.closest('.instrument-table-scroll') || container;
        libraryChrome = (parseFloat(viewport && getComputedStyle(viewport).paddingRight) || 0) + scroller.offsetWidth - scroller.clientWidth + 2;
        const room = (window.innerWidth / getDocumentZoom() - 32) / (parseFloat(getComputedStyle(library).getPropertyValue('--instrument-library-scale')) || 1) - libraryChrome;
        const indexOf = key => headers.findIndex(header => header.dataset.instrumentColumn === key);
        const total = () => naturalWidths.reduce((sum, width) => sum + width, 0);
        // The window follows the table, but not while a search or filter hides
        // rows: the box being typed in, or the heading its menu hangs from,
        // would slide away. Columns keep the widest they have been, and Notes
        // takes up what is left. Closing the window, or resizing a column,
        // starts over.
        const authored = absolute ? Object.fromEntries(headers.map((header, index) => [header.dataset.instrumentColumn, cols[index]?.style.width])) : {};
        if (Object.keys(authored).some(key => authoredWidths[key] && authoredWidths[key] !== authored[key])) forgetWidths();
        authoredWidths = authored;
        const editing = Boolean(table.querySelector(OPEN_EDITORS));
        const hold = (index, key, atLeast = 0) => {
          naturalWidths[index] = Math.max(naturalWidths[index], widestColumns[key] || 0, atLeast);
          if (!editing) widestColumns[key] = naturalWidths[index];
        };
        headers.forEach((header, index) => {
          const key = header.dataset.instrumentColumn;
          if (key !== 'notes' && key !== 'range') hold(index, key);
        });
        // Hiding the last qualified instrument removes the qualifier columns.
        // Range fills their room meanwhile, and gives it back when they return.
        const range = indexOf('range');
        if (range >= 0) {
          const qualifiers = headers.flatMap((header, index) => header.dataset.instrumentColumn?.startsWith('qualifier') ? [index] : []);
          const taken = qualifiers.reduce((sum, index) => sum + naturalWidths[index], 0);
          const wider = Object.entries(widestRangeGroups).map(([count, width]) => Number(count) > qualifiers.length ? width - taken : 0);
          hold(range, `range:${qualifiers.length}`, Math.max(0, ...wider));
          if (!editing) widestRangeGroups[qualifiers.length] = naturalWidths[range] + taken;
        }
        if (!absolute) for (const [key, smallest] of Object.entries(LIBRARY_SMALL_WIDTHS)) {
          const index = indexOf(key), over = total() - room;
          if (over > 0 && index >= 0) naturalWidths[index] = Math.max(Math.min(smallest, naturalWidths[index]), naturalWidths[index] - over);
        }
        if (!editing) widestTable = Math.max(widestTable, total());
        const notes = indexOf('notes');
        if (notes >= 0) naturalWidths[notes] += Math.max(0, Math.min(widestTable, room) - total());
      }
      let widths = library ? naturalWidths : expandedInstrumentWidths(weights, baseline, requirements, absolute, fillIndex < 0 ? cols.length - 1 : fillIndex);
      if (!library && !absolute && !table.querySelector(OPEN_EDITORS)) {
        const statusIndex = headers.findIndex(header => header.dataset.instrumentColumn === 'sync');
        const kept = requirements.slice();
        if (statusIndex >= 0) kept[statusIndex] = widths[statusIndex];
        widths = fitInstrumentWidths(widths, container.clientWidth / zoom, kept);
      }
      cols.forEach((col, index) => setProperty(col, "--instrument-live-column-width", `${widths[index]}px`));
      const tableWidth = widths.reduce((sum, width) => sum + width, 0);
      setProperty(table, "--instrument-live-table-width", `${tableWidth}px`);
      if (library) setProperty(library, '--instrument-library-width', `${Math.ceil(tableWidth * zoom + libraryChrome)}px`);
      card?.style.removeProperty("--instrument-panel-width");

      // Area hints sit beside the scroller: their add button extends over the
      // action rail, so an arrow inside the table would create scroll overflow.
      alignEmptyHintArrows(card || table);
      syncHeaderOffset();
      highlighter.syncSelection();
      highlighter.hover(hoveredRow, hoveredCell);
      syncActions();
    };
    const scheduleFrame = () => {
      if (frame !== null) return;
      frame = requestAnimationFrame(() => {
        frame = null;
        if (needsLayout) sync();
        else if (container.getClientRects().length) {
          highlighter.syncSelection(selectionRows);
          highlighter.hover(hoveredRow, hoveredCell);
          syncActions();
        }
        needsLayout = false;
        selectionRows = new Set();
      });
    };
    const schedule = () => { needsLayout = true; scheduleFrame(); };
    // Layout writes also notify this observer. Never recalculate in the
    // mutation microtask itself: drag/zoom changes must yield to input/paint,
    // and a burst of row changes only needs one measurement per frame.
    // Hover changes color only. Re-measuring every cell on mouse movement can
    // feed rounding/scrollbar changes back into the widths of a large table.
    const mutation = new MutationObserver(records => {
      if (!records || records.some(record =>
        (record.type === 'childList' && record.target.matches?.('table, thead, tbody, tfoot, tr')) ||
        record.attributeName === 'rowspan' || record.attributeName === 'colspan' ||
        record.attributeName === 'data-selection-key' || record.attributeName === 'data-range-id' ||
        (record.attributeName === 'class' && record.target.matches?.('tr, td, th') && instrumentMutationAffectsLayout(record))
      )) highlighter.invalidate();
      if (library && records?.some(record =>
        instrumentMutationAffectsLayout(record) &&
        !(record.type === 'attributes' && record.attributeName === 'style' &&
          (record.target === table || record.target.matches('col, .instrument-column-insert-button')))
      )) contentWidths = null;
      if (!records || records.some(instrumentMutationAffectsLayout)) schedule();
      else if (records.some(instrumentMutationAffectsSelection)) {
        for (const record of records.filter(instrumentMutationAffectsSelection)) {
          if (record.target === table) selectionRows = null;
          else selectionRows?.add(record.target.closest('tr'));
        }
        scheduleFrame();
      }
    });
    mutation.observe(table, { childList: true, characterData: true, subtree: true, attributes: true, attributeOldValue: true, attributeFilter: ["class", "style", "rowspan", "colspan", "data-fill", "data-selection-key", "data-range-id", "data-range-selected", "data-selection-mode"] });
    const contentChanged = () => { contentWidths = null; schedule(); };
    // Web fonts can finish after the first intrinsic measurement. Refresh the
    // fit once they settle so cached fallback-font widths don't wrap labels.
    let active = true;
    document.fonts?.ready?.then(() => { if (active) contentChanged(); });
    document.fonts?.addEventListener('loadingdone', contentChanged);
    const theme = new MutationObserver(contentChanged);
    theme.observe(document.body, { attributes:true, attributeFilter:['class'] });
    const resize = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(schedule);
    resize?.observe(container);
    resize?.observe(table);
    container.addEventListener("input", contentChanged);
    // Scroll only changes the sticky offset, not column widths. Update it in
    // the scroll event instead of deferring an entire table measurement a frame.
    const followPage = () => {
      scrollFrame = null;
      syncHeaderOffset();
      alignEmptyHintArrows(card || table);
      syncActions();
    };
    // Content above the table moves the point at which its header sticks.
    const reflow = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(() => {
      if (frame !== null) needsLayout = true;
      else scrollFrame ??= requestAnimationFrame(followPage);
    });
    for (const parent of scrollAncestors) if (parent.firstElementChild) reflow?.observe(parent.firstElementChild);
    const onScroll = event => {
      if (event.target !== document && event.target !== container && !scrollAncestors.includes(event.target)) return;
      // The scroll-driven header is only up to date by the frame callback that
      // follows this event; without it, position the header right away.
      if (!headerFollow) followPage();
      else scrollFrame ??= requestAnimationFrame(followPage);
    };
    const refreshColumnControls = event => {
      if (event.target.closest?.('th.instrument-resizable-header')) syncHeaderOffset();
    };
    table.addEventListener('pointerover', refreshColumnControls);
    window.addEventListener("scroll", onScroll, { capture: true, passive: true });
    window.addEventListener("resize", schedule);
    sync();
    return () => {
      active = false;
      document.fonts?.removeEventListener('loadingdone', contentChanged);
      table.removeEventListener('pointerover', refreshColumnControls);
      table.removeEventListener("pointerover", hover);
      table.removeEventListener("pointermove", hover);
      table.removeEventListener("pointerleave", leave);
      table.removeEventListener("pointerdown", claim, true);
      releaseTextSelection();
      releasePointerDrag();
      selectionOutline.destroy();
      floatingScrollbar.destroy();
      viewport?.removeEventListener('pointermove', moveActions);
      viewport?.removeEventListener('pointerleave', leaveActions);
      viewport?.removeEventListener('focusin', syncActions);
      viewport?.removeEventListener('focusout', syncActions);
      viewport?.removeEventListener('instrument-actions-change', syncActions);
      cancelAnimationFrame(frame);
      cancelAnimationFrame(scrollFrame);
      reflow?.disconnect();
      if (table.tHead) releaseScroll(table.tHead);
      card?.style.removeProperty("--instrument-panel-width");
      mutation.disconnect();
      theme.disconnect();
      resize?.disconnect();
      container.removeEventListener("input", contentChanged);
      window.removeEventListener("scroll", onScroll, true);
      window.removeEventListener("resize", schedule);
    };
  }, [container]);
  return attach;
}
