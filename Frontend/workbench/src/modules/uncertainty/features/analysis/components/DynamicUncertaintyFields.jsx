import { BLANK } from "../../../utils/blankValue";
import SymbolButton from "../../../components/common/SymbolButton";
import { createPortal } from "react-dom";
import React, { useEffect, useMemo, useRef, useState } from "react";
import { v4 as uuid } from "uuid";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import {  faLink } from "@fortawesome/free-solid-svg-icons";
import GrowingNumericInput from "../../../components/common/GrowingNumericInput";
import { withoutDigitGroups } from "../../../utils/digitGrouping";
import { getUnitDisplayLabel } from "../../../utils/uncertaintyMath";
import { resolveDynamicComponent, validateBudgetEquation, dynamicMeasurementUnit, dynamicMeasurementValue, convertDynamicTablePoint, dynamicTablePointErrors, parseDynamicTablePoint } from "../../../utils/dynamicBudgetComponents";
import { parse } from "../../../utils/equationMath";
import { equationTexOptions } from "../../../utils/equationPresentation";
import katex from "katex";

function CompactEquationInput({ value, label, onChange, onAdvance, readOnly }) {
  // Reopening a saved equation starts with the same formatted view used after
  // editing. Empty or incomplete drafts still expose the input for completion.
  const [editing, setEditing] = useState(() => validateBudgetEquation(value).status !== "ok");
  const inputRef = useRef(null);
  const blurFrame = useRef(null);
  const focusOnMount = useRef(false);
  useEffect(() => () => cancelAnimationFrame(blurFrame.current), []);
  const markup = useMemo(() => {
    const validation = validateBudgetEquation(value);
    if (validation.status !== "ok") return null;
    // Display-style fractions keep numerator/denominator glyphs full-size even
    // inside the compact instrument and budget editor toolbars.
    try { return katex.renderToString(parse(validation.expression).toTex(equationTexOptions), { displayMode: true, throwOnError: false, strict: false, trust: false }); }
    catch { return null; }
  }, [value]);
  return editing || !markup ? <input ref={node => {
    inputRef.current = node;
    if (node && focusOnMount.current) { focusOnMount.current = false; node.focus(); }
  }} aria-label={label} placeholder="a * x + b" value={value} readOnly={readOnly}
    style={{ "--equation-input-width": `calc(${Math.max(12, value.length + 1)}ch + 12px)` }}
    aria-invalid={Boolean(value && !markup)} onChange={event => onChange(event.target.value)}
    // Let the clicked control receive its click before shrinking this input.
    onFocus={() => cancelAnimationFrame(blurFrame.current)}
    onBlur={() => {
      cancelAnimationFrame(blurFrame.current);
      if (markup) blurFrame.current = requestAnimationFrame(() => {
        if (document.activeElement !== inputRef.current) setEditing(false);
      });
    }}
    onKeyDown={event => {
      if (event.key !== "Enter" || !markup) return;
      event.preventDefault(); event.stopPropagation();
      setEditing(false); onAdvance();
    }} /> : <button type="button" className="dynamic-equation-summary" aria-label={`${readOnly ? "View" : "Edit"} ${label.toLowerCase()}`}
      onPointerDown={event => event.stopPropagation()}
      onMouseDown={event => event.stopPropagation()}
      onClick={event => {
        event.stopPropagation();
        cancelAnimationFrame(blurFrame.current);
        focusOnMount.current = true;
        setEditing(true);
      }}
      dangerouslySetInnerHTML={{ __html: markup }} />;
}

const emptyRow = () => ({ id: uuid(), point: "", values: {} });

function CollapsibleUnitControl({ value, label, onChange, UnitSelectComponent, readOnly }) {
  const [editing, setEditing] = useState(false);
  const rootRef = useRef(null);
  useEffect(() => {
    if (!editing) return;
    rootRef.current?.querySelector('button')?.focus();
    const outside = event => {
      if (rootRef.current?.contains(event.target) || event.target.closest?.('.inline-unit-menu, .inline-menu-popover')) return;
      setEditing(false);
    };
    document.addEventListener('pointerdown', outside, true);
    return () => document.removeEventListener('pointerdown', outside, true);
  }, [editing]);
  return <span ref={rootRef} className="dynamic-unit-control"
    onBlur={event => {
      if (event.relatedTarget && !rootRef.current?.contains(event.relatedTarget) && !event.relatedTarget.closest?.('.inline-unit-menu, .inline-menu-popover')) setEditing(false);
    }}
    onKeyDown={event => {
      if (event.key === 'Escape' && !event.target.closest?.('.inline-unit-menu, .inline-menu-popover')) {
        event.stopPropagation(); setEditing(false);
        requestAnimationFrame(() => rootRef.current?.querySelector('button')?.focus());
      }
    }}>
    {editing && !readOnly ? <UnitSelectComponent ariaLabel={label} value={value} onChange={onChange} compact width="max-content" />
      : <button type="button" className="dynamic-unit-summary" disabled={readOnly} aria-label={readOnly ? label : `Edit ${label.toLowerCase()}`} onClick={() => setEditing(true)}>{getUnitDisplayLabel(value) || 'Units'}</button>}
  </span>;
}

// Shared uncertainty-value editor. Distribution belongs to the surrounding table column.
export default function DynamicUncertaintyFields({
  definition: draft, component = {}, referencePoint, measurementPoint = referencePoint,
  onChange, UnitSelectComponent, showPreview = true, modebarTarget, readOnly = false,
}) {
  const rowRef = useRef(null);
  const draftRef = useRef(draft);
  draftRef.current = draft;
  const variableCache = useRef(draft?.variables || {});
  const [pointDraft, setPointDraft] = useState(null);
  const [tableUnitError, setTableUnitError] = useState(null);
  const change = patch => {
    if (readOnly) return;
    setTableUnitError(null);
    draftRef.current = { ...draftRef.current, ...patch };
    onChange(patch);
  };
  if (!draft) return null;
  const preview = resolveDynamicComponent({ ...component, dynamicOutputId: component.dynamicOutputId || draft.columns?.[0]?.id }, draft, referencePoint || {}, measurementPoint || {});
  const kindLabel = draft.kind === "table" ? "Tabular" : "Equation";
  const measurementUnit = draft.kind === "equation"
    ? dynamicMeasurementUnit(draft, referencePoint) || measurementPoint?.unit
    : (draft.measurementUnitExplicit ? draft.measurementUnit : referencePoint?.unit) || draft.measurementUnit;
  const linkedVariable = draft.pointVariable && Object.prototype.hasOwnProperty.call(draft.variables || {}, draft.pointVariable)
    ? draft.pointVariable : "";
  let boundValue = "Not Set";
  if (draft.kind === "equation" && linkedVariable) {
    try { boundValue = Number(dynamicMeasurementValue(measurementPoint, measurementUnit).toPrecision(14)); }
    catch { /* The live preview explains incomplete inputs. */ }
  }
  const displayPoint = value => {
    if (value === "" || value == null || measurementUnit === draft.measurementUnit) return value;
    try { return convertDynamicTablePoint(value, draft.measurementUnit, measurementUnit, true); } catch { return value; }
  };
  const pointValue = row => pointDraft?.definitionId === draft.id && pointDraft.rowId === row.id && pointDraft.unit === measurementUnit
    ? pointDraft.value : displayPoint(row.point);
  const pointErrors = draft.kind === "table" ? dynamicTablePointErrors(draft.rows) : [];
  const firstPointError = pointErrors.findIndex(Boolean);
  const unitChangeError = tableUnitError?.definitionId === draft.id && draft.kind === "table" ? tableUnitError.message : null;
  const previewError = unitChangeError || (firstPointError >= 0 ? `Row ${firstPointError + 1}: ${pointErrors[firstPointError]}` : preview.pendingReason);
  const displayColumns = draft.columns.filter(column => column.id === (component.dynamicOutputId || draft.columns[0]?.id));
  const cells = [{ label: "Test point", key: "point" }, ...displayColumns.flatMap(column =>
    (draft.mode === "limits" ? ["low", "high"] : ["value"]).map(key => ({ column: column.id, key, label: key === "low" ? "Low" : key === "high" ? "High" : "Uncertainty" })))];
  const columnWidths = cells.map(cell => `calc(${Math.max(1, ...(draft.rows || []).map(row => String(cell.key === "point" ? pointValue(row) : row.values?.[cell.column]?.[cell.key] ?? "").length))}ch + 8px)`);
  const setCell = (rows, index, cell, text) => {
    const row = rows[index], value = withoutDigitGroups(text);
    let point = value;
    if (cell.key === "point" && measurementUnit !== draft.measurementUnit) {
      try { point = convertDynamicTablePoint(value, measurementUnit, draft.measurementUnit); } catch { /* Validation remains visible. */ }
    }
    rows[index] = cell.key === "point" ? { ...row, point } : { ...row, values: { ...row.values, [cell.column]: { ...row.values?.[cell.column], [cell.key]: value } } };
  };
  const focusCell = (row, col = 0) => requestAnimationFrame(() => rowRef.current?.querySelector(`[data-dynamic-cell="${row}:${col}"]`)?.focus());
  const addRow = (nextIndex = draftRef.current.rows.length) => {
    const rows = [...draftRef.current.rows];
    rows.splice(nextIndex, 0, emptyRow());
    change({ rows });
    focusCell(nextIndex);
  };
  const updateEquation = (equation, key = "equation") => {
    const current = draftRef.current;
    const next = { ...current, [key]: equation };
    const results = (next.mode === "limits" ? [next.lowerEquation, next.upperEquation] : [next.equation]).map(value => validateBudgetEquation(value || ""));
    const result = { status: results.every(value => value.status === "empty") ? "empty" : results.some(value => value.status === "invalid") ? "invalid" : "ok", variables: [...new Set(results.flatMap(value => value.variables || []))] };
    variableCache.current = { ...variableCache.current, ...current.variables };
    if (result.status === "empty") { change({ [key]: equation, variables: {}, pointVariable: "" }); return; }
    if (result.status !== "ok") { change({ [key]: equation }); return; }
    change({
      [key]: equation,
      variables: Object.fromEntries(result.variables.map(symbol => [symbol, variableCache.current[symbol] || { name: "", value: "" }])),
      pointVariable: result.variables.includes(current.pointVariable) ? current.pointVariable : "",
    });
  };
  const changeSymmetry = asymmetric => {
    const current = draftRef.current;
    if (asymmetric === (current.mode === "limits")) return;
    const patch = { mode: asymmetric ? "limits" : "tolerance",
      ...(current.kind === "equation" && asymmetric ? {
        lowerEquation: current.lowerEquation ?? (current.equation ? `-(${current.equation})` : ""),
        upperEquation: current.upperEquation ?? current.equation,
      } : {}),
      rows: current.rows.map(row => ({ ...row, values: Object.fromEntries(Object.entries(row.values || {}).map(([id, values]) => [id, asymmetric
        ? { ...values, low: values.low ?? (values.value !== "" && values.value != null ? -Number(values.value) : ""), high: values.high ?? values.value ?? "" }
        : { ...values, value: values.low !== "" && values.high !== "" && values.low != null && values.high != null ? Math.max(Math.abs(Number(values.low)), Math.abs(Number(values.high))) : "" }])) })),
    };
    if (current.kind === "equation") {
      if (!asymmetric && !current.equation && current.lowerEquation && current.upperEquation) patch.equation = `max(abs(${current.lowerEquation}), abs(${current.upperEquation}))`;
      const next = { ...current, ...patch };
      const symbols = [...new Set((asymmetric ? [next.lowerEquation, next.upperEquation] : [next.equation]).flatMap(equation => validateBudgetEquation(equation || "").variables || []))];
      variableCache.current = { ...variableCache.current, ...current.variables };
      patch.variables = Object.fromEntries(symbols.map(symbol => [symbol, variableCache.current[symbol] || { name: "", value: "" }]));
      patch.pointVariable = symbols.includes(current.pointVariable) ? current.pointVariable : "";
    }
    change(patch);
  };
  const unitField = (key, label) => (
    <span className="dynamic-inline-field">
      <CollapsibleUnitControl label={label} readOnly={readOnly} value={key === "measurementUnit" ? measurementUnit : draft[key] || referencePoint?.unit} onChange={value => {
          if (key !== 'measurementUnit') { change({ [key]: value }); return; }
          if (draft.kind === "equation") { change({ measurementUnit: value, measurementUnitExplicit: true }); return; }
          let rows;
          try {
            rows = draftRef.current.rows.map((row, index) => {
              const bounds = parseDynamicTablePoint(row.point);
              if (bounds.error) throw Error(`Row ${index + 1}: ${bounds.error}`);
              return { ...row, point: convertDynamicTablePoint(row.point, draftRef.current.measurementUnit, value) };
            });
          } catch (error) {
            // Unit and coordinates form one edit. Retaining failed rows under
            // the new unit would silently change their physical meaning.
            setTableUnitError({ definitionId: draft.id, message: error.message });
            return;
          }
          setPointDraft(null);
          change({ measurementUnit: value, measurementUnitExplicit: true, rows });
        }} UnitSelectComponent={UnitSelectComponent} />
    </span>
  );
  const symmetryControl = (<div className="dynamic-budget-modebar">
              <div className="inline-tolerance-mini-toggle" role="group" aria-label="Error limit symmetry">
                <button type="button" disabled={readOnly} title="Symmetric tolerance" aria-pressed={draft.mode !== "limits"} className={draft.mode !== "limits" ? "is-active" : ""} onClick={() => changeSymmetry(false)}>±</button>
                <button type="button" disabled={readOnly} title="Asymmetric tolerance" aria-pressed={draft.mode === "limits"} className={draft.mode === "limits" ? "is-active" : ""} onClick={() => changeSymmetry(true)}>+/−</button>
              </div>
            </div>);
  const equationInputs = draft.kind === "equation" ? <div className="dynamic-equation-inputs">{(draft.mode === "limits" ? ["lowerEquation", "upperEquation"] : ["equation"]).map(key => <div className="dynamic-equation-entry" key={key}>
                <span>{key === "equation" ? "±" : key === "lowerEquation" ? "Low" : "High"}</span>
                <CompactEquationInput label={key === "equation" ? "Uncertainty equation" : key === "lowerEquation" ? "Low error limit equation" : "High error limit equation"} value={draft[key] || ""}
                  readOnly={readOnly} onChange={value => updateEquation(value, key)}
                  onAdvance={() => {
                    const next = Object.keys(draft.variables).find(symbol => symbol !== draft.pointVariable && draft.variables[symbol].value === "");
                    if (next) rowRef.current?.querySelector(`[data-dynamic-nominal="${next}"]`)?.focus();
                  }} />
              </div>)}</div> : null;
  return (<div ref={rowRef} className="dynamic-budget-editor" data-dynamic-kind={draft.kind} data-budget-editor="limit" role="group" aria-label={`${kindLabel} uncertainty editor`}>
            <div className="dynamic-budget-header">
            {modebarTarget ? createPortal(<>{symmetryControl}{equationInputs}</>, modebarTarget) : <>{symmetryControl}{equationInputs}</>}

            </div>
            {draft.kind === "table" ? <>
              <div className="dynamic-table-scroll"><table className="dynamic-input-table dynamic-lookup-table">
                <thead>
                <tr><th aria-label={`Point ${getUnitDisplayLabel(measurementUnit)}`.trim()} title="Enter a point or an inclusive range, such as 50 to 100."><span className="dynamic-column-heading">Point {unitField("measurementUnit", "Point unit")}</span></th>
                  {cells.slice(1).map(cell => {
                    const heading = cell.key === "value" ? "Uncertainty" : cell.key === "low" ? "Uncertainty (Low)" : "Uncertainty (High)";
                    const label = `${heading} ${getUnitDisplayLabel(draft.outputUnit)}`.trim();
                    return <th key={`${cell.column}:${cell.key}`} aria-label={label} title={label}><span className="dynamic-column-heading">{cell.key === "value" ? "Unc." : cell.key === "low" ? "Unc. Low" : "Unc. High"}{unitField("outputUnit", "Uncertainty unit")}</span></th>;
                  })}<th aria-label="Row actions" /></tr>
              </thead><tbody>
                {draft.rows.map((row, index) => <tr key={row.id}>
                  {cells.map((cell, col) => <td key={`${cell.column || "point"}:${cell.key}`}>
                    <span className="dynamic-cell-value">
                    {cell.key === "value" && <span aria-hidden="true">±</span>}
                    <GrowingNumericInput readOnly={readOnly} style={{ "--dynamic-column-width": columnWidths[col] }} inputMode={cell.key === "point" ? "text" : "decimal"} data-dynamic-cell={`${index}:${col}`} aria-label={`${cell.label} row ${index + 1}`}
                      aria-invalid={cell.key === "point" && Boolean(pointErrors[index])}
                      title={cell.key === "point" ? pointErrors[index] || "Enter a point or an inclusive range, such as 50 to 100." : undefined}
                      data-has-value={String(cell.key === "point" ? row.point ?? "" : row.values?.[cell.column]?.[cell.key] ?? "").trim() !== ""}
                      placeholder={BLANK} value={cell.key === "point" ? pointValue(row) : row.values?.[cell.column]?.[cell.key] ?? ""}
                      onFocus={() => { if (!readOnly && cell.key === "point") setPointDraft({ definitionId: draft.id, rowId: row.id, unit: measurementUnit, value: String(displayPoint(row.point) ?? "") }); }}
                      onBlur={() => { if (cell.key === "point") setPointDraft(null); }}
                      onChange={event => {
                        if (readOnly) return;
                        if (cell.key === "point") setPointDraft({ definitionId: draft.id, rowId: row.id, unit: measurementUnit, value: event.target.value });
                        const rows = [...draft.rows]; setCell(rows, index, cell, event.target.value); change({ rows });
                      }}
                      onPaste={event => {
                        if (readOnly) return;
                        const text = event.clipboardData.getData("text/plain");
                        if (!/[\t\n]/.test(text)) return;
                        event.preventDefault();
                        setPointDraft(null);
                        const matrix = text.replace(/\r?\n$/, "").split(/\r?\n/).slice(0, 1000).map(line => line.split("\t"));
                        const rows = [...draft.rows];
                        matrix.forEach((values, r) => {
                          while (rows.length <= index + r) rows.push(emptyRow());
                          values.slice(0, cells.length - col).forEach((value, c) => setCell(rows, index + r, cells[col + c], value));
                        });
                        change({ rows });
                      }}
                      onKeyDown={event => {
                        if (!readOnly && event.key === "Tab" && !event.shiftKey && index === draft.rows.length - 1 && col === cells.length - 1 && (row.point !== "" || event.currentTarget.value !== "")) {
                          event.preventDefault(); event.stopPropagation(); addRow();
                        } else if (["ArrowUp", "ArrowDown"].includes(event.key)) {
                          const next = index + (event.key === "ArrowUp" ? -1 : 1);
                          if (next >= 0 && next < draft.rows.length) { event.preventDefault(); focusCell(next, col); }
                        }
                      }} />
                    </span>
                  </td>)}
                  <td className="dynamic-row-action-cell">
                    <SymbolButton add type="button" disabled={readOnly} className="dynamic-inline-action dynamic-row-add" title="Add row below" aria-label={`Add table row after row ${index + 1}`}
                      onClick={() => addRow(index + 1)} />
                    <SymbolButton type="button" disabled={readOnly} className="dynamic-inline-action dynamic-row-remove" title="Remove row" aria-label={`Delete table row ${index + 1}`}
                      onClick={() => change({ rows: draft.rows.length === 1 ? [emptyRow()] : draft.rows.filter(r => r.id !== row.id) })} />
                  </td>
                </tr>)}
              </tbody></table></div>
            </> : <>

              {<div className="dynamic-table-scroll"><table className="dynamic-input-table dynamic-variable-table">
                <thead><tr><th>Variable</th><th>Description</th><th>Value</th></tr></thead>
                <tbody>{Object.entries(draft.variables).map(([symbol, variable]) => <tr key={symbol}>
                  <td className="dynamic-variable-symbol">{symbol}</td>
                  <td><input aria-label={`${symbol} name`} readOnly={readOnly} placeholder="Description" value={variable.name ?? ""}
                    data-has-value={String(variable.name ?? "").trim() !== ""}
                    onChange={event => change({ variables: { ...draft.variables, [symbol]: { ...variable, name: event.target.value } } })} /></td>
                  <td><div className="dynamic-variable-value">
                    {linkedVariable === symbol ? <span className="dynamic-bound-value">{boundValue} {unitField("measurementUnit", "Linked point unit")}</span> :
                      <GrowingNumericInput readOnly={readOnly} inputMode="decimal" placeholder="Value" data-dynamic-nominal={symbol} aria-label={`${symbol} nominal`} value={variable.value}
                        data-has-value={String(variable.value ?? "").trim() !== ""}
                        onChange={event => change({ variables: { ...draft.variables, [symbol]: { ...variable, value: event.target.value } } })} />}
                    {(!linkedVariable || linkedVariable === symbol) && <button type="button" disabled={readOnly} className="dynamic-inline-action dynamic-variable-binding" data-ui-toggle aria-pressed={linkedVariable === symbol}
                      aria-label={`Use test point for ${symbol}`} title={linkedVariable === symbol ? "Linked to this test point · click to enter a fixed value" : "Use this test point"}
                      onClick={() => change({ pointVariable: linkedVariable === symbol ? "" : symbol })}><FontAwesomeIcon icon={faLink} /></button>}
                  </div></td>
                </tr>)}</tbody>
              </table></div>}
              <div className="dynamic-equation-result-unit">Result unit {unitField("outputUnit", "Uncertainty unit")}</div>
            </>}
            {(showPreview || unitChangeError) && preview.pendingReason !== "This uncertainty column was removed from the shared table." && <div className="dynamic-editor-footer">
              <span className={`dynamic-editor-preview${previewError ? " is-pending" : ""}`} role="status">
                {previewError || <><span>This point</span> {preview.dynamicSummary}</>}
              </span>
            </div>}
          </div>);
}
