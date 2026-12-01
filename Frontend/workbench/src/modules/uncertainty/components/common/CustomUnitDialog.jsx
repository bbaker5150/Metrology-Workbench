import React, { Fragment, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faCheck, faCode, faDeleteLeft, faEye, faRotateLeft } from "@fortawesome/free-solid-svg-icons";
import katex from "katex";
import "katex/dist/katex.min.css";
import { unitSystem, parseCompoundUnit } from "../../utils/uncertaintyMath";
import { serializeUnitEquation, tokenizeUnitEquation, unitEquationToTex } from "../../utils/unitEquation";
import { useFloatingWindow } from "../../hooks/useFloatingWindow";
import { useSessionUnits } from "../../context/SessionUnitsContext";
import SymbolButton from "./SymbolButton";
import UnitPicker from "./UnitPicker";
import "./CustomUnitDialog.css";

const blankUnit = () => ({ kind: "unit", value: "" });
const endsFactor = token => token && (token.kind === "unit" && token.value || token.kind === "power" || token.kind === "number" || token.value === ")");

export default function CustomUnitDialog({ isOpen, onClose, onSelect }) {
  const [tokens, setTokens] = useState([blankUnit()]);
  const [cursor, setCursor] = useState(1);
  const [editing, setEditing] = useState(true);
  const [sourceMode, setSourceMode] = useState(false);
  const [source, setSource] = useState("");
  const dialogRef = useRef(null), sourceRef = useRef(null);
  const { customUnits } = useSessionUnits();
  const { position, handleMouseDown } = useFloatingWindow({ isOpen, defaultWidth: 600, defaultHeight: 260 });
  const expression = sourceMode ? source : serializeUnitEquation(tokens);
  const definition = parseCompoundUnit(expression);
  const complete = sourceMode || tokens.every(token => token.kind !== "unit" || token.value);
  const valid = Boolean(definition && complete);
  const choices = useMemo(() => [
    ...Object.keys(unitSystem.units).filter(unit => !unitSystem.units[unit].prefixKey && unitSystem.units[unit].prefixBase !== "dBm")
      .map(unit => ({ value: unit, label: unit, functionName: unitSystem.units[unit].quantity })),
    ...customUnits.map(unit => ({ value: unit, label: unit, functionName: "Custom units" })),
  ], [customUnits]);
  const preview = useMemo(() => {
    if (!valid) return "";
    try {
      const displayTokens = sourceMode ? tokenizeUnitEquation(source) : tokens;
      return katex.renderToString(unitEquationToTex(displayTokens), { displayMode: true, throwOnError: false, strict: false, trust: false });
    } catch { return ""; }
  }, [valid, tokens, sourceMode, source]);
  const reset = () => { setTokens([blankUnit()]); setCursor(1); setEditing(true); setSourceMode(false); setSource(""); };
  useEffect(() => {
    if (!isOpen) return;
    reset();
    requestAnimationFrame(() => dialogRef.current?.querySelector('.inline-unit-base-button')?.focus({ preventScroll: true }));
  }, [isOpen]);
  useEffect(() => {
    if (!isOpen) return undefined;
    const onEscape = event => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      const trigger = dialogRef.current?.querySelector('button[aria-haspopup="listbox"][aria-expanded="true"]');
      if (trigger) { trigger.click(); trigger.focus({ preventScroll: true }); return; }
      onClose();
    };
    window.addEventListener("keydown", onEscape, true);
    return () => window.removeEventListener("keydown", onEscape, true);
  }, [isOpen, onClose]);
  if (!isOpen) return null;

  const snap = () => {
    if (!valid) return;
    if (sourceMode) {
      const parsed = tokenizeUnitEquation(source);
      if (!parsed) return;
      setTokens(parsed); setCursor(parsed.length); setSourceMode(false);
    }
    setEditing(false);
  };
  const startSource = () => {
    setSource(expression); setSourceMode(true); setEditing(true);
    requestAnimationFrame(() => { sourceRef.current?.focus(); sourceRef.current?.select(); });
  };
  const insert = value => {
    setEditing(true);
    if (sourceMode) {
      const field = sourceRef.current;
      const start = field?.selectionStart ?? source.length, end = field?.selectionEnd ?? start;
      const text = value === "unit" ? "m" : value === "^" ? "^2" : value;
      setSource(previous => previous.slice(0, start) + text + previous.slice(end));
      requestAnimationFrame(() => { field?.focus(); field?.setSelectionRange(start + text.length, start + text.length); });
      return;
    }
    let at = Math.min(cursor, tokens.length);
    const next = [...tokens];
    let added;
    if (value === "(") {
      if (next[at - 1]?.kind === "unit" && !next[at - 1].value) next.splice(--at, 1);
      added = [...(endsFactor(next[at - 1]) ? [{ kind: "operator", value: "*" }] : []), { kind: "operator", value: "(" }, blankUnit(), { kind: "operator", value: ")" }];
      setCursor(at + added.length - 1);
    } else if (value === "unit") {
      added = [...(endsFactor(next[at - 1]) ? [{ kind: "operator", value: "*" }] : []), blankUnit()];
      setCursor(at + added.length);
    } else if (value === "^") {
      added = [{ kind: "power", value: "2" }]; setCursor(at + 1);
    } else {
      added = [{ kind: "operator", value }, ...(value === "*" || value === "/" ? [blankUnit()] : [])];
      setCursor(at + added.length);
    }
    next.splice(at, 0, ...added); setTokens(next);
  };
  const updateToken = (index, value) => {
    setTokens(current => current.map((token, i) => i === index ? { ...token, value } : token));
    setCursor(index + 1);
  };
  const removePrevious = () => {
    const at = Math.min(cursor, tokens.length);
    if (!at) return;
    const next = tokens.filter((_, index) => index !== at - 1);
    setTokens(next.length ? next : [blankUnit()]); setCursor(Math.max(0, at - 1));
  };
  const operators = [["*", "×", "Multiply"], ["/", "/", "Divide"], ["^", "xⁿ", "Power"], ["(", "( )", "Group units"]];
  return createPortal(
    <div ref={dialogRef} className="modal-content floating-window-content correlation-matrix-modal analysis-tool-dialog custom-unit-dialog"
      role="dialog" aria-modal="true" aria-label="Custom compound unit"
      style={{ position: "fixed", top: position.y, left: position.x, margin: 0, zIndex: 10020 }}
      onMouseDown={event => event.stopPropagation()} onBlur={event => event.stopPropagation()}>
      <div className="correlation-modal-toolbar" onMouseDown={event => { event.preventDefault(); handleMouseDown(event); }}>
        <span className="correlation-modal-title">Custom unit</span>
        <SymbolButton className="correlation-modal-icon-button" type="button" title="Close" aria-label="Close custom unit" onClick={onClose}
          onMouseDown={event => event.stopPropagation()} />
      </div>
      <div className="custom-unit-body">
        <span className="analysis-tool-label">Unit equation</span>
        {editing ? <div className="custom-unit-equation-edit" onBlur={event => {
          if (dialogRef.current?.contains(event.relatedTarget) || event.relatedTarget?.closest?.('.inline-unit-menu')) return;
          snap();
        }} onKeyDown={event => {
          if (event.key === "Enter" && !event.defaultPrevented && event.target.tagName === "INPUT" && !event.target.classList.contains('inline-unit-search') && !event.nativeEvent.isComposing && !event.ctrlKey && !event.altKey && !event.metaKey) {
            event.preventDefault(); event.stopPropagation(); snap();
          }
        }}>
          {sourceMode ? <input ref={sourceRef} className="analysis-tool-input custom-unit-expression" aria-label="Unit expression" maxLength={200}
            aria-invalid={Boolean(expression.trim() && !valid)} placeholder="ft/s^2*(lb/lbf)" value={source} onChange={event => setSource(event.target.value)} />
          : <div className="custom-unit-equation-fields" role="group" aria-label="Unit equation fields">
            {tokens.map((token, index) => <Fragment key={index}>
              <button type="button" className={`custom-unit-insertion-point${cursor === index ? ' is-current' : ''}`}
                aria-label={`Insert at position ${index + 1}`} onClick={() => setCursor(index)} tabIndex={-1} />
              {token.kind === "unit" ? <div className="custom-unit-term" onFocus={() => setCursor(index + 1)}>
                <UnitPicker value={token.value} options={choices} ariaLabel={`Equation unit ${index + 1}`} width="148px" controlLabels
                  onChange={value => updateToken(index, value)} />
              </div> : token.kind === "power" ? <input className="analysis-tool-input custom-unit-power" type="text" inputMode="numeric"
                aria-label={`Unit exponent ${index + 1}`} value={token.value} onChange={event => updateToken(index, event.target.value)} onFocus={() => setCursor(index + 1)} />
              : <button type="button" className="custom-unit-equation-operator" aria-label={`Select ${token.value} at position ${index + 1}`}
                onClick={() => setCursor(index + 1)}>{token.value === '*' ? '×' : token.value}</button>}
            </Fragment>)}
            <button type="button" className={`custom-unit-insertion-point${cursor === tokens.length ? ' is-current' : ''}`}
              aria-label={`Insert at position ${tokens.length + 1}`} onClick={() => setCursor(tokens.length)} tabIndex={-1} />
          </div>}
          <div className="custom-unit-tools" role="group" aria-label="Insert units and operators">
            <SymbolButton add className="correlation-modal-icon-button" title="Add unit" aria-label="Add unit" onClick={() => insert('unit')} />
            <span className="custom-unit-operators">{operators.map(([operator, label, title]) => <button key={operator} type="button"
              className="correlation-modal-icon-button" title={title} aria-label={title} onClick={() => insert(operator)}>{label}</button>)}</span>
            {!sourceMode && <button type="button" className="correlation-modal-icon-button" title="Remove previous term" aria-label="Remove previous term"
              disabled={!cursor} onClick={removePrevious}><FontAwesomeIcon icon={faDeleteLeft} /></button>}
            <button type="button" className="correlation-modal-icon-button custom-unit-source-action" title="Edit as text" aria-label="Edit as text"
              onClick={startSource}><FontAwesomeIcon icon={faCode} /></button>
            <button type="button" className="correlation-modal-icon-button" title="Preview equation" aria-label="Preview equation" disabled={!valid}
              onClick={snap}><FontAwesomeIcon icon={faEye} /></button>
          </div>
        </div> : <button type="button" className="custom-unit-equation-preview measurement-equation-preview" aria-label="Edit unit equation" title={expression}
          onClick={() => setEditing(true)}><span dangerouslySetInnerHTML={{ __html: preview }} /></button>}
        <div className="correlation-modal-actions custom-unit-actions">
          <span className="custom-unit-feedback" aria-live="polite">{expression.trim() && !valid ? "Complete the units and operators." : ""}</span>
          <button type="button" className="correlation-modal-icon-button" title="Clear expression" aria-label="Clear expression"
            disabled={!expression} onClick={reset}><FontAwesomeIcon icon={faRotateLeft} /></button>
          <button type="button" className="correlation-modal-icon-button is-primary" title="Use unit" aria-label="Use unit"
            disabled={!valid} onClick={() => onSelect(expression.trim())}><FontAwesomeIcon icon={faCheck} /></button>
        </div>
      </div>
    </div>, document.body,
  );
}
