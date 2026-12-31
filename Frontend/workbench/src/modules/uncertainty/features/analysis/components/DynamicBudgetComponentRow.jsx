import { groupDigits } from "../../../utils/digitGrouping";
import SymbolButton from "../../../components/common/SymbolButton";
import StackedToleranceSummary from "./StackedToleranceSummary";
import UncertaintyTypeMenu from "./UncertaintyTypeMenu";
import { isBudgetEditorScrollTarget } from "../../../utils/budgetEditorViewport";
import DynamicUncertaintyFields from "./DynamicUncertaintyFields";
import { FLUSH_EDITORS } from "../../../hooks/usePageExitRecovery";
import { readEditorDraft, saveEditorDraft, clearEditorDraft } from "../../../utils/editorRecovery";
import { budgetDragProps } from "../../../utils/instrumentBudgetComponents";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faArrowUp, faArrowDown, faExclamationTriangle } from "@fortawesome/free-solid-svg-icons";
import InlineMenuSelect from "../../../components/common/InlineMenuSelect";
import InlineSourceNameEditor from "../../../components/common/InlineSourceNameEditor";
import { unitSystem, getUnitDisplayLabel, resolveErrorDistribution } from "../../../utils/uncertaintyMath";
import { oldErrorDistributions } from "../utils/budgetUtils";
import { resolveDynamicComponent, dynamicMeasurementUnit, findDynamicTableRow, isEmptyDefinition } from "../../../utils/dynamicBudgetComponents";

const DISTRIBUTIONS = oldErrorDistributions.map(option => ({ value: option.value, label: option.label }));
const UNIT_OPTIONS = Object.keys(unitSystem.units).map(unit => ({ value: unit, label: getUnitDisplayLabel(unit) }));
const FallbackUnitSelect = props => <InlineMenuSelect {...props} options={UNIT_OPTIONS} width="max-content" />;
const isEditorPortal = target => target instanceof Element && Boolean(target.closest(".inline-unit-menu"));
const implicitUnits = (definition, point) => definition && ({ ...definition, measurementUnit: dynamicMeasurementUnit(definition, point), outputUnit: definition.outputUnit || point?.unit || "" });

// "Not Set" is enough while an entry is still blank. Anything else, such as no
// table row for this point or overlapping rows, is a problem to point out.
const isEntryProblem = (reason, definition) => Boolean(reason) && !isEmptyDefinition(definition) && !/^(Enter |Choose an error-limit distribution)/.test(reason);

export default function DynamicBudgetComponentRow({
  component, referencePoint, measurementPoint = referencePoint, showDof, onCommit, onRemove, onMoveUp, onMoveDown,
  onKindChange, readOnly = false,
  ToleranceEditorComponent,
  displayUncertainty = value => value,
  UnitSelectComponent = FallbackUnitSelect, autoEdit = false, onEditorOpened,
}) {
  const [dynamicModebarTarget, setDynamicModebarTarget] = useState(null);
  const draftKey = `dynamic:${component.id}`;
  const [recovered] = useState(() => readOnly ? null : readEditorDraft(draftKey));
  const savedDefinition = useMemo(() => implicitUnits(component.dynamicDefinition, referencePoint),
    [component.dynamicDefinition, referencePoint?.unit]);
  const [editedDraft, setDraft] = useState(() => recovered || savedDefinition);
  const draft = readOnly ? savedDefinition : editedDraft;
  const [editing, setEditing] = useState(!readOnly && (autoEdit || Boolean(recovered)));
  const [naming, setNaming] = useState(false);
  const [distributionEditing, setDistributionEditing] = useState(false);
  const editorActive = editing || naming || distributionEditing;
  const rowRef = useRef(null);
  const triggerRef = useRef(null);
  const draftRef = useRef(draft);
  const definitionRef = useRef(component.dynamicDefinition);
  const commitRef = useRef(onCommit);
  const dirty = useRef(Boolean(recovered));
  const pendingCommit = useRef(null);
  const variableCache = useRef(draft?.variables || {});
  definitionRef.current = component.dynamicDefinition;
  commitRef.current = onCommit;

  useEffect(() => {
    if (!readOnly && !editing && !naming) {
      // A SharePoint save may not have reached the parent yet. Do not replace
      // the just-committed table/equation with its older empty definition and
      // flash "Not Set" on collapse. Accept the next changed saved definition.
      if (pendingCommit.current && JSON.stringify(component.dynamicDefinition) === pendingCommit.current.previous) return;
      pendingCommit.current = null;
      draftRef.current = savedDefinition;
      setDraft(draftRef.current);
      variableCache.current = component.dynamicDefinition?.variables || {};
    }
  }, [component.dynamicDefinition, savedDefinition, readOnly, editing, naming]);

  const change = useCallback(patch => {
    if (readOnly) return;
    const next = { ...draftRef.current, ...patch };
    dirty.current = true;
    draftRef.current = next;
    setDraft(next);
    saveEditorDraft(draftKey, next);
  }, [draftKey, readOnly]);
  const finish = useCallback((cancel = false, keepCellEditors = false) => {
    if (!readOnly && cancel) {
      draftRef.current = definitionRef.current;
      setDraft(definitionRef.current);
      variableCache.current = definitionRef.current?.variables || {};
    } else if (!readOnly && dirty.current) {
      pendingCommit.current = { previous: JSON.stringify(definitionRef.current) };
      commitRef.current?.(draftRef.current);
    }
    if (!readOnly) clearEditorDraft(draftKey);
    dirty.current = false;
    setEditing(false);
    if (!keepCellEditors) {
      setNaming(false);
      setDistributionEditing(false);
    }
  }, [draftKey, readOnly]);

  useEffect(() => {
    if (!editorActive || readOnly) return;
    const flush = () => finish();
    window.addEventListener(FLUSH_EDITORS, flush);
    return () => window.removeEventListener(FLUSH_EDITORS, flush);
  }, [editorActive, readOnly, finish]);

  const focusEditor = useCallback(() => {
    requestAnimationFrame(() => {
      const definition = draftRef.current;
      if (definition?.kind !== "table") {
        rowRef.current?.querySelector('[aria-label="Uncertainty equation"], [aria-label="Low error limit equation"]')?.focus();
        return;
      }
      let index = 0;
      try { index = definition.rows.indexOf(findDynamicTableRow(definition, referencePoint)); } catch { /* Show incomplete entries for editing. */ }
      const column = definition.rows[index]?.point === "" ? 0 : 1;
      rowRef.current?.querySelector(`[data-dynamic-cell="${index}:${column}"]`)?.focus();
    });
  }, [referencePoint?.value, referencePoint?.unit]);

  const openedAutomatically = useRef(false);
  useEffect(() => {
    if (readOnly || !autoEdit) { openedAutomatically.current = false; return; }
    if (openedAutomatically.current) return;
    openedAutomatically.current = true;
    setEditing(true);
    onEditorOpened?.();
    focusEditor();
  }, [autoEdit, readOnly, onEditorOpened, focusEditor]);

  useEffect(() => {
    if (!editorActive) return;
    let pending;
    const outside = event => {
      if (rowRef.current?.contains(event.target) || isEditorPortal(event.target)) return;
      if (isBudgetEditorScrollTarget(event.target, rowRef.current)) return;
      if (event.target?.closest?.(".instrument-column-resize-handle")) return;
      // Let the destination receive its click before collapsing the row.
      clearTimeout(pending);
      pending = setTimeout(() => finish(), 0);
    };
    document.addEventListener("click", outside, true);
    document.addEventListener("focusin", outside, true);
    return () => {
      clearTimeout(pending);
      document.removeEventListener("click", outside, true);
      document.removeEventListener("focusin", outside, true);
    };
  }, [editorActive, finish]);

  if (!draft) return null;
  const preview = resolveDynamicComponent(component, draft, referencePoint || {}, measurementPoint || {});
  const displayedStd = displayUncertainty({ value: preview.value_native, unit: preview.unit_native });
  const kindLabel = draft.kind === "table" ? "Tabular" : "Equation";
  // Calculated instrument rows carry sourceTmdeId/master identity rather than
  // the persistent link used by explicitly added budget rows. Both display the
  // uncertainty-first label prepared by the budget, not the bare definition.
  const instrumentSource = component.tmdeBudgetSourceId != null || component.sourceTmdeId != null ||
    component.sourceTmdeMasterId != null || Boolean(component.tmdeIdentity);
  const sourceName = instrumentSource ? component.sourceDisplayName || component.name : draft.name;
  const distributionOption = DISTRIBUTIONS.find(option => Number(option.value) === Number(draft.distribution));
  const distributionValue = distributionOption?.value || String(draft.distribution || "");
  const distributionLabel = resolveErrorDistribution(draft.distribution)?.label || (Number(draft.distribution) > 0 ? `k=${draft.distribution}` : "Not Set");
  const changeDistribution = distribution => {
    // Choosing an error-limit distribution also makes the interpretation
    // explicit; a standard-uncertainty entry must not silently divide by k.
    change(distribution === "standard" ? { mode: "standard", distribution: "1" }
      : { mode: draftRef.current.mode === "standard" ? "tolerance" : draftRef.current.mode, distribution });
    if (!editing && !naming) {
      pendingCommit.current = { previous: JSON.stringify(definitionRef.current) };
      commitRef.current?.(draftRef.current);
      dirty.current = false;
    }
  };
  const openEditor = () => {
    setEditing(true);
    if (!readOnly) focusEditor();
  };
  return (
    <tr ref={rowRef} className={`budget-dynamic-row budget-inline-manual-row${editorActive ? ` is-editing is-editing-${editing ? "tolerance" : naming ? "name" : "distribution"}` : ""}${preview.pendingReason ? " has-warning" : ""}`}
      onClick={event => {
        // Match manual rows: cell whitespace is an edit target too. Explicit
        // controls (especially remove/reorder) retain their own behavior.
        if (editorActive || event.target.closest("button, input, select, textarea, .action-cell, .budget-order-controls")) return;
        const cell = event.target.closest("td")?.cellIndex;
        if (readOnly) { if (cell === 1) openEditor(); return; }
        if (cell === 0) setNaming(true);
        else if (cell === 2) setDistributionEditing(true);
        else openEditor();
      }}
      onKeyDown={event => {
        if (event.defaultPrevented || isEditorPortal(event.target)) return;
        const restoreTriggerFocus = () => requestAnimationFrame(() => {
          const trigger = naming ? rowRef.current?.querySelector('[aria-label="Edit error source name"]') : triggerRef.current;
          trigger?.focus({ preventScroll: true });
        });
        if (event.key === "Escape") {
          event.preventDefault(); event.stopPropagation(); finish(true);
          restoreTriggerFocus();
        } else if (event.key === "Enter" && ["INPUT", "TEXTAREA"].includes(event.target.tagName)) {
          event.preventDefault(); event.stopPropagation(); finish();
          restoreTriggerFocus();
        }
      }}>
      <td {...(!readOnly && budgetDragProps(component))} className={readOnly ? "budget-source-cell" : "budget-source-cell has-order-controls"}>
        {!readOnly && <div className="budget-order-controls">
          <button type="button" title="Move component up" aria-label="Move component up" onClick={onMoveUp}><FontAwesomeIcon icon={faArrowUp} /></button>
          <button type="button" title="Move component down" aria-label="Move component down" onClick={onMoveDown}><FontAwesomeIcon icon={faArrowDown} /></button>
        </div>}
        {/* Names wrap within their existing column; they never request the
            temporary column expansion used by multi-control limit editors. */}
        <div className={naming ? "dynamic-source-editor" : "dynamic-source-content"}>
        {readOnly ? <span className="inline-tolerance-summary dynamic-source-label">{sourceName || "Not Set"}</span> : naming ? (
          <InlineSourceNameEditor autoFocus className="budget-inline-input budget-inline-name dynamic-source-name" aria-label="Error source name" placeholder="Not Set" value={draft.name}
            onBlur={() => editing ? setNaming(false) : finish()}
            onFocus={() => { if (!editing) setNaming(true); }}
            onChange={event => { if (!editing) setNaming(true); change({ name: event.target.value }); }} />
        ) : <button type="button" className={`inline-tolerance-summary dynamic-source-label${sourceName ? "" : " is-empty"}`} aria-label="Edit error source name" onMouseDown={event => { event.preventDefault(); setNaming(true); }} onClick={() => setNaming(true)}>{sourceName || "Not Set"}</button>}
        </div>
      </td>
      <td className="dynamic-tolerance-cell budget-inline-tolerance-cell">
        {ToleranceEditorComponent ? <ToleranceEditorComponent
          tolerance={{ tmdeUncertaintyDefinition: draft }}
          activeRange={{ id: component.id, value: referencePoint?.value, max: referencePoint?.value, unit: referencePoint?.unit }}
          referencePoint={referencePoint} measurementPoint={measurementPoint} dynamicComponent={component}
          editable readOnly={readOnly} openRequested={editing} summaryOverride={preview.dynamicSummary || "Not Set"}
          // The shared editor dismisses when another cell receives focus.
          // Commit its draft without closing the newly opened name/distribution.
          onEditingChange={active => { if (active) setEditing(true); else if (editing) finish(false, true); }}
          onUncertaintyKindChange={!readOnly && onKindChange ? kind => {
            clearEditorDraft(draftKey); dirty.current = false;
            onKindChange(kind, draftRef.current);
          } : undefined}
          onCommit={(type, value) => {
            const definition = type === "__replace__" ? value.tmdeUncertaintyDefinition : type === "tmdeUncertaintyDefinition" ? value : null;
            if (definition) change(definition);
          }} /> : !editing ? (
          <button ref={triggerRef} type="button" className={`inline-tolerance-summary${preview.dynamicSummary ? "" : " is-empty"}`}
            title={preview.pendingReason || `${readOnly ? "Inspect" : "Edit"} ${kindLabel.toLowerCase()} uncertainty`} onClick={openEditor}>
            <StackedToleranceSummary text={preview.dynamicSummary || "Not Set"} />
          </button>
        ) : (
          <>
          {!readOnly && onKindChange && <div className="budget-uncertainty-type-toolbar"><span className="dynamic-symmetry-slot" ref={setDynamicModebarTarget} /><UncertaintyTypeMenu value={draft.kind} onChange={kind => {
            clearEditorDraft(draftKey); dirty.current = false;
            onKindChange(kind, draftRef.current);
          }}/></div>}
          <DynamicUncertaintyFields readOnly={readOnly} definition={draft} component={component} showPreview={draft.kind !== "table"}
            referencePoint={referencePoint} measurementPoint={measurementPoint}
            onChange={change} UnitSelectComponent={UnitSelectComponent} modebarTarget={dynamicModebarTarget} />
          </>
        )}
      </td>
      <td>{readOnly ? <span className="inline-tolerance-summary">{draft.mode === "standard" ? "Standard uncertainty (k=1)" : distributionLabel}</span> : distributionEditing ? <InlineMenuSelect
        autoOpen className="inline-distribution-select" ariaLabel="Error limit distribution"
        width="118px" menuWidth={240} showOptionMeta={false}
        getDisplayLabel={option => option?.label || "Not Set"}
        value={draft.mode === "standard" ? "standard" : distributionValue}
        options={[
          ...(draft.mode === "standard" ? [{value:"standard", label:"Standard uncertainty (k=1)"}] : []),
          ...(!distributionOption && Number(draft.distribution) > 0 ? [{value:distributionValue, label:distributionLabel}] : []),
          ...DISTRIBUTIONS,
        ]}
        onChange={value => {
          changeDistribution(value);
          setDistributionEditing(false);
          requestAnimationFrame(() => rowRef.current?.querySelector('[aria-label="Edit error limit distribution"]')?.focus({preventScroll:true}));
        }}
      /> : <button type="button" className={`inline-tolerance-summary${draft.distribution ? "" : " is-empty"}`} aria-label="Edit error limit distribution" onClick={() => setDistributionEditing(true)}>{draft.mode === "standard" ? "Standard uncertainty (k=1)" : distributionLabel}</button>}</td>
      <td className="budget-component-type">B</td>{showDof && <td>∞</td>}
      <td>{isEntryProblem(preview.pendingReason, draft) ? <span role="img" aria-label={preview.pendingReason} title={preview.pendingReason} className="budget-pending-uncertainty" style={{ color: "var(--status-warning, #b58100)" }}><FontAwesomeIcon icon={faExclamationTriangle} /></span> : <span className={displayedStd.value == null ? "inline-tolerance-summary is-empty budget-inline-not-set" : "budget-standard-uncertainty"} title={preview.pendingReason || undefined}>{displayedStd.value == null ? "Not Set" : `±${groupDigits(Number(displayedStd.value.toPrecision(6)))} ${getUnitDisplayLabel(displayedStd.unit)}`}</span>}</td>
      {!readOnly && <td className="action-cell"><SymbolButton type="button" title="Remove component from this budget" aria-label="Remove dynamic component" onClick={() => onRemove?.(component.id, component)} /></td>}
    </tr>
  );
}
