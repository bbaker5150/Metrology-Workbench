import React, { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import katex from "katex";
import "katex/dist/katex.min.css";
import { replaceUnitEquationUnit, validateTypedUnitEquation } from "../../utils/unitEquation";
import { getUnitDisplayLabel, unitSystem } from "../../utils/uncertaintyMath";
import { useSessionUnits } from "../../context/SessionUnitsContext";
import { useFloatingWindow } from "../../hooks/useFloatingWindow";
import SymbolButton from "./SymbolButton";
import UnitPicker from "./UnitPicker";
import "./CustomUnitDialog.css";

export default function CustomUnitDialog({ isOpen, onClose, onSelect }) {
  const [expression, setExpression] = useState("");
  const [editing, setEditing] = useState(true);
  const [activeUnit, setActiveUnit] = useState(null);
  const [selectionError, setSelectionError] = useState(null);
  const inputRef = useRef(null), previewRef = useRef(null);
  const editButtonRef = useRef(null), applyRef = useRef(null);
  const expressionRef = useRef("");
  const replacementFocusRef = useRef(null);
  const blurFrame = useRef(null);
  const focusFrame = useRef(null);
  const fieldId = useId();
  const { customUnits } = useSessionUnits();
  const unitOptions = useMemo(() => !isOpen ? [] : [
    ...Object.entries(unitSystem.units).filter(([key, unit]) => key !== 'Units' && key !== 'dBm' && unit.prefixBase !== 'dBm')
      .map(([value, unit]) => ({ value, label: getUnitDisplayLabel(value), functionName: unit.quantity })),
    ...customUnits.map(value => ({ value, label: value, functionName: 'Custom units' })),
  ], [customUnits, isOpen]);
  const { position, handleMouseDown } = useFloatingWindow({ isOpen, defaultWidth: 520, defaultHeight: 220 });
  const validation = useMemo(() => validateTypedUnitEquation(expression), [expression]);
  const valid = validation.status === "ok";
  const markup = useMemo(() => {
    if (!valid) return null;
    try {
      return katex.renderToString(validation.interactiveTex, {
        displayMode: true, output: 'html', throwOnError: true, strict: false,
        // Only our parser-generated occurrence annotations are trusted.
        trust: context => context.command === '\\htmlData',
      });
    } catch { return null; }
  }, [valid, validation.interactiveTex]);
  // Keep the rendered terms mounted while opening their menu. Replacing the
  // HTML on that state change would detach the clicked element and its anchor.
  const previewHtml = useMemo(() => ({ __html: markup }), [markup]);

  useLayoutEffect(() => {
    if (editing || !markup) return;
    // KaTeX normally hides its visual HTML in favour of MathML. This preview
    // uses HTML only, with real keyboard controls on individual unit terms.
    previewRef.current?.querySelector('.katex-html')?.removeAttribute('aria-hidden');
    previewRef.current?.querySelectorAll('[data-unit-index]').forEach(element => {
      const unit = validation.units[Number(element.dataset.unitIndex)];
      if (!unit) return;
      element.setAttribute('role', 'button');
      element.setAttribute('tabindex', '0');
      element.setAttribute('aria-label', `Change unit ${unit.id + 1}: ${unit.label}`);
      element.setAttribute('aria-haspopup', 'listbox');
      element.setAttribute('aria-expanded', String(activeUnit?.id === unit.id));
      element.setAttribute('title', `Change ${unit.label}`);
    });
  }, [markup, editing, validation.units, activeUnit]);

  useEffect(() => {
    if (!isOpen) return undefined;
    expressionRef.current = "";
    setExpression("");
    setEditing(true);
    setActiveUnit(null);
    setSelectionError(null);
    const frame = requestAnimationFrame(() => inputRef.current?.focus({ preventScroll: true }));
    return () => { cancelAnimationFrame(frame); cancelAnimationFrame(blurFrame.current); cancelAnimationFrame(focusFrame.current); };
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return undefined;
    const onEscape = event => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      if (activeUnit) dismissUnit();
      else onClose();
    };
    window.addEventListener("keydown", onEscape, true);
    return () => window.removeEventListener("keydown", onEscape, true);
  }, [isOpen, onClose, activeUnit]);

  const focusLater = getTarget => {
    cancelAnimationFrame(focusFrame.current);
    focusFrame.current = requestAnimationFrame(() => getTarget()?.focus({ preventScroll: true }));
  };
  const focusUnit = id => focusLater(() => previewRef.current?.querySelector(`[data-unit-index="${id}"]`) || previewRef.current);
  const advanceUnit = (id, direction) => {
    const next = id + direction;
    if (next >= 0 && next < validation.units.length) focusUnit(next);
    else focusLater(() => direction > 0 ? applyRef.current : editButtonRef.current);
  };
  const dismissUnit = ({ restoreFocus = true, tabDirection = 0 } = {}) => {
    const id = replacementFocusRef.current ?? activeUnit?.id;
    replacementFocusRef.current = null;
    setActiveUnit(null);
    if (id !== undefined && tabDirection) advanceUnit(id, tabDirection);
    else if (id !== undefined && restoreFocus) focusUnit(id);
  };
  const chooseUnit = value => {
    const next = replaceUnitEquationUnit(expressionRef.current, activeUnit?.id, value);
    if (next === null) { setSelectionError('This unit cannot be used in the equation.'); return; }
    // Replacing an atom can merge it into a registered compound (ft/A → ft/s),
    // so return focus by source location rather than the old occurrence number.
    const start = validation.units[activeUnit.id]?.start;
    replacementFocusRef.current = validateTypedUnitEquation(next).units.find(unit => unit.end > start)?.id ?? null;
    expressionRef.current = next;
    setExpression(next);
    setSelectionError(null);
  };
  const openUnit = target => {
    const element = target.closest?.('[data-unit-index]');
    if (!element || !previewRef.current?.contains(element)) return false;
    // A rapid reopen must not let the previous menu's deferred focus return
    // steal focus from the newly opened search field.
    cancelAnimationFrame(focusFrame.current);
    const id = Number(element.dataset.unitIndex);
    if (activeUnit?.id === id) { dismissUnit(); return true; }
    replacementFocusRef.current = null;
    setActiveUnit({ id, anchorElement: element });
    return true;
  };

  const reopen = () => {
    cancelAnimationFrame(blurFrame.current);
    setActiveUnit(null);
    setEditing(true);
    focusLater(() => inputRef.current);
  };
  const useUnit = () => {
    // Save the current text, including a change made immediately before the
    // button press. The rendered preview never becomes a second source of data.
    const current = validateTypedUnitEquation(expressionRef.current);
    if (current.status === "ok") onSelect(current.expression);
  };
  if (!isOpen) return null;

  return createPortal(
    <div className="modal-content floating-window-content correlation-matrix-modal analysis-tool-dialog custom-unit-dialog"
      role="dialog" aria-modal="true" aria-label="Custom compound unit"
      style={{ position: "fixed", top: position.y, left: position.x, margin: 0, zIndex: 10020 }}
      onMouseDown={event => event.stopPropagation()} onBlur={event => event.stopPropagation()}>
      <div className="correlation-modal-toolbar" onMouseDown={event => { event.preventDefault(); handleMouseDown(event); }}>
        <span className="correlation-modal-title">Custom unit</span>
        <SymbolButton className="correlation-modal-icon-button" type="button" title="Close" aria-label="Close custom unit"
          onClick={onClose} onMouseDown={event => event.stopPropagation()} />
      </div>
      <div className="custom-unit-body">
        <div className="custom-unit-equation-heading">
          <label className="analysis-tool-label" htmlFor={editing ? fieldId : undefined}>Equation</label>
          {!editing && markup && <button ref={editButtonRef} type="button" className="custom-unit-edit" aria-label="Edit unit equation" onClick={reopen}>Edit equation</button>}
        </div>
        <div className="custom-unit-equation-surface">
          {editing || !markup ? <input ref={inputRef} id={fieldId} type="text"
            className="analysis-tool-input custom-unit-expression" aria-label="Unit expression"
            placeholder="ft/s^2*(lb/lbf)" maxLength={200} autoComplete="off" spellCheck={false}
            value={expression} aria-invalid={validation.status === "invalid"}
            aria-describedby={validation.error || selectionError ? fieldId + "-error" : undefined}
            onChange={event => { expressionRef.current = event.target.value; setExpression(event.target.value); setSelectionError(null); }}
            onFocus={() => cancelAnimationFrame(blurFrame.current)}
            onBlur={() => {
              // Match the additional-uncertainty editor: finish the pointer
              // interaction before replacing the field with its KaTeX view.
              cancelAnimationFrame(blurFrame.current);
              if (markup) blurFrame.current = requestAnimationFrame(() => {
                if (document.activeElement !== inputRef.current) setEditing(false);
              });
            }}
            onKeyDown={event => {
              if (event.key !== "Enter" || event.defaultPrevented || event.shiftKey || event.ctrlKey || event.metaKey || event.altKey || event.nativeEvent?.isComposing || event.keyCode === 229) return;
              event.preventDefault(); event.stopPropagation();
              if (markup) {
                cancelAnimationFrame(blurFrame.current);
                setEditing(false);
                focusLater(() => previewRef.current);
              }
            }} /> : <div ref={previewRef} role="group" tabIndex={0}
              className="custom-unit-equation-preview" aria-label="Unit equation" title="Choose a unit to change it, or click the equation background to edit"
              onMouseDown={event => event.stopPropagation()}
              onClick={event => { event.stopPropagation(); if (!openUnit(event.target)) reopen(); }}
              onKeyDown={event => {
                const unitElement = event.target.closest('[data-unit-index]');
                if (event.key === 'Tab' && unitElement) {
                  event.preventDefault(); event.stopPropagation();
                  advanceUnit(Number(unitElement.dataset.unitIndex), event.shiftKey ? -1 : 1);
                  return;
                }
                if (!['Enter', ' '].includes(event.key) || event.target.closest('.inline-unit-menu')) return;
                event.preventDefault(); event.stopPropagation();
                if (!openUnit(event.target)) reopen();
              }}
              dangerouslySetInnerHTML={previewHtml} />}
        </div>
        {activeUnit && <UnitPicker key={activeUnit.id} value={validation.units[activeUnit.id]?.value}
          options={unitOptions} ariaLabel={`Equation unit ${activeUnit.id + 1}`} anchorElement={activeUnit.anchorElement}
          onChange={chooseUnit} onDismiss={dismissUnit} />}
        <div className="correlation-modal-actions custom-unit-actions">
          <span id={fieldId + "-error"} className="custom-unit-feedback" role="status" aria-live="polite">{validation.error || selectionError}</span>
          <button ref={applyRef} type="button" className="custom-unit-apply" disabled={!valid}
            // Keep a tall preview from moving this button between press and
            // release. Keyboard navigation still previews normally on blur.
            onMouseDown={event => { if (event.button === 0) event.preventDefault(); }}
            onKeyDown={event => {
              if (event.key === 'Tab' && event.shiftKey && !editing && validation.units.length) {
                event.preventDefault(); event.stopPropagation();
                focusUnit(validation.units.length - 1);
              }
            }}
            onClick={useUnit}>Use unit</button>
        </div>
      </div>
    </div>, document.body,
  );
}
