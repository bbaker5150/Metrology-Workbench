import SymbolButton from "../../../components/common/SymbolButton";
import GrowingNumericInput from "../../../components/common/GrowingNumericInput";
import React, { useState, useEffect, useMemo, useRef } from "react";
import ReactDOM from "react-dom";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faArrowLeft, faCheck, faLayerGroup, faRotateLeft } from "@fortawesome/free-solid-svg-icons";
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
const CorrelationMatrixModal = ({ isOpen, onClose, editorKey, components = EMPTY_GROUPS, correlations = EMPTY_MATRIX, sourceGroups = EMPTY_GROUPS, sourceCorrelations = EMPTY_MATRIX, onSave }) => {
  const [position, setPosition] = useState({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);
  const [dragOffset, setDragOffset] = useState({ x: 0, y: 0 });
  const [matrix, setMatrix] = useState({});
  const [sources, setSources] = useState({});
  const [sourcePair, setSourcePair] = useState(null);
  const [sourceError, setSourceError] = useState("");
  const [coefficientDrafts, setCoefficientDrafts] = useState({});
  const editingContext = useRef({ isOpen: false, editorKey: undefined });
  const matrixWidth = Math.min(720, Math.max(440, 220 + components.length * 110));
  const sourceWidth = 620;

  useEffect(() => {
    // Calculations can refresh the parent while this editor is open, including
    // fresh empty objects. Only opening it or changing points starts a draft.
    const initialize = isOpen && (!editingContext.current.isOpen || editingContext.current.editorKey !== editorKey);
    editingContext.current = { isOpen, editorKey };
    if (initialize) {
      setMatrix({ ...(correlations || {}) });
      setSources({ ...(sourceCorrelations || {}) });
      setSourcePair(null);
      setSourceError("");
      setCoefficientDrafts({});
      const width = typeof window === "undefined" ? matrixWidth : Math.min(matrixWidth, window.innerWidth * .95);
      const height = Math.min(480, 170 + components.length * 44);
      const x = typeof window !== "undefined" ? Math.max(0, (window.innerWidth - width) / 2) : 0;
      const y = typeof window !== "undefined" ? Math.max(0, (window.innerHeight - height) / 2) : 0;
      setPosition({ x, y });
    }
  }, [isOpen, editorKey, correlations, sourceCorrelations, matrixWidth, components.length]);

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

  const setCell = (idRow, idCol, value) => {
    const key = correlationKey(idRow, idCol);
    const leftGroup = sourceGroups.find(group => group.id === idRow), rightGroup = sourceGroups.find(group => group.id === idCol);
    if (leftGroup && rightGroup) {
      const sourcePrefix = `source:${sourceGroupPairKey(leftGroup, rightGroup)}:`;
      setCoefficientDrafts(previous => Object.fromEntries(Object.entries(previous).filter(([draftKey]) => !draftKey.startsWith(sourcePrefix))));
    }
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
      // Keep storage identity-clean: drop pairs that round back to zero.
      if (Math.abs(value) < 1e-9) delete next[key];
      else next[key] = value;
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
  const setSourceCell = (left, right, value) => {
    setSources(previous => ({ ...previous, [activePairKey]: { ...(previous[activePairKey] || {}), [sourcePairKey(left, right)]: value } }));
    setSourceError("");
  };
  const invalidCoefficientDraft = draft => Boolean(draft?.badInput) ||
    (draft?.text !== undefined && (!Number.isFinite(Number(draft.text)) || Math.abs(Number(draft.text)) > 1));
  const coefficientInput = (key, value, commit) => ({
    value: coefficientDrafts[key]?.text ?? value,
    "aria-invalid": invalidCoefficientDraft(coefficientDrafts[key]),
    onChange: event => {
      // Keep native numeric editing drafts (including the empty DOM value of
      // a lone minus) instead of replacing them with zero on each keystroke.
      const draft = { text: event.target.value, badInput: event.target.validity.badInput };
      setCoefficientDrafts(previous => ({ ...previous, [key]: draft }));
      setSourceError("");
      if (!invalidCoefficientDraft(draft)) commit(Number(draft.text));
    },
  });
  const navigateSources = pair => {
    const viewport = typeof window === "undefined" ? 1024 : window.innerWidth;
    const before = Math.min(sourcePair ? sourceWidth : matrixWidth, viewport * .95);
    const after = Math.min(pair ? sourceWidth : matrixWidth, viewport * .95);
    setPosition(previous => ({ ...previous, x: Math.max(0, Math.min(viewport - after, previous.x + (before - after) / 2)) }));
    setSourcePair(pair);
    if (pair) setCoefficientDrafts(previous => {
      const next = { ...previous };
      delete next[`input:${correlationKey(...pair)}`];
      return next;
    });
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

  const th = {
    padding: "6px 8px",
    fontSize: "0.8rem",
    color: "var(--text-color-muted)",
    fontWeight: 600,
    whiteSpace: "nowrap",
  };

  return ReactDOM.createPortal(
    <div
      className="modal-content floating-window-content correlation-matrix-modal analysis-tool-dialog"
      role="dialog"
      aria-modal="true"
      aria-label="Input correlation matrix"
      style={{
        maxWidth: "95vw",
        width: `${activeLeft && activeRight ? sourceWidth : matrixWidth}px`,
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
        <div className="correlation-toolbar-heading">
          {activeLeft && activeRight && <button
            type="button"
            className="correlation-modal-icon-button"
            title="Back to input correlations"
            aria-label="Back to input correlations"
            onMouseDown={event => event.stopPropagation()}
            onClick={() => navigateSources(null)}
          ><FontAwesomeIcon icon={faArrowLeft} /></button>}
          <span className="correlation-modal-title">{activeLeft && activeRight ? "Source correlations" : "Input correlations"}</span>
        </div>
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
        {activeLeft && activeRight ? (
          <div className="source-correlation-editor">
            <div className="correlation-source-context">
              <span>Input correlation</span>
              <output className="correlation-source-result" aria-label="Calculated input correlation" aria-live="polite"
                title="Input correlation calculated from the source pairs below">
                ρ = {(() => {
                  try { return sourcePairCorrelation(activeLeft, activeRight, activeSourceMatrix).toPrecision(6); }
                  catch { return "—"; }
                })()}
              </output>
            </div>
            <table className="correlation-matrix-table correlation-source-table" aria-label="Source pair correlations"><thead><tr>
              <th scope="col">{activeLeft.label}</th><th scope="col">{activeRight.label}</th>
              <th scope="col" title="0: independent · −1: fully opposed · +1: fully correlated">ρ</th>
            </tr></thead><tbody>
              {activeLeft.sources.flatMap(left => activeRight.sources.map(right => <tr key={sourcePairKey(left.id, right.id)}>
                <td>{left.label}</td><td>{right.label}</td><td><GrowingNumericInput type="number" min="-1" max="1" step="0.1"
                  className="analysis-tool-input correlation-coefficient-input" aria-label={`${left.label} and ${right.label} source correlation`}
                  {...coefficientInput(`source:${activePairKey}:${sourcePairKey(left.id, right.id)}`,
                    activeSourceMatrix[sourcePairKey(left.id, right.id)] ?? 0,
                    value => setSourceCell(left.id, right.id, value))} /></td>
              </tr>))}
            </tbody></table>
          </div>
        ) : components.length < 2 ? (
          <div className="form-section-info" style={{ color: "var(--text-color-muted)" }}>
            Add two inputs to set correlations.
          </div>
        ) : (
          <table className="correlation-matrix-table" aria-label="Input correlations">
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
                        <div className="correlation-coefficient-control">
                        <GrowingNumericInput
                          type="number"
                          step="0.1"
                          min="-1"
                          max="1"
                          {...coefficientInput(`input:${correlationKey(rowC.id, colC.id)}`, rho,
                            value => setCell(rowC.id, colC.id, value))}
                          className="analysis-tool-input correlation-coefficient-input"
                          aria-label={`Correlation between ${rowC.label} and ${colC.label}`}
                          title="0: independent · −1: fully opposed · +1: fully correlated"
                        />
                        {leftSources?.sources.length > 0 && rightSources?.sources.length > 0 && <button type="button"
                          className="correlation-modal-icon-button correlation-source-button"
                          title="Edit source correlations" aria-label={`Source correlations for ${rowC.label} and ${colC.label}`}
                          onClick={() => {
                            const key = sourceGroupPairKey(leftSources, rightSources);
                            setSources(previous => ({ ...previous, [key]: previous[key] || previous[correlationKey(rowC.id, colC.id)] || {} }));
                            navigateSources([rowC.id, colC.id]);
                          }}><FontAwesomeIcon icon={faLayerGroup} /></button>}
                        </div>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        )}

        {!sourcePair && reductionPairs.length > 0 && (
          <div className="correlation-modal-hint" style={{ marginTop: "10px" }}
            title="These correlations reduce combined uncertainty because the signed contributions oppose one another.">
            Reduced uncertainty: {reductionPairs.join(", ")}
          </div>
        )}

        <div className="correlation-modal-actions">
          <button
            type="button"
            onClick={() => {
              setMatrix({});
              setSources({});
              setCoefficientDrafts({});
              setSourceError("");
            }}
            title="Reset all correlations to zero (independent)"
            aria-label="Reset all correlations"
            className="correlation-modal-icon-button"
          >
            <FontAwesomeIcon icon={faRotateLeft} />
          </button>
          <button
            type="button"
            onClick={() => {
              if (Object.values(coefficientDrafts).some(invalidCoefficientDraft)) {
                setSourceError("Enter a correlation between -1 and +1.");
                return;
              }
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
        {(sourceError || validationError) && <p className="correlation-validation-error" role="alert">{sourceError || validationError}</p>}
      </div>
    </div>,
    document.body
  );
};

export default CorrelationMatrixModal;
