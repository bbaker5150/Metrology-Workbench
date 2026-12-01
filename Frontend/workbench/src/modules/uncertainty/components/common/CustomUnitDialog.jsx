import React, { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { unitSystem, getUnitDisplayLabel, parseCompoundUnit } from "../../utils/uncertaintyMath";
import SymbolButton from "./SymbolButton";

export default function CustomUnitDialog({ isOpen, onClose, onSelect }) {
  const [expression, setExpression] = useState("");
  const [selectedUnit, setSelectedUnit] = useState("ft");
  useEffect(() => { if (isOpen) setExpression(""); }, [isOpen]);
  const choices = useMemo(() => Object.keys(unitSystem.units).filter(unit =>
    !unitSystem.units[unit].prefixKey && unit !== "dBm").sort((a, b) => a.localeCompare(b)), []);
  if (!isOpen) return null;
  const definition = parseCompoundUnit(expression);
  const append = value => setExpression(current => current + value);
  return createPortal(
    <div className="modal-overlay custom-unit-dialog" style={{ zIndex: 10020 }} onMouseDown={event => event.stopPropagation()}>
      <div className="modal-content" role="dialog" aria-modal="true" aria-label="Custom compound unit" style={{ maxWidth: 520 }}>
        <div className="modal-header"><h3>Custom compound unit</h3><SymbolButton type="button" title="Close" aria-label="Close custom unit" onClick={onClose} /></div>
        <div className="modal-body">
          <p>Combine units using ×, /, powers and parentheses. This unit is saved with this session.</p>
          <label htmlFor="compound-unit-expression">Unit expression</label>
          <input id="compound-unit-expression" autoFocus value={expression} placeholder="ft/s^2*(lb/lbf)"
            onChange={event => setExpression(event.target.value)} style={{ width: "100%" }} />
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginTop: 12 }}>
            <select aria-label="Unit to insert" value={selectedUnit} onChange={event => setSelectedUnit(event.target.value)}>
              {choices.map(unit => <option key={unit} value={unit}>{getUnitDisplayLabel(unit)}</option>)}
            </select>
            <button type="button" onClick={() => append(selectedUnit)}>Insert unit</button>
            {["*", "/", "^", "(", ")"].map(operator => <button key={operator} type="button" aria-label={`Insert ${operator}`} onClick={() => append(operator)}>{operator === "*" ? "×" : operator}</button>)}
          </div>
          <p aria-live="polite" style={{ minHeight: "2em" }}>{definition
            ? `${definition.quantity.startsWith("Compound:") ? "Compound quantity" : definition.quantity} · SI scale ${Number(definition.to_si.toPrecision(8))}`
            : expression ? "Enter a valid combination of known units, with integer powers." : "Example: ft/s^2*(lb/lbf)"}</p>
        </div>
        <div className="modal-footer"><button type="button" onClick={onClose}>Cancel</button><button type="button" className="btn-primary" disabled={!definition} onClick={() => onSelect(expression.trim())}>Use unit</button></div>
      </div>
    </div>, document.body,
  );
}
