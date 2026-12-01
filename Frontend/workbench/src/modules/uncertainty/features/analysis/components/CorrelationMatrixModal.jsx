import SymbolButton from "../../../components/common/SymbolButton";
import GrowingNumericInput from "../../../components/common/GrowingNumericInput";
import React, { useState, useEffect, useMemo } from "react";
import ReactDOM from "react-dom";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faCheck, faRotateLeft, } from "@fortawesome/free-solid-svg-icons";
import { correlationKey, getCorrelation } from "../../../utils/uncertaintyMath";
import { resolveSourceCorrelations, sourcePairCorrelation, sourcePairKey, sourceGroupPairKey } from "../../../utils/sourceCorrelations";
const EMPTY_MATRIX = {};
const EMPTY_GROUPS = [];

/**
 * Editor for the input correlation matrix of a derived test point.
 *
 * `components` is the ordered list of contributing budget items
 *   [{ id, label, signedContribution }]
 * where `id` is the stable identity used as the correlation key (variableType
 * for equation inputs, name for non-mapped manual components) and
 * `signedContribution` is its signed base-SI contribution (used only for the
 * informational sign-reduction note).
 *
 * Correlations are stored sparsely as { "<idA>|<idB>": rho } with sorted keys;
 * an empty map means independent inputs (RSS).
 */
const CorrelationMatrixModal = ({ isOpen, onClose, components = EMPTY_GROUPS, correlations = EMPTY_MATRIX, sourceGroups = EMPTY_GROUPS, sourceCorrelations = EMPTY_MATRIX, onSave }) => {
  const [position, setPosition] = useState({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);
  const [dragOffset, setDragOffset] = useState({ x: 0, y: 0 });
  const [matrix, setMatrix] = useState({});
  const [sources, setSources] = useState({});
  const [sourcePair, setSourcePair] = useState(null);
  const [sourceError, setSourceError] = useState("");

  useEffect(() => {
    if (isOpen) {
      setMatrix({ ...(correlations || {}) });
      setSources({ ...(sourceCorrelations || {}) });
      setSourcePair(null);
      setSourceError("");
      const width = 720;
      const height = 480;
      const x = typeof window !== "undefined" ? Math.max(0, (window.innerWidth - width) / 2) : 0;
      const y = typeof window !== "undefined" ? Math.max(0, (window.innerHeight - height) / 2) : 0;
      setPosition({ x, y });
    }
  }, [isOpen, correlations, sourceCorrelations]);

  const handleMouseDown = (e) => {
    setIsDragging(true);
    setDragOffset({ x: e.clientX - position.x, y: e.clientY - position.y });
  };

  useEffect(() => {
    const handleMouseMove = (e) => {
      if (isDragging) setPosition({ x: e.clientX - dragOffset.x, y: e.clientY - dragOffset.y });
    };
    const handleMouseUp = () => setIsDragging(false);
    if (isDragging) {
      document.addEventListener("mousemove", handleMouseMove);
      document.addEventListener("mouseup", handleMouseUp);
    }
    return () => {
      document.removeEventListener("mousemove", handleMouseMove);
      document.removeEventListener("mouseup", handleMouseUp);
    };
  }, [isDragging, dragOffset]);

  const setCell = (idRow, idCol, raw) => {
    const key = correlationKey(idRow, idCol);
    // An authored aggregate coefficient takes precedence over a former source
    // model for this pair; never silently overwrite the user's new coefficient.
    setSources(previous => {
      const next = { ...previous };
      const left = sourceGroups.find(group => group.id === idRow), right = sourceGroups.find(group => group.id === idCol);
      delete next[key];
      if (left && right) delete next[sourceGroupPairKey(left, right)];
      return next;
    });
    setMatrix((prev) => {
      const next = { ...prev };
      let n = parseFloat(raw);
      if (!Number.isFinite(n)) n = 0;
      n = Math.max(-1, Math.min(1, n));
      // Keep storage identity-clean: drop pairs that round back to zero.
      if (Math.abs(n) < 1e-9) delete next[key];
      else next[key] = n;
      return next;
    });
  };

  let displayedMatrix = matrix;
  let validationError = "";
  try { displayedMatrix = resolveSourceCorrelations(sourceGroups, sources, matrix); }
  catch (error) { validationError = error.message; }
  const activeLeft = sourceGroups.find(group => group.id === sourcePair?.[0]);
  const activeRight = sourceGroups.find(group => group.id === sourcePair?.[1]);
  const activePairKey = activeLeft && activeRight ? sourceGroupPairKey(activeLeft, activeRight) : "";
  const activeSourceMatrix = sources[activePairKey] || {};
  const setSourceCell = (left, right, raw) => {
    const value = raw === "" ? 0 : Number(raw);
    setSources(previous => ({ ...previous, [activePairKey]: { ...(previous[activePairKey] || {}), [sourcePairKey(left, right)]: value } }));
    setSourceError("");
  };

  // Informational: a positive correlation on inputs whose signed contributions
  // have opposite signs (or a negative correlation on same-sign) REDUCES u_c.
  const reductionPairs = useMemo(() => {
    const out = [];
    for (let i = 0; i < components.length; i++) {
      for (let j = i + 1; j < components.length; j++) {
        const rho = getCorrelation(displayedMatrix, components[i].id, components[j].id);
        if (rho === 0) continue;
        const ci = components[i].signedContribution;
        const cj = components[j].signedContribution;
        if (Number.isFinite(ci) && Number.isFinite(cj) && rho * ci * cj < 0) {
          out.push(`${components[i].label} ↔ ${components[j].label}`);
        }
      }
    }
    return out;
  }, [displayedMatrix, components]);

  if (!isOpen) return null;

  const cellInput = {
    width: "64px",
    padding: "4px 6px",
    background: "var(--input-bg, rgba(255,255,255,0.04))",
    color: "inherit",
    border: "1px solid var(--border-color)",
    borderRadius: "4px",
    textAlign: "center",
  };
  const th = {
    padding: "6px 8px",
    fontSize: "0.8rem",
    color: "var(--text-color-muted)",
    fontWeight: 600,
    whiteSpace: "nowrap",
  };

  return ReactDOM.createPortal(
    <div
      className="modal-content floating-window-content correlation-matrix-modal"
      role="dialog"
      aria-modal="true"
      aria-label="Input correlation matrix"
      style={{
        maxWidth: "95vw",
        width: "720px",
        display: "flex",
        flexDirection: "column",
        position: "fixed",
        top: position.y,
        left: position.x,
        margin: 0,
        zIndex: 9999,
        height: "auto",
        maxHeight: "90vh",
      }}
    >
      <div
        className="correlation-modal-toolbar"
        onMouseDown={handleMouseDown}
      >
        <span className="correlation-modal-title">Input correlations</span>
        <SymbolButton
          type="button"
          onClick={onClose}
          className="correlation-modal-icon-button"
          title="Close"
          aria-label="Close input correlations"
          onMouseDown={(event) => event.stopPropagation()}
         />
      </div>

      <div className="correlation-modal-body">
        <p className="correlation-modal-hint">
          Enter the lower triangle. Zero means independent; one means fully correlated.
        </p>
        {activeLeft && activeRight ? (
          <div className="source-correlation-editor">
            <button type="button" onClick={() => { setSourcePair(null); setSourceError(""); }}>Back to input correlations</button>
            <h4>{activeLeft.label} ↔ {activeRight.label}</h4>
            <p className="correlation-modal-hint">Correlate individual sources across these two inputs. Their covariance determines the input correlation; sources within each input remain independent.</p>
            <table className="correlation-matrix-table"><thead><tr><th>Source</th><th>Source</th><th>Correlation</th></tr></thead><tbody>
              {activeLeft.sources.flatMap(left => activeRight.sources.map(right => <tr key={sourcePairKey(left.id, right.id)}>
                <td>{left.label}</td><td>{right.label}</td><td><GrowingNumericInput type="number" min="-1" max="1" step="0.1"
                  aria-label={`${left.label} and ${right.label} source correlation`} style={cellInput}
                  value={activeSourceMatrix[sourcePairKey(left.id, right.id)] ?? 0}
                  onChange={event => setSourceCell(left.id, right.id, event.target.value)} /></td>
              </tr>))}
            </tbody></table>
            <p aria-live="polite">{(() => {
              try { return `Calculated input correlation: ${sourcePairCorrelation(activeLeft, activeRight, activeSourceMatrix).toPrecision(6)}`; }
              catch (error) { return error.message; }
            })()}</p>
          </div>
        ) : components.length < 2 ? (
          <div className="form-section-info" style={{ color: "var(--text-color-muted)" }}>
            At least two budget components are required to set correlations.
          </div>
        ) : (
          <table className="correlation-matrix-table">
            <thead>
              <tr>
                <th style={th}></th>
                {components.map((c) => (
                  <th key={c.id} style={th} title={c.label}>
                    {c.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {components.map((rowC, rIdx) => (
                <tr key={rowC.id}>
                  <th style={{ ...th, textAlign: "right" }} title={rowC.label}>
                    {rowC.label}
                  </th>
                  {components.map((colC, cIdx) => {
                    if (cIdx === rIdx) {
                      return (
                        <td key={colC.id} style={{ padding: "4px", textAlign: "center", color: "var(--text-color-muted)" }}>
                          1.00
                        </td>
                      );
                    }
                    if (cIdx > rIdx) {
                      // Upper triangle: mirror, read-only display.
                      const rho = getCorrelation(displayedMatrix, rowC.id, colC.id);
                      return (
                        <td key={colC.id} style={{ padding: "4px", textAlign: "center", color: "var(--text-color-faint, #6b7280)" }}>
                          {rho ? rho.toFixed(2) : "0.00"}
                        </td>
                      );
                    }
                    // Lower triangle: editable.
                    const rho = getCorrelation(displayedMatrix, rowC.id, colC.id);
                    const leftSources = sourceGroups.find(group => group.id === rowC.id);
                    const rightSources = sourceGroups.find(group => group.id === colC.id);
                    return (
                      <td key={colC.id} style={{ padding: "4px", textAlign: "center" }}>
                        <GrowingNumericInput
                          type="number"
                          step="0.1"
                          min="-1"
                          max="1"
                          value={rho}
                          onChange={(e) => setCell(rowC.id, colC.id, e.target.value)}
                          style={cellInput}
                        />
                        {leftSources?.sources.length > 0 && rightSources?.sources.length > 0 && <button type="button"
                          title="Edit source correlations" aria-label={`Source correlations for ${rowC.label} and ${colC.label}`}
                          onClick={() => {
                            const key = sourceGroupPairKey(leftSources, rightSources);
                            setSources(previous => ({ ...previous, [key]: previous[key] || previous[correlationKey(rowC.id, colC.id)] || {} }));
                            setSourcePair([rowC.id, colC.id]);
                          }}>Sources</button>}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        )}

        {!sourcePair && reductionPairs.length > 0 && (
          <div className="form-section-info" style={{ marginTop: "14px", fontSize: "0.85rem", color: "var(--text-color-muted)" }}>
            Note: the correlation on {reductionPairs.join(", ")} <em>reduces</em> the combined uncertainty
            (the inputs have opposing sensitivities). This is valid but uncommon — double-check it is intended.
          </div>
        )}

        <div className="correlation-modal-actions">
          <button
            type="button"
            onClick={() => onSave({}, {})}
            title="Reset all correlations to zero (independent)"
            aria-label="Reset all correlations"
            className="correlation-modal-icon-button"
          >
            <FontAwesomeIcon icon={faRotateLeft} />
          </button>
          <button
            type="button"
            onClick={() => {
              try { onSave(resolveSourceCorrelations(sourceGroups, sources, matrix), sources); }
              catch (error) { setSourceError(error.message); }
            }}
            title="Apply correlations"
            aria-label="Apply correlations"
            className="correlation-modal-icon-button is-primary"
          >
            <FontAwesomeIcon icon={faCheck} />
          </button>
        </div>
        {(sourceError || validationError) && <p role="alert">{sourceError || validationError}</p>}
      </div>
    </div>,
    document.body
  );
};

export default CorrelationMatrixModal;
