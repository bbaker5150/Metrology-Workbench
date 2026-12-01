import SymbolButton from "../../../components/common/SymbolButton";
import GrowingNumericInput from "../../../components/common/GrowingNumericInput";
import React, { useEffect, useMemo, useRef, useState } from "react";
import ReactDOM from "react-dom";
import BuilderUnitSelect from "../../instruments/components/BuilderUnitSelect";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import {
  faCheck,
  faRotateLeft,
} from "@fortawesome/free-solid-svg-icons";
import {
  getUnitDisplayLabel,
  unitCategories,
  unitSystem,
} from "../../../utils/uncertaintyMath";
import { useFloatingWindow } from "../../../hooks/useFloatingWindow";

const getCategorizedUnitOptions = (allUnits, referenceUnit) => {
  const options = [];
  const usedUnits = new Set();

  if (referenceUnit && allUnits.includes(referenceUnit)) {
    let referenceCategory = "Suggested";
    for (const [category, units] of Object.entries(unitCategories)) {
      if (units.includes(referenceUnit)) {
        referenceCategory = category;
        break;
      }
    }
    const categoryUnits = unitCategories[referenceCategory] || [referenceUnit];
    options.push({
      label: referenceCategory,
      options: categoryUnits
        .filter((unit) => allUnits.includes(unit))
        .map((unit) => {
          usedUnits.add(unit);
          return { value: unit, label: getUnitDisplayLabel(unit) };
        }),
    });
  }

  Object.entries(unitCategories).forEach(([label, units]) => {
    if (options.some((option) => option.label === label)) return;
    const groupOptions = units
      .filter((unit) => allUnits.includes(unit) && !usedUnits.has(unit))
      .map((unit) => {
        usedUnits.add(unit);
        return { value: unit, label: getUnitDisplayLabel(unit) };
      });
    if (groupOptions.length > 0) options.push({ label, options: groupOptions });
  });

  const otherOptions = allUnits
    .filter(
      (unit) =>
        !usedUnits.has(unit) && !["%", "ppm", "dB", "ppb"].includes(unit),
    )
    .map((unit) => ({ value: unit, label: getUnitDisplayLabel(unit) }));
  if (otherOptions.length > 0) {
    options.push({ label: "Other", options: otherOptions });
  }
  return options;
};

export const calculateRepeatabilityStats = (values = []) => {
  if (values.length < 2) return { mean: values[0] || 0, stdDev: 0, dof: 0 };
  const mean = values.reduce((sum, value) => sum + value, 0) / values.length;
  const variance =
    values.reduce((sum, value) => sum + (value - mean) ** 2, 0) /
    (values.length - 1);
  return { mean, stdDev: Math.sqrt(variance), dof: values.length - 1 };
};

const formatStat = (value, digits = 6) => {
  const numeric = Number(value);
  return Number.isFinite(numeric) ? String(Number(numeric.toPrecision(digits))) : "—";
};

const RepeatabilityModal = ({
  isOpen,
  onClose,
  onSave,
  uutNominal,
  existingData,
}) => {
  const [readings, setReadings] = useState([]);
  const [currentInput, setCurrentInput] = useState("");
  const [selectedUnit, setSelectedUnit] = useState(uutNominal?.unit || "");
  const [samplesPerObservation, setSamplesPerObservation] = useState(1);
  const inputRef = useRef(null);
  const { position, handleMouseDown } = useFloatingWindow({
    isOpen,
    defaultWidth: 640,
    defaultHeight: 430,
  });

  useEffect(() => {
    if (!isOpen) return;
    setCurrentInput("");
    setSamplesPerObservation(existingData?.savedInputs?.samplesPerObservation ?? 1);
    if (existingData?.savedInputs) {
      setReadings(existingData.savedInputs.readings || []);
      setSelectedUnit(existingData.savedInputs.unit ?? uutNominal?.unit ?? "");
    } else {
      setReadings([]);
      setCurrentInput("");
      setSelectedUnit(uutNominal?.unit || "");
    }
  }, [isOpen, existingData, uutNominal]);

  useEffect(() => {
    if (isOpen) inputRef.current?.focus();
  }, [isOpen]);

  const allUnits = useMemo(() => Object.keys(unitSystem.units), []);
  const unitOptions = useMemo(
    () =>
      getCategorizedUnitOptions(
        allUnits,
        uutNominal?.unit || selectedUnit,
      ),
    [allUnits, uutNominal?.unit, selectedUnit],
  );
  const stats = useMemo(() => calculateRepeatabilityStats(readings), [readings]);
  const sampleCount = Number(samplesPerObservation);
  const validSampleCount = Number.isSafeInteger(sampleCount) && sampleCount >= 1;
  const standardUncertainty = validSampleCount
    ? stats.stdDev / Math.sqrt(sampleCount)
    : null;
  const range = readings.length
    ? Math.max(...readings) - Math.min(...readings)
    : null;

  const addReading = () => {
    if (!currentInput.trim()) return;
    const value = Number(currentInput);
    if (!Number.isFinite(value)) return;
    setReadings((current) => [...current, value]);
    setCurrentInput("");
    inputRef.current?.focus();
  };

  const save = () => {
    if (!validSampleCount) return;
    onSave({
      stdDev: stats.stdDev,
      standardUncertainty,
      samplesPerObservation: sampleCount,
      mean: stats.mean,
      dof: stats.dof,
      unit: selectedUnit,
      count: readings.length,
      readings,
    });
    onClose();
  };

  if (!isOpen) return null;

  return ReactDOM.createPortal(
    <div
      className="modal-content floating-window-content correlation-matrix-modal repeatability-modal analysis-tool-dialog"
      role="dialog"
      aria-modal="true"
      aria-label="Repeatability"
      style={{
        width: "640px",
        maxWidth: "95vw",
        maxHeight: "90vh",
        position: "fixed",
        top: position.y,
        left: position.x,
        margin: 0,
        zIndex: 9999,
      }}
    >
      <div className="correlation-modal-toolbar" onMouseDown={handleMouseDown}>
        <span className="correlation-modal-title">Repeatability</span>
        <SymbolButton
          type="button"
          className="correlation-modal-icon-button"
          title="Close"
          aria-label="Close repeatability"
          onClick={onClose}
          onMouseDown={(event) => event.stopPropagation()}
         />
      </div>

      <div className="repeatability-modal-body">
        <div className="repeatability-workspace">
          <section className="repeatability-readings-panel" aria-label="Measurement readings">
            <div className="repeatability-input-row repeatability-entry-fields">
              <label className="repeatability-field" htmlFor="repeatability-reading">
                <span className="repeatability-input-label analysis-tool-label">Measurement</span>
                <GrowingNumericInput
                  id="repeatability-reading"
                  ref={inputRef}
                  type="number"
                  step="any"
                  className="analysis-tool-input"
                  value={currentInput}
                  onChange={(event) => setCurrentInput(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter") {
                      event.preventDefault();
                      addReading();
                    }
                  }}
                  placeholder="10.001"
                />
              </label>
              <div className="repeatability-unit-select repeatability-field">
                <span className="repeatability-input-label analysis-tool-label">Unit</span>
                <BuilderUnitSelect
                  value={selectedUnit}
                  onChange={setSelectedUnit}
                  options={unitOptions}
                  ariaLabel="Repeatability unit"
                  width="100%"
                />
              </div>
              <SymbolButton add
                type="button"
                className="correlation-modal-icon-button is-primary"
                title="Add measurement"
                aria-label="Add measurement"
                onClick={addReading}
               />
            </div>

            <div className="repeatability-readings-heading">
              <span>Readings <span className="repeatability-reading-count" aria-label={`${readings.length} measurement${readings.length === 1 ? "" : "s"}`}>{readings.length}</span></span>
              <button type="button" className="correlation-modal-icon-button repeatability-clear"
                title="Clear measurements" aria-label="Clear measurements"
                disabled={readings.length === 0} onClick={() => setReadings([])}>
                <FontAwesomeIcon icon={faRotateLeft} aria-hidden="true" />
              </button>
            </div>
            <div className="repeatability-reading-list" aria-label="Repeatability measurements">
              {readings.length === 0 ? (
                <span className="repeatability-empty">No measurements added</span>
              ) : (
                readings.map((value, index) => (
                  <div className="repeatability-reading" key={`${index}-${value}`}>
                    <span><small>{index + 1}</small>{value}</span>
                    <SymbolButton
                      type="button"
                      className="correlation-modal-icon-button"
                      title="Remove measurement"
                      aria-label={`Remove measurement ${index + 1}`}
                      onClick={() =>
                        setReadings((current) =>
                          current.filter((_, readingIndex) => readingIndex !== index),
                        )
                      }
                    />
                  </div>
                ))
              )}
            </div>
          </section>

          <section className="repeatability-results" aria-label="Repeatability results">
            <label className="repeatability-average-control repeatability-field" htmlFor="repeatability-sample-count">
              <span className="repeatability-input-label analysis-tool-label">Samples per observation</span>
              <GrowingNumericInput
                id="repeatability-sample-count"
                type="number"
                min="1"
                step="1"
                className="analysis-tool-input"
                value={samplesPerObservation}
                onChange={(event) => setSamplesPerObservation(event.target.value)}
                aria-label="Samples per observation"
                title="Use 1 for individual readings. For observations reported as averages, enter the number of samples in each average."
                aria-invalid={!validSampleCount}
                aria-describedby={!validSampleCount ? "repeatability-sample-error" : undefined}
              />
            </label>
            {!validSampleCount && (
              <span id="repeatability-sample-error" className="repeatability-sample-error" role="alert">Enter a whole number of samples, at least 1.</span>
            )}
            <div className="repeatability-primary-result">
              <span>Standard uncertainty</span>
              <div className="repeatability-summary-value">
                <strong>{standardUncertainty === null ? "—" : formatStat(standardUncertainty)}</strong>
                <small>{getUnitDisplayLabel(selectedUnit)}</small>
              </div>
            </div>
            <dl className="repeatability-stat-grid">
              <div><dt>Mean</dt><dd>{readings.length ? formatStat(stats.mean) : "—"}</dd></div>
              <div><dt>Standard deviation</dt><dd>{formatStat(stats.stdDev)}</dd></div>
              <div><dt>DOF</dt><dd>{stats.dof || "—"}</dd></div>
              <div><dt>Range</dt><dd>{range === null ? "—" : formatStat(range)}</dd></div>
            </dl>
          </section>
        </div>

        <div className="correlation-modal-actions repeatability-footer">
          <button
            type="button"
            className="correlation-modal-icon-button is-primary repeatability-apply"
            title="Add repeatability"
            aria-label="Add repeatability"
            disabled={!validSampleCount}
            onClick={save}
          >
            <FontAwesomeIcon icon={faCheck} />
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
};

export default RepeatabilityModal;
