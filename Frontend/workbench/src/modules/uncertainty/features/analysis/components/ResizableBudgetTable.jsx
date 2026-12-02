import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { preserveTableTextSelection } from "../../../utils/tableTextSelection";
import { measureTableColumnWidths } from "../../../utils/measureTableColumnWidths";
import { measureDynamicTableEditorWidth } from "../../../utils/measureDynamicTableEditorWidth";
import { revealBudgetEditor } from "../../../utils/budgetEditorViewport";
import { resizeTableColumn } from "../../../utils/fillTrailingColumn";
import useTableSizeHistory, { TABLE_SIZE_RESET_EVENT } from "../../../hooks/useTableSizeHistory";

const STORAGE_PREFIX = "uncertalytics:budget-column-widths:v1:";
const CHANGE_EVENT = "uncert-size-budget-column";
const minimumWidth = (key) => key === "actions" ? 36 : 60;
// Read-only range summaries wrap within the authored source width. Only open
// editors need to expand their column temporarily to keep their controls usable.
const EDITORS = "[data-budget-editor], .budget-inline-tolerance-cell .inline-tolerance-editor";

function readWidths(key) {
  try {
    const value = JSON.parse(localStorage.getItem(key));
    return value && typeof value === "object" && !Array.isArray(value)
      ? Object.fromEntries(Object.entries(value).filter(([, width]) => Number.isFinite(width) && width > 0))
      : null;
  } catch {
    return null;
  }
}

// Let the browser size every column from its content until the user resizes it.
// Capture all rendered widths on the first drag so adjacent columns stay put.
export default function ResizableBudgetTable({ scope, columns, children }) {
  const storageKey = STORAGE_PREFIX + scope;
  const beginSizeEdit = useTableSizeHistory(storageKey);
  const tableRef = useRef(null);
  const dragCleanup = useRef(null);
  const [saved, setSaved] = useState(() => ({ key: storageKey, widths: readWidths(storageKey) }));
  const widths = saved.key === storageKey ? saved.widths : readWidths(storageKey);
  const fixed = Boolean(widths && columns.every(({ key }) => Number.isFinite(widths[key])));
  const [editorMinimums, setEditorMinimums] = useState({});
  // Preserve authored column widths in storage. The table may stretch to fill
  // its card; temporary editor minimums never overwrite the saved widths.
  const liveWidths = fixed ? Object.fromEntries(columns.map(({ key }) => [key, Math.max(widths[key], editorMinimums[key] || 0)])) : null;

  useLayoutEffect(() => {
    const table = tableRef.current;
    if (!table) return;
    const releaseTextSelection = preserveTableTextSelection(table);
    let activeEditors = new Map();
    let revealFrame = null;
    const revealPending = new Set();
    const measure = () => {
      const viewport = table.parentElement;
      if (viewport?.clientWidth) {
        const zoom = parseFloat(getComputedStyle(table).zoom) || 1;
        const minimum = `${viewport.clientWidth / zoom}px`;
        if (table.style.getPropertyValue("--budget-table-min-width") !== minimum) table.style.setProperty("--budget-table-min-width", minimum);
        const editorWidth = `${Math.max(320, Math.min(640, viewport.clientWidth / zoom - 28))}px`;
        if (table.style.getPropertyValue("--budget-editor-width") !== editorWidth) table.style.setProperty("--budget-editor-width", editorWidth);
      }
      const next = {};
      const currentEditors = new Map();
      table.querySelectorAll(EDITORS).forEach(editor => {
        const cell = editor.closest("td");
        if (!cell || cell.closest("table") !== table) return;
        // The shared tolerance editor contains its own data-budget-editor.
        // Measure the outer editor once, including its toolbar and padding.
        if (editor.parentElement.closest(EDITORS)?.closest("td") === cell) return;
        const kind = editor.querySelector('[data-dynamic-kind]')?.dataset.dynamicKind || editor.dataset.dynamicKind;
        if (kind) {
          currentEditors.set(editor, kind);
          if (activeEditors.get(editor) !== kind) revealPending.add(editor);
        }
        const style = getComputedStyle(cell);
        const key = editor.dataset.budgetEditor || "limit";
        const lookupWidth = measureDynamicTableEditorWidth(editor);
        if (lookupWidth !== null) {
          // A definite content width breaks the nested table's circular 100%
          // sizing in both automatic and user-resized budget columns.
          const value = `${lookupWidth}px`;
          if (editor.style.getPropertyValue("--budget-lookup-editor-width") !== value) editor.style.setProperty("--budget-lookup-editor-width", value);
        }
        const contentWidth = lookupWidth ?? Math.max(editor.offsetWidth, editor.scrollWidth);
        next[key] = Math.max(next[key] || 0, Math.ceil(contentWidth + parseFloat(style.paddingLeft || 0) + parseFloat(style.paddingRight || 0) + 2));
      });
      setEditorMinimums(previous => JSON.stringify(previous) === JSON.stringify(next) ? previous : next);
      activeEditors = currentEditors;
      if (revealPending.size && revealFrame === null) {
        revealFrame = requestAnimationFrame(() => {
          revealFrame = null;
          revealPending.forEach(editor => revealBudgetEditor(editor, table.parentElement));
          revealPending.clear();
        });
      }
    };
    const resize = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(measure);
    const observeEditors = () => {
      resize?.disconnect();
      if (table.parentElement) resize?.observe(table.parentElement);
      table.querySelectorAll(EDITORS).forEach(editor => resize?.observe(editor));
      measure();
    };
    observeEditors();
    let frame = null;
    const schedule = () => {
      if (frame !== null) return;
      frame = requestAnimationFrame(() => { frame = null; observeEditors(); });
    };
    const mutation = new MutationObserver(schedule);
    mutation.observe(table, { childList: true, characterData: true, subtree: true, attributes: true, attributeFilter: ["data-budget-editor", "data-dynamic-kind", "class", "style"] });
    const zoomMutation = new MutationObserver(measure);
    zoomMutation.observe(table, { attributes: true, attributeFilter: ["style"] });
    window.addEventListener("resize", measure);
    return () => { releaseTextSelection(); cancelAnimationFrame(frame); cancelAnimationFrame(revealFrame); resize?.disconnect(); mutation.disconnect(); zoomMutation.disconnect(); window.removeEventListener("resize", measure); };
  }, []);


  const saveWidths = (next) => {
    setSaved({ key: storageKey, widths: next });
    try {
      if (next) localStorage.setItem(storageKey, JSON.stringify(next));
      else localStorage.removeItem(storageKey);
    } catch { /* Resizing still works when storage is unavailable. */ }
    window.dispatchEvent(new CustomEvent(CHANGE_EVENT, { detail: { key: storageKey, widths: next } }));
  };

  useEffect(() => {
    const reset = event => {
      if (event.detail?.key && event.detail.key !== storageKey) return;
      dragCleanup.current?.();
      if (event.detail?.sizes) {
        setSaved({ key: storageKey, widths: readWidths(storageKey) });
        return;
      }
      // Clear hidden budget groups too, so the global reset is complete.
      try {
        Object.keys(localStorage).filter(key => key.startsWith(STORAGE_PREFIX)).forEach(key => localStorage.removeItem(key));
      } catch { /* Local state can always be reset. */ }
      setSaved({ key: storageKey, widths: null });
    };
    const sync = (event) => {
      if (event.detail?.key === storageKey) setSaved({ key: storageKey, widths: event.detail.widths });
    };
    window.addEventListener(TABLE_SIZE_RESET_EVENT, reset);
    window.addEventListener(CHANGE_EVENT, sync);
    return () => {
      dragCleanup.current?.();
      window.removeEventListener(TABLE_SIZE_RESET_EVENT, reset);
      window.removeEventListener(CHANGE_EVENT, sync);
    };
  }, [storageKey]);

  const snapshot = () => {
    const table = tableRef.current;
    const scale = table.offsetWidth ? table.getBoundingClientRect().width / table.offsetWidth : 1;
    const sizes = Object.fromEntries([...(table.tHead?.rows[0]?.cells || [])].map(th => [
      th.dataset.budgetColumn, th.getBoundingClientRect().width / (scale || 1),
    ]));
    return { scale: scale || 1, sizes };
  };
  const resizeColumn = (key, delta, sizes) => saveWidths(resizeTableColumn(fixed ? widths : null, sizes, key, delta, minimumWidth(key)));
  const fitColumn = key => {
    const finish = beginSizeEdit();
    // Expanded editors already have independent content minima. Including
    // their percentage-sized nested tables in the clone recreates the cycle.
    const measured = measureTableColumnWidths(tableRef.current, "budgetColumn", { exclude: EDITORS });
    const { sizes } = snapshot();
    resizeColumn(key, Math.max(measured[key] || sizes[key], editorMinimums[key] || 0) - sizes[key], sizes);
    finish();
  };
  const startResize = (event, key) => {
    if (event.button !== 0) return;
    event.preventDefault();
    dragCleanup.current?.();
    const commitSize = beginSizeEdit();
    const { scale, sizes } = snapshot();
    const start = event.clientX;
    const { cursor, userSelect } = document.body.style;
    document.body.style.cursor = "col-resize";
    document.body.style.userSelect = "none";
    const move = (e) => resizeColumn(key, (e.clientX - start) / scale, sizes);
    const finish = () => {
      document.removeEventListener("pointermove", move);
      document.removeEventListener("pointerup", finish);
      document.removeEventListener("pointercancel", finish);
      window.removeEventListener("blur", finish);
      document.body.style.cursor = cursor;
      document.body.style.userSelect = userSelect;
      dragCleanup.current = null;
      commitSize();
    };
    dragCleanup.current = finish;
    document.addEventListener("pointermove", move);
    document.addEventListener("pointerup", finish);
    document.addEventListener("pointercancel", finish);
    window.addEventListener("blur", finish);
  };

  return (
    <table
      ref={tableRef}
      className={`uncertainty-budget-table budget-resizable-table${fixed ? " has-custom-widths" : ""}`}
      style={fixed ? { width: columns.reduce((total, { key }) => total + liveWidths[key], 0) } : undefined}
    >
      {fixed && <colgroup>{columns.map(({ key }) => <col key={key} style={{ width: liveWidths[key] }} />)}</colgroup>}
      <thead><tr>{columns.map(({ key, label, accessibleLabel }) => (
        <th key={key} data-budget-column={key} aria-label={label || accessibleLabel} onDoubleClick={() => fitColumn(key)}>
          <span className="budget-resizable-header-content" title={label}>{label}</span>
          <button
            type="button"
            className="instrument-column-resize-handle budget-column-resize-handle"
            aria-label={`Resize ${label || accessibleLabel} column`}
            title={`Drag to resize ${label || accessibleLabel} column. Double-click to fit contents.`}
            onPointerDown={event => startResize(event, key)}
            onDoubleClick={event => { event.stopPropagation(); fitColumn(key); }}
            onKeyDown={event => {
              if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
                event.preventDefault();
                const finish = beginSizeEdit();
                const { sizes } = snapshot();
                // Spare card space can stretch the rendered column. Keyboard
                // steps edit its authored width so opposite steps cancel out.
                if (fixed) sizes[key] = widths[key];
                resizeColumn(key, event.key === "ArrowLeft" ? -12 : 12, sizes);
                finish();
              }
            }}
          />
        </th>
      ))}</tr></thead>
      {children}
    </table>
  );
}
