import React, { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faCheck, faRotateLeft } from "@fortawesome/free-solid-svg-icons";
import { unitSystem, getUnitDisplayLabel, parseCompoundUnit } from "../../utils/uncertaintyMath";
import { useFloatingWindow } from "../../hooks/useFloatingWindow";
import SymbolButton from "./SymbolButton";
import InlineMenuSelect from "./InlineMenuSelect";
import "./CustomUnitDialog.css";

export default function CustomUnitDialog({ isOpen, onClose, onSelect }) {
  const [expression, setExpression] = useState("");
  const [selectedUnit, setSelectedUnit] = useState("ft");
  const inputRef = useRef(null);
  const { position, handleMouseDown } = useFloatingWindow({ isOpen, defaultWidth: 460, defaultHeight: 230 });
  useEffect(() => { if (isOpen) setExpression(""); }, [isOpen]);
  useEffect(() => {
    if (!isOpen) return undefined;
    const onEscape = event => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      // The range editor also handles Escape during document capture. Close
      // this nested selector first, before that handler can dismiss the range
      // (and its composer). Use its normal toggle so menu ownership stays in
      // InlineMenuSelect, then return focus to the same field.
      const trigger = inputRef.current?.closest('.custom-unit-dialog')?.querySelector('.custom-unit-picker button[aria-haspopup="listbox"]');
      if (trigger?.getAttribute('aria-expanded') === 'true') {
        trigger.click();
        trigger.focus({ preventScroll: true });
        return;
      }
      onClose();
    };
    window.addEventListener("keydown", onEscape, true);
    return () => window.removeEventListener("keydown", onEscape, true);
  }, [isOpen, onClose]);
  const choices = useMemo(() => Object.keys(unitSystem.units).filter(unit =>
    !unitSystem.units[unit].prefixKey && unit !== "dBm").sort((a, b) => a.localeCompare(b)), []);
  if (!isOpen) return null;
  const definition = parseCompoundUnit(expression);
  const append = value => {
    const field = inputRef.current;
    const start = field?.selectionStart ?? expression.length;
    const end = field?.selectionEnd ?? start;
    setExpression(current => current.slice(0, start) + value + current.slice(end));
    requestAnimationFrame(() => {
      field?.focus({ preventScroll: true });
      field?.setSelectionRange(start + value.length, start + value.length);
    });
  };
  const operators = [["*", "×", "Multiply"], ["/", "/", "Divide"], ["^", "xⁿ", "Power"], ["(", "(", "Open parenthesis"], [")", ")", "Close parenthesis"]];
  return createPortal(
    <div className="modal-content floating-window-content correlation-matrix-modal analysis-tool-dialog custom-unit-dialog"
      role="dialog" aria-modal="true" aria-label="Custom compound unit"
      style={{ position: "fixed", top: position.y, left: position.x, margin: 0, zIndex: 10020 }}
      onMouseDown={event => event.stopPropagation()}>
        <div className="correlation-modal-toolbar" onMouseDown={event => {
          // Dragging the nested tool must not blur and dismiss its range editor.
          event.preventDefault();
          handleMouseDown(event);
        }}>
          <span className="correlation-modal-title">Custom unit</span>
          <SymbolButton className="correlation-modal-icon-button" type="button" title="Close" aria-label="Close custom unit" onClick={onClose}
            onMouseDown={event => event.stopPropagation()} />
        </div>
        <div className="custom-unit-body">
          <label className="analysis-tool-label" htmlFor="compound-unit-expression">Expression</label>
          <input id="compound-unit-expression" ref={inputRef} className="analysis-tool-input custom-unit-expression" autoFocus
            aria-label="Unit expression" aria-invalid={Boolean(expression.trim() && !definition)}
            value={expression} placeholder="ft/s^2*(lb/lbf)" onChange={event => setExpression(event.target.value)} />
          <div className="custom-unit-tools" role="group" aria-label="Insert units and operators">
            <InlineMenuSelect className="custom-unit-picker" ariaLabel="Unit to insert" value={selectedUnit} onChange={setSelectedUnit}
              options={choices.map(unit => ({ value: unit, label: getUnitDisplayLabel(unit) }))}
              width="100%" menuWidth={240} showOptionMeta={false} />
            <SymbolButton add className="correlation-modal-icon-button" title="Insert unit" aria-label="Insert unit" onClick={() => append(selectedUnit)} />
            <span className="custom-unit-operators">
              {operators.map(([operator, label, title]) => <button key={operator} type="button"
                className="correlation-modal-icon-button" title={title} aria-label={title} onClick={() => append(operator)}>{label}</button>)}
            </span>
          </div>
          <div className="correlation-modal-actions custom-unit-actions">
            <span className="custom-unit-feedback" aria-live="polite">{expression.trim() && !definition ? "Check the units and operators." : ""}</span>
            <button type="button" className="correlation-modal-icon-button" title="Clear expression" aria-label="Clear expression"
              disabled={!expression} onClick={() => { setExpression(""); inputRef.current?.focus(); }}><FontAwesomeIcon icon={faRotateLeft} /></button>
            <button type="button" className="correlation-modal-icon-button is-primary" title="Use unit" aria-label="Use unit"
              disabled={!definition} onClick={() => onSelect(expression.trim())}><FontAwesomeIcon icon={faCheck} /></button>
          </div>
        </div>
    </div>, document.body,
  );
}
