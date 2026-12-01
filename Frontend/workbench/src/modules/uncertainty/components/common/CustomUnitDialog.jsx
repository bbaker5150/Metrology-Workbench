import React, { useEffect, useId, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import katex from "katex";
import "katex/dist/katex.min.css";
import { validateTypedUnitEquation } from "../../utils/unitEquation";
import { useFloatingWindow } from "../../hooks/useFloatingWindow";
import SymbolButton from "./SymbolButton";
import "./CustomUnitDialog.css";

export default function CustomUnitDialog({ isOpen, onClose, onSelect }) {
  const [expression, setExpression] = useState("");
  const [editing, setEditing] = useState(true);
  const inputRef = useRef(null), previewRef = useRef(null);
  const expressionRef = useRef("");
  const blurFrame = useRef(null);
  const fieldId = useId();
  const { position, handleMouseDown } = useFloatingWindow({ isOpen, defaultWidth: 520, defaultHeight: 220 });
  const validation = useMemo(() => validateTypedUnitEquation(expression), [expression]);
  const valid = validation.status === "ok";
  const markup = useMemo(() => {
    if (!valid) return null;
    try {
      return katex.renderToString(validation.tex, { displayMode: true, throwOnError: false, strict: false, trust: false });
    } catch { return null; }
  }, [valid, validation.tex]);

  useEffect(() => {
    if (!isOpen) return undefined;
    expressionRef.current = "";
    setExpression("");
    setEditing(true);
    const frame = requestAnimationFrame(() => inputRef.current?.focus({ preventScroll: true }));
    return () => { cancelAnimationFrame(frame); cancelAnimationFrame(blurFrame.current); };
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return undefined;
    const onEscape = event => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      onClose();
    };
    window.addEventListener("keydown", onEscape, true);
    return () => window.removeEventListener("keydown", onEscape, true);
  }, [isOpen, onClose]);

  const reopen = () => {
    cancelAnimationFrame(blurFrame.current);
    setEditing(true);
    requestAnimationFrame(() => inputRef.current?.focus({ preventScroll: true }));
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
        <label className="analysis-tool-label" htmlFor={fieldId}>Equation</label>
        <div className="custom-unit-equation-surface">
          {editing || !markup ? <input ref={inputRef} id={fieldId} type="text"
            className="analysis-tool-input custom-unit-expression" aria-label="Unit expression"
            placeholder="ft/s^2*(lb/lbf)" maxLength={200} autoComplete="off" spellCheck={false}
            value={expression} aria-invalid={validation.status === "invalid"}
            aria-describedby={validation.error ? fieldId + "-error" : undefined}
            onChange={event => { expressionRef.current = event.target.value; setExpression(event.target.value); }}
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
                requestAnimationFrame(() => previewRef.current?.focus({ preventScroll: true }));
              }
            }} /> : <button ref={previewRef} type="button"
              className="dynamic-equation-summary custom-unit-equation-preview" aria-label="Edit unit equation" title="Edit unit equation"
              onMouseDown={event => event.stopPropagation()}
              onClick={event => { event.stopPropagation(); reopen(); }}
              dangerouslySetInnerHTML={{ __html: markup }} />}
        </div>
        <div className="correlation-modal-actions custom-unit-actions">
          <span id={fieldId + "-error"} className="custom-unit-feedback" role="status" aria-live="polite">{validation.error}</span>
          <button type="button" className="custom-unit-apply" disabled={!valid}
            // Keep a tall preview from moving this button between press and
            // release. Keyboard navigation still previews normally on blur.
            onMouseDown={event => { if (event.button === 0) event.preventDefault(); }}
            onClick={useUnit}>Use unit</button>
        </div>
      </div>
    </div>, document.body,
  );
}
