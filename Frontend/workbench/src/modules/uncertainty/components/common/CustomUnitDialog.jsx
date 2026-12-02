import React, { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import katex from "katex";
import "katex/dist/katex.min.css";
import { replaceUnitEquationUnit, validateTypedUnitEquation } from "../../utils/unitEquation";
import { getUnitDisplayLabel, unitSystem } from "../../utils/uncertaintyMath";
import { useSessionUnits } from "../../context/SessionUnitsContext";
import { useFloatingWindow } from "../../hooks/useFloatingWindow";
import SymbolButton from "./SymbolButton";
import UnitPicker from "./UnitPicker";
import UnitEquationSuggestions from './UnitEquationSuggestions';
import { getUnitEquationToken, replaceUnitEquationToken, suggestUnitEquationOptions } from '../../utils/unitEquationSuggestions';
import "./CustomUnitDialog.css";

export default function CustomUnitDialog({ isOpen, onClose, onSelect }) {
  const [expression, setExpression] = useState("");
  const [editing, setEditing] = useState(true);
  const [activeUnit, setActiveUnit] = useState(null);
  const [selectionError, setSelectionError] = useState(null);
  const [suggestionToken, setSuggestionToken] = useState(null);
  const [activeSuggestion, setActiveSuggestion] = useState(-1);
  const dismissedSuggestion = useRef(null), composing = useRef(false);
  const completionCaret = useRef(null);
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
    ...customUnits.map(value => ({ value, label: value, functionName: 'Custom unit' })),
  ], [customUnits, isOpen]);
  const suggestions = useMemo(() => suggestUnitEquationOptions(unitOptions, suggestionToken?.query || ''), [unitOptions, suggestionToken?.query]);
  const suggestionsOpen = editing && Boolean(suggestionToken) && suggestions.length > 0;
  const suggestionListId = fieldId + '-suggestions';
  const closeSuggestions = useCallback(() => {
    dismissedSuggestion.current = { value: expressionRef.current, start: inputRef.current?.selectionStart, end: inputRef.current?.selectionEnd };
    setSuggestionToken(null);
    setActiveSuggestion(-1);
  }, []);
  const updateSuggestions = (value, field) => {
    if (composing.current || !field) return;
    const start = field.selectionStart ?? value.length, end = field.selectionEnd ?? start;
    const dismissed = dismissedSuggestion.current;
    if (dismissed?.value === value && dismissed.start === start && dismissed.end === end) return;
    const token = getUnitEquationToken(value, start, end, unitOptions);
    if (token?.start !== suggestionToken?.start || token?.end !== suggestionToken?.end || token?.query !== suggestionToken?.query) setActiveSuggestion(-1);
    setSuggestionToken(token);
  };
  const { position, handleMouseDown } = useFloatingWindow({ isOpen, defaultWidth: 520, defaultHeight: 220 });
  const validation = useMemo(() => validateTypedUnitEquation(expression), [expression]);
  const valid = validation.status === "ok";
  const feedbackError = selectionError || (suggestionsOpen ? null : validation.error);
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
    if (completionCaret.current === null || !editing || !isOpen) return;
    const caret = completionCaret.current;
    completionCaret.current = null;
    // Restore the insertion point before paint, rather than allowing a queued
    // focus callback to override the user's next Tab, click, or keystroke.
    inputRef.current?.focus({ preventScroll: true });
    inputRef.current?.setSelectionRange(caret, caret);
  });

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
    setSuggestionToken(null);
    setActiveSuggestion(-1);
    dismissedSuggestion.current = null;
    composing.current = false;
    completionCaret.current = null;
    const frame = requestAnimationFrame(() => inputRef.current?.focus({ preventScroll: true }));
    return () => { cancelAnimationFrame(frame); cancelAnimationFrame(blurFrame.current); cancelAnimationFrame(focusFrame.current); };
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return undefined;
    const onEscape = event => {
      if (event.key !== "Escape") return;
      if (composing.current || event.isComposing || event.keyCode === 229) {
        // Let the IME cancel its composition without dismissing any app editor.
        event.stopPropagation();
        return;
      }
      event.preventDefault();
      event.stopPropagation();
      if (activeUnit) dismissUnit();
      else if (suggestionsOpen) closeSuggestions();
      else onClose();
    };
    window.addEventListener("keydown", onEscape, true);
    return () => window.removeEventListener("keydown", onEscape, true);
  }, [isOpen, onClose, activeUnit, suggestionsOpen, closeSuggestions]);

  const focusLater = getTarget => {
    cancelAnimationFrame(focusFrame.current);
    focusFrame.current = requestAnimationFrame(() => getTarget()?.focus({ preventScroll: true }));
  };
  const focusUnit = id => focusLater(() => previewRef.current?.querySelector(`[data-unit-index="${id}"]`) || previewRef.current);
  const chooseSuggestion = option => {
    const next = replaceUnitEquationToken(expressionRef.current, suggestionToken, option.value);
    if (!next) return;
    cancelAnimationFrame(blurFrame.current);
    cancelAnimationFrame(focusFrame.current);
    completionCaret.current = next.caret;
    expressionRef.current = next.expression;
    setExpression(next.expression);
    setSelectionError(null);
    dismissedSuggestion.current = { value: next.expression, start: next.caret, end: next.caret };
    setSuggestionToken(null);
    setActiveSuggestion(-1);
  };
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
    closeSuggestions();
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
      role="dialog" aria-modal="true" aria-label="Custom unit"
      style={{ position: "fixed", top: position.y, left: position.x, margin: 0, zIndex: 10020 }}
      onMouseDown={event => event.stopPropagation()} onBlur={event => event.stopPropagation()}>
      <div className="correlation-modal-toolbar" onMouseDown={event => { event.preventDefault(); handleMouseDown(event); }}>
        <span className="correlation-modal-title">Custom unit</span>
        {!editing && markup && <button ref={editButtonRef} type="button" className="custom-unit-edit" aria-label="Edit unit equation"
          onMouseDown={event => event.stopPropagation()} onClick={reopen}>Edit equation</button>}
        <SymbolButton className="correlation-modal-icon-button" type="button" title="Close" aria-label="Close custom unit"
          onClick={onClose} onMouseDown={event => event.stopPropagation()} />
      </div>
      <div className="custom-unit-body">
        <div className="custom-unit-equation-surface">
          {editing || !markup ? <input ref={inputRef} id={fieldId} type="text" role="combobox"
            className="analysis-tool-input custom-unit-expression" aria-label="Unit expression"
            placeholder="ft/s^2*(lb/lbf)" maxLength={200} autoComplete="off" spellCheck={false}
            value={expression} aria-invalid={validation.status === "invalid" && !suggestionsOpen}
            aria-autocomplete="list" aria-haspopup="listbox" aria-expanded={suggestionsOpen}
            aria-controls={suggestionsOpen ? suggestionListId : undefined}
            aria-activedescendant={suggestionsOpen && activeSuggestion >= 0 ? `${suggestionListId}-${activeSuggestion}` : undefined}
            aria-describedby={feedbackError ? fieldId + "-error" : undefined}
            onChange={event => {
              expressionRef.current = event.target.value; setExpression(event.target.value); setSelectionError(null);
              updateSuggestions(event.target.value, event.currentTarget);
            }}
            onSelect={event => updateSuggestions(event.currentTarget.value, event.currentTarget)}
            onCompositionStart={() => { composing.current = true; setSuggestionToken(null); setActiveSuggestion(-1); }}
            onCompositionEnd={event => { composing.current = false; updateSuggestions(event.currentTarget.value, event.currentTarget); }}
            onFocus={() => cancelAnimationFrame(blurFrame.current)}
            onBlur={event => {
              if (event.relatedTarget?.closest?.('.custom-unit-suggestions')) return;
              cancelAnimationFrame(focusFrame.current);
              completionCaret.current = null;
              closeSuggestions();
              // Match the additional-uncertainty editor: finish the pointer
              // interaction before replacing the field with its KaTeX view.
              cancelAnimationFrame(blurFrame.current);
              if (markup) blurFrame.current = requestAnimationFrame(() => {
                if (document.activeElement !== inputRef.current) setEditing(false);
              });
            }}
            onKeyDown={event => {
              if (composing.current || event.nativeEvent?.isComposing || event.keyCode === 229) return;
              if (suggestionsOpen && ['ArrowDown', 'ArrowUp'].includes(event.key) && !event.ctrlKey && !event.metaKey && !event.altKey) {
                event.preventDefault(); event.stopPropagation();
                setActiveSuggestion(previous => previous < 0 ? (event.key === 'ArrowDown' ? 0 : suggestions.length - 1)
                  : (previous + (event.key === 'ArrowDown' ? 1 : -1) + suggestions.length) % suggestions.length);
                return;
              }
              if (event.key === 'Tab') { closeSuggestions(); return; }
              if (event.key !== "Enter" || event.defaultPrevented || event.shiftKey || event.ctrlKey || event.metaKey || event.altKey || event.nativeEvent?.isComposing || event.keyCode === 229) return;
              event.preventDefault(); event.stopPropagation();
              if (suggestionsOpen && activeSuggestion >= 0) { chooseSuggestion(suggestions[activeSuggestion]); return; }
              closeSuggestions();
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
        {suggestionsOpen && <UnitEquationSuggestions anchorElement={inputRef.current} options={suggestions}
          activeIndex={activeSuggestion} listId={suggestionListId} onActiveChange={setActiveSuggestion}
          onChoose={chooseSuggestion} onDismiss={closeSuggestions} />}
        {activeUnit && <UnitPicker key={activeUnit.id} value={validation.units[activeUnit.id]?.value}
          options={unitOptions} ariaLabel={`Equation unit ${activeUnit.id + 1}`} anchorElement={activeUnit.anchorElement}
          onChange={chooseUnit} onDismiss={dismissUnit} />}
        <div className="correlation-modal-actions custom-unit-actions">
          <span id={fieldId + "-error"} className="custom-unit-feedback" role="status" aria-live="polite">{feedbackError}</span>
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
