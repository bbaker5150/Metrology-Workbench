import { BLANK } from "../../../utils/blankValue";
import { formatSignificant, groupDigits } from "../../../utils/digitGrouping";
import SymbolButton from "../../../components/common/SymbolButton";
import StackedToleranceSummary from "./StackedToleranceSummary";
import { FLUSH_EDITORS } from "../../../hooks/usePageExitRecovery";
import { isBudgetEditorScrollTarget } from "../../../utils/budgetEditorViewport";
import { readEditorDraft, saveEditorDraft, clearEditorDraft } from "../../../utils/editorRecovery";
import { budgetDragProps } from "../../../utils/instrumentBudgetComponents";
import { rawDecimal } from "../../../utils/rawDecimal";
import { normalizeRisk8MonteCarloTrials } from "../../../utils/risk8/monteCarloEngine8";
import { budgetUncertaintyDisplay, canDisplayRelativeUncertainty, isPpmBudget } from "../../../utils/budgetDisplay";
import { measurementAreaAccent } from "../../../utils/measurementAreaColors";
import GrowingNumericInput from "../../../components/common/GrowingNumericInput";
import InlineMenuSelect from "../../../components/common/InlineMenuSelect";
import InlineSourceNameEditor from "../../../components/common/InlineSourceNameEditor";
import { getInstrumentRangeRows } from "../../../utils/instrumentFunctionSelection";
import { formatQualifierPath } from "../../../utils/qualifierRanges";
import { formatEquationVariableSymbol } from "../../../utils/equationPresentation";
import ResizableBudgetTable from "./ResizableBudgetTable";
import RangeSummaryLabel from "../../../components/common/RangeSummaryLabel";
import DecisionRiskCards from "./DecisionRiskCards";
import DynamicBudgetComponentRow from "./DynamicBudgetComponentRow";
import { formatErrorSourceDescription, formatTmdeBudgetLabel } from "../../../utils/instrumentIdentity";
import React, {
  Suspense,
  lazy,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  unitSystem,
  errorDistributions,
  getUnitDisplayLabel,
  getToleranceErrorSummary,
} from "../../../utils/uncertaintyMath";
import { oldErrorDistributions } from "../utils/budgetUtils";
import {
  applyManualToleranceDistribution,
  getInlineManualDraft,
  manualFullScaleReference,
  normalizeInlineManualComponent,
} from "../utils/manualComponentUtils";
const PercentageBarGraph = lazy(() => import("./ContributionPlot"));
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import {
  faCalculator,
  faPencilAlt,
  faProjectDiagram,
  faExclamationTriangle,
  faArrowUp,
  faArrowDown,
} from "@fortawesome/free-solid-svg-icons";

const DIST_OPTIONS = [
  "Normal",
  "Rectangular",
  "Triangular",
  "U-Shaped",
  "Lognormal",
  "Rayleigh",
];

const PendingUncertainty = ({ reason }) => <span role="img" aria-label={reason} title={reason} className="budget-pending-uncertainty" style={{ color: "var(--status-warning, #b58100)" }}><FontAwesomeIcon icon={faExclamationTriangle} /></span>;

const formatNumber = (value, sigFigs = 4) => {
  if (value == null || value === "") return BLANK;
  const n = Number(value);
  if (!Number.isFinite(n)) return BLANK;
  return formatSignificant(n, sigFigs);
};

// Result cards should expose useful precision without leaking floating-point
// noise. Eight significant digits keeps small metrology values readable while
// avoiding readouts such as 0.00999981624765.
const formatCalculatedResult = (value) => {
  if (value == null || value === "") return BLANK;
  const n = Number(value);
  if (!Number.isFinite(n)) return BLANK;
  if (n === 0) return "0";
  return groupDigits(Number(n.toPrecision(8)));
};

const fullPrecisionValue = (value) => {
  if (value === undefined || value === null || value === "") return BLANK;
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) return numeric === Infinity ? "Infinity" : BLANK;
  return rawDecimal(value);
};

const BudgetOrderControls = ({ onMoveUp, onMoveDown }) => (
  <span className="budget-order-controls" aria-label="Component order">
    <button
      type="button"
      onClick={(event) => {
        event.stopPropagation();
        onMoveUp?.();
      }}
      title="Move component up"
      aria-label="Move component up"
    >
      <FontAwesomeIcon icon={faArrowUp} />
    </button>
    <button
      type="button"
      onClick={(event) => {
        event.stopPropagation();
        onMoveDown?.();
      }}
      title="Move component down"
      aria-label="Move component down"
    >
      <FontAwesomeIcon icon={faArrowDown} />
    </button>
  </span>
);

const simplifyBudgetLabel = (label = "") =>
  String(label).replace(
    /^(.+?)\s+\([^)]*\)(\s+Uncertainty Budget)$/i,
    "$1$2",
  );

const budgetGroupLabel = (group) => {
  if (group.kind !== "input" || group.variableType) return simplifyBudgetLabel(group.label);
  const symbol = group.variableSymbol || group.variable || String(group.label || "").replace(/\s+uncertainty budget$/i, "");
  return `${formatEquationVariableSymbol(symbol)} Uncertainty Budget`;
};

// Blank when there is no finite DOF to report (Type B / ν = ∞), per the drafted
// layout — an empty cell reads cleaner than "Not used".
const formatDof = (dof) => {
  const n = Number(dof);
  if (dof === Infinity || !Number.isFinite(n)) return "";
  return formatNumber(n, 4);
};

// A component is "entered as a standard uncertainty" (Type A results, or a
// Type B typed in directly as uᵢ) when there is no underlying tolerance/error
// limit to show. For these the Tolerance Limit column is left blank — the value
// lives in the Standard Uncertainty column instead.
const isStandardUncertaintyEntry = (component) => {
  if (component.isPropagationSummary) return true;
  if (component.type === "A") return true;
  if (component.originalInput?.inputMode === "standard") return true;
  const dist = component.distribution || "";
  return /std\.?\s*unc/i.test(dist) || dist === "Other (Std. Unc.)";
};

const hasFiniteDof = (dof) => {
  const n = Number(dof);
  return Number.isFinite(n) && n > 0;
};

const shouldShowDofColumn = (items = []) =>
  items.some((item) => item?.type === "A" || hasFiniteDof(item?.dof));

const getComponentDisplayName = (component) => {
  const quantity = component.quantity || 1;
  const name =
    (component.isBudgetInstance ? component.name : null) ||
    component.sourceDisplayName ||
    component.tmdeIdentity ||
    component.name ||
    "Uncertainty component";
  const isTmde = component.sourceTmdeId != null || component.tmdeBudgetSourceId != null || Boolean(component.tmdeIdentity);
  const label = isTmde
    ? name.replace(/ - (?:Accuracy|Tolerance|Error Limit|dB[^()]*)(?= \(|$)/, " - TMDE Error")
    : name.replace(/ - Accuracy(?= \(|$)/, " - Tolerance");
  return quantity > 1 ? `${label} (Qty: ${quantity})` : label;
};

const enumerateComponentDisplayNames = (
  components = [],
  getLabel = getComponentDisplayName,
) => {
  const counts = new Map();
  return components.map((component, index) => {
    const baseLabel = String(
      getLabel(component, index) || "Uncertainty component",
    ).trim();
    const occurrence = (counts.get(baseLabel) || 0) + 1;
    counts.set(baseLabel, occurrence);
    return occurrence === 1 ? baseLabel : `${baseLabel} (${occurrence})`;
  });
};

const isInstrumentLinkedTypeB = (component = {}) =>
  Boolean(
    component.typeBSourceId ||
      component.typeBSourceTmdeId ||
      component.fromInstrument,
  );

// Persistent range links are sufficient provenance even in older imports that
// do not carry the transient sourceTmdeId/identity used by calculated rows.
const isTmdeSource = (component = {}) => component.sourceTmdeId != null || component.tmdeBudgetSourceId != null || Boolean(component.tmdeIdentity);

const isRepeatabilityComponent = (component) => component.type === "A" && (String(component.id).includes("repeatability") || component.name === "Repeatability" || Array.isArray(component.savedInputs?.readings));

const isStandaloneManualComponent = (component = {}) =>
  !component.isPropagationSummary &&
  !component.isResolution &&
  !isTmdeSource(component) &&
  !isInstrumentLinkedTypeB(component) &&
  Boolean(
    component.dynamicDefinitionId || component.isInlineManual ||
      (component.originalInput && !component.isCore),
  );

// Additional uncertainties belong to the instrument, not to one of its ranges.
const isSecondaryUncertainty = (component) =>
  component.tmdeUncertaintySourceId != null &&
  component.tmdeUncertaintySourceId !== "primary";

// The tolerance (error) limit is the half-span the spec was entered as, i.e.
// the standard uncertainty multiplied back up by its distribution divisor:
//   limit = uᵢ × divisor.
const getComponentToleranceLimit = (component, std) => {
  if (component.toleranceLimit_native != null) return { value: component.toleranceLimit_native, unit: component.unit_native || std.unit };
  let divisor =
    parseFloat(component.distributionDivisor) ||
    parseFloat(component.originalInput?.errorDistributionDivisor);
  if (!Number.isFinite(divisor) || divisor <= 0) divisor = 1;
  return { value: std.value == null ? NaN : std.value * divisor, unit: std.unit };
};

// A resolution is a value the author typed, so it is shown as typed in the
// instrument table instead of being padded to the calculated precision.
const formatResolutionLimit = (component, limit) => {
  const resolution = Number(component.resolution);
  if (!component.isResolution || !(resolution > 0)) return null;
  const unit = component.resolutionUnit || limit.unit;
  const usesFullLsd = ["3.464", "4.899"].includes(String(component.distributionDivisor));
  const shown = Number((usesFullLsd ? resolution : resolution / 2).toPrecision(12));
  return `±${groupDigits(rawDecimal(shown))} ${getUnitDisplayLabel(unit)}`.trim();
};

const getComponentStdUncertainty = (component, fallbackUnit) => {
  if (component.value_native !== undefined && component.unit_native != null) {
    return {
      value: component.value_native,
      unit: component.unit_native,
    };
  }

  if (component.isBaseUnitValue && Number.isFinite(Number(component.value))) {
    const unit = component.unit_native || component.unit || fallbackUnit;
    const nativeUnitInfo = unitSystem.units[unit];
    if (nativeUnitInfo?.to_si) {
      return {
        value: Number(component.value) / nativeUnitInfo.to_si,
        unit,
      };
    }
  }

  return {
    value: component.value,
    unit: component.unit_native ?? component.unit ?? fallbackUnit ?? "",
  };
};

// Human-readable tooltip describing how a row deviates from the found spec.
const buildDeviationTitle = (component) => {
  const base = component.specBaseline || {};
  const parts = [];
  if (base.valueOverridden && base.value != null) {
    const currentValue = component.manualRawValue;
    parts.push(
      currentValue != null
        ? `Value changed from ${base.value}${base.unit ? ` ${base.unit}` : ""} (spec) to ${currentValue}${component.manualUnit ? ` ${component.manualUnit}` : ""} (current)`
        : `Value differs from the ${base.value}${base.unit ? ` ${base.unit}` : ""} instrument spec`,
    );
  }
  if (base.distributionOverridden) {
    const specDistribution = base.distributionLabel || "the instrument spec";
    const currentDistribution =
      component.distribution ||
      component.distributionDivisor ||
      "the current selection";
    parts.push(
      `Distribution changed from ${specDistribution} (spec) to ${currentDistribution} (current)`,
    );
  }
  if (parts.length === 0) return "Modified from the instrument's found spec.";
  return `Modified from the instrument's found spec — ${parts.join(
    " and ",
  )}.`;
};

// Subtle amber warning-triangle shown beside a source name when the row has
// been tweaked away from the instrument's specified value/distribution.
const DeviationFlag = ({ component }) => {
  if (!component.specOverride) return null;
  return (
    <span
      className="budget-deviation-flag"
      title={buildDeviationTitle(component)}
      aria-label={buildDeviationTitle(component)}
      style={{
        marginLeft: 6,
        color: "var(--status-warning, #e0a106)",
        cursor: "help",
        display: "inline-flex",
        verticalAlign: "middle",
      }}
    >
      <FontAwesomeIcon
        icon={faExclamationTriangle}
        style={{ fontSize: "var(--type-small)" }}
      />
    </span>
  );
};

// Inline editor for a manual Type-B component's entered magnitude. Commits the
// raw value (in its own unit) back through onComponentUpdate, which prompts the
// user to keep the change for this point or the whole session.
const ManualValueCell = ({ component, onCommit, suffix, displayText }) => {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");
  const original =
    component.manualRawValue != null ? String(component.manualRawValue) : "";

  const begin = () => {
    setDraft(original);
    setEditing(true);
  };
  const commit = () => {
    setEditing(false);
    const parsed = parseFloat(draft);
    if (!isNaN(parsed) && String(parsed) !== String(component.manualRawValue)) {
      onCommit?.(parsed);
    }
  };

  if (!editing) {
    return (
      <span
        className="budget-editable-value"
        title={`Edit value${suffix ? ` in ${suffix}` : ""}`}
        onClick={begin}
        style={{
          cursor: "pointer",
          borderBottom: "1px dotted var(--border-color)",
        }}
      >
        {displayText ?? <>{original ? `±${groupDigits(original)}` : BLANK}{suffix ? ` ${suffix}` : ""}</>}
      </span>
    );
  }

  return (
    <GrowingNumericInput
      autoFocus
      type="number"
      className="mini-input"
      value={draft}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === "Enter") commit();
        if (e.key === "Escape") setEditing(false);
      }}
      style={{
        width: "80px",
        padding: "2px 0",
        background: "transparent",
        color: "inherit",
        border: "1px solid var(--primary-color)",
        borderRadius: 4,
      }}
    />
  );
};

export const InlineManualComponentRow = ({
  component,
  referencePoint,
  displayUncertainty = value => value,
  showDof,
  sigFigs,
  ToleranceEditorComponent,
  applyToleranceChange,
  formatToleranceSummary,
  onKindChange,
  readOnly = false,
  autoEdit = false,
  onCommit,
  onRemove,
  onMoveUp,
  onMoveDown,
}) => {
  const rowRef = useRef(null);
  const nameInputRef = useRef(null);
  const draftKey = `manual:${component.id}`;
  const [recovered] = useState(() => readOnly ? null : readEditorDraft(draftKey));
  const [editorOpen, setEditing] = useState(!readOnly && Boolean(autoEdit || component.inlineDraft || recovered));
  const editing = editorOpen && !readOnly;
  const [activeField, setActiveField] = useState(autoEdit ? "tolerance" : "name");
  const savedDraft = useMemo(() => getInlineManualDraft(component), [component]);
  const [editedDraft, setDraft] = useState(() => recovered || savedDraft);
  const draft = readOnly ? savedDraft : editedDraft;
  const draftRef = useRef(draft);
  const pendingFinishRef = useRef(null);

  const updateDraft = (updater) => {
    const next = typeof updater === "function" ? updater(draftRef.current) : updater;
    draftRef.current = next;
    saveEditorDraft(draftKey, next);
    setDraft(next);
  };

  useEffect(() => {
    if (!editing && !readOnly) {
      draftRef.current = savedDraft;
      setDraft(savedDraft);
    }
  }, [savedDraft, editing, readOnly]);

  useEffect(() => {
    if (readOnly || !component.inlineDraft) return;
    setEditing(true);
    const frame = window.requestAnimationFrame(() => nameInputRef.current?.focus({ preventScroll: true }));
    return () => window.cancelAnimationFrame(frame);
  }, [component.inlineDraft, readOnly]);

  useEffect(
    () => () => {
      if (pendingFinishRef.current) {
        window.clearTimeout(pendingFinishRef.current);
      }
    },
    [readOnly],
  );

  const finish = () => {
    if (pendingFinishRef.current) {
      window.clearTimeout(pendingFinishRef.current);
      pendingFinishRef.current = null;
    }
    onCommit?.(draftRef.current);
    clearEditorDraft(draftKey);
    setEditing(false);
  };

  useEffect(() => {
    if (!editing) return;
    const flush = () => finish();
    window.addEventListener(FLUSH_EDITORS, flush);
    return () => window.removeEventListener(FLUSH_EDITORS, flush);
  });

  useEffect(() => {
    if (!editing) return undefined;
    const handleOutsidePointer = (event) => {
      if (isBudgetEditorScrollTarget(event.target, rowRef.current)) return;
      if (
        event.target?.closest?.(
          ".inline-tolerance-shape-menu, .inline-tolerance-shape-backdrop, .inline-unit-menu",
        )
      ) {
        return;
      }
      if (!rowRef.current?.contains(event.target)) {
        // Pointer-down happens before the focused tolerance input's blur. Give
        // that blur one event turn to commit its final term into draftRef, then
        // persist the exact draft the user can see rather than the prior empty
        // value (which used to make the row snap back to "Not Set").
        if (pendingFinishRef.current) {
          window.clearTimeout(pendingFinishRef.current);
        }
        pendingFinishRef.current = window.setTimeout(finish, 0);
      }
    };
    document.addEventListener("pointerdown", handleOutsidePointer, true);
    return () =>
      document.removeEventListener("pointerdown", handleOutsidePointer, true);
    // The latest draft is intentionally captured so clicking outside commits
    // exactly what is visible in the expanded row.
  }, [editing, draft]);

  const preview = useMemo(
    () =>
      normalizeInlineManualComponent({
        component,
        draft,
        referencePoint,
      }),
    [component, draft, referencePoint],
  );
  const std = displayUncertainty(getComponentStdUncertainty(preview, referencePoint?.unit));
  const inputMode =
    "tolerance";
  const toleranceDistribution = String(
    draft.tolerance?.reading?.distribution ||
      draft.tolerance?.range?.distribution ||
      draft.tolerance?.floor?.distribution ||
      draft.tolerance?.readings_iv?.distribution ||
      draft.tolerance?.db?.distribution ||
      draft.tolerance?.bandDistribution ||
      draft.errorDistributionDivisor ||
      "1.732",
  );
  const unitOptions = useMemo(() => {
    const relevant = referencePoint?.unit
      ? unitSystem.getRelevantUnits(referencePoint.unit)
      : [];
    return Array.from(
      new Set(["%", "ppm", "ppb", draft.unit, referencePoint?.unit, ...relevant]),
    ).filter(Boolean);
  }, [draft.unit, referencePoint?.unit]);

  const handleTypeChange = type => updateDraft(current => ({ ...current, type, inputMode: "tolerance" }));

  const fields = ["name", "tolerance", "distribution", "type"];
  const activateField = (field) => {
    setActiveField(field);
    setEditing(true);
  };
  useEffect(() => {
    if (!editing) return;
    const frame = window.requestAnimationFrame(() => {
      rowRef.current?.querySelector(`[data-budget-field="${activeField}"] input, [data-budget-field="${activeField}"] textarea, [data-budget-field="${activeField}"] select, [data-budget-field="${activeField}"] .inline-menu-select-trigger`)?.focus({ preventScroll: true });
    });
    return () => window.cancelAnimationFrame(frame);
  }, [activeField, editing]);
  const fieldSummary = (field, text, empty = !text || text === "Not Set") => readOnly ? (
    <span className={`inline-tolerance-summary${empty ? " is-empty" : ""}`}>{text || "Not Set"}</span>
  ) : (
    <button type="button" className={`inline-tolerance-summary${empty ? " is-empty" : ""}`}
      aria-label={`Edit ${field === "name" ? "error source name" : field}`}
      onClick={() => activateField(field)}>{text || "Not Set"}</button>
  );
  const handleFieldTab = (event) => {
    if (event.key !== "Tab") return;
    const cell = event.target.closest("[data-budget-field]");
    if (!cell) return;
    const controls = [...cell.querySelectorAll("input:not([disabled]), textarea:not([disabled]), select:not([disabled]), button:not([disabled])")]
      .filter(control => control.tabIndex !== -1);
    const boundary = event.shiftKey ? controls[0] : controls.at(-1);
    if (event.target !== boundary) return;
    const next = fields[fields.indexOf(cell.dataset.budgetField) + (event.shiftKey ? -1 : 1)];
    if (!next) {
      window.setTimeout(finish, 0);
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    event.target.blur();
    // Blur commits the current tolerance term before the next cell mounts.
    window.setTimeout(() => activateField(next), 0);
  };

  const handleRowKeyDown = (event) => {
    if (event.defaultPrevented) return;
    if (event.key === "Escape") {
      event.preventDefault();
      updateDraft(getInlineManualDraft(component));
      clearEditorDraft(draftKey);
      setEditing(false);
    }
  };

  const removeAction = (
    <div className="budget-row-actions">
      <SymbolButton
        onClick={(event) => {
          event.stopPropagation();
          onRemove?.(component.id, component);
        }}
        className="delete-action"
        title="Remove Component"
       />
    </div>
  );

  if (!editing) {
    const original = component.originalInput || {};
    const isStandard =
      original.inputMode === "standard";
    const tolerance = Number(original.toleranceLimit);
    const structuredTolerance = original.tolerance || component.tolerance || {};
    const structuredSummary = structuredTolerance.whicheverIsGreater
      ? getToleranceErrorSummary(structuredTolerance, referencePoint, { unitContext: "budget" })
      : formatToleranceSummary?.(structuredTolerance)?.[0];
    const toleranceText =
      !isStandard && structuredSummary && structuredSummary !== "-"
        ? structuredSummary
        : !isStandard && Number.isFinite(tolerance) && tolerance > 0
          ? `${tolerance} ${getUnitDisplayLabel(original.unit || component.manualUnit)}`
          : "Not Set";
    return (
      <tr
        ref={rowRef}
        className={`budget-inline-manual-row${component.inlineValidation ? " has-warning" : ""}`}
        title={
          component.inlineValidation ||
          (readOnly ? undefined : "Click anywhere on this manual component to edit it")
        }
        onKeyDownCapture={readOnly ? undefined : handleFieldTab}
        onClick={readOnly ? undefined : event => activateField(fields[event.target.closest("td")?.cellIndex] || "name")}
      >
        <td {...(!readOnly && budgetDragProps(component))} className={readOnly ? "budget-source-cell" : "budget-source-cell has-order-controls"} data-budget-field="name">
          {!readOnly && <BudgetOrderControls onMoveUp={onMoveUp} onMoveDown={onMoveDown} />}
          {fieldSummary("name", component.name)}
        </td>
        <td data-budget-field="tolerance">{readOnly && ToleranceEditorComponent ?
          <ToleranceEditorComponent tolerance={draft.tolerance} referencePoint={referencePoint}
            useRangeFullScale={false}
            activeRange={{ id: component.id, ...manualFullScaleReference(draft, referencePoint) }} editable readOnly /> :
          fieldSummary("tolerance", ToleranceEditorComponent && !structuredTolerance.whicheverIsGreater ? <ToleranceEditorComponent tolerance={structuredTolerance} editable={false} /> : <StackedToleranceSummary text={toleranceText} />, toleranceText === "Not Set")}</td>
        <td data-budget-field="distribution">{fieldSummary("distribution", component.distribution)}</td>
        <td className="budget-component-type" data-budget-field="type">{fieldSummary("type", component.type || "B")}</td>
        {showDof && <td>{isRepeatabilityComponent(component) && Number.isFinite(Number(component.dof)) ? Math.round(Number(component.dof)) : formatDof(component.dof)}</td>}
        <td>
          {component.pendingReason ? <PendingUncertainty reason={component.pendingReason} /> : Number(std.value) > 0 ? (
            `±${formatNumber(std.value, sigFigs)} ${getUnitDisplayLabel(std.unit)}`
          ) : (
            <span className="inline-tolerance-summary is-empty budget-inline-not-set">
              Not Set
            </span>
          )}
        </td>
        {!readOnly && <td className="action-cell">{removeAction}</td>}
      </tr>
    );
  }

  const magnitudeInput = (field, label) => (
    <div className="budget-inline-magnitude">
      <GrowingNumericInput
        type="number"
        step="any"
        min="0"
        className="budget-inline-input budget-inline-number"
        aria-label={label}
        value={draft[field]}
        onChange={(event) =>
          updateDraft((current) => ({
            ...current,
            [field]: event.target.value,
          }))
        }
      />
      <select
        className="mini-select budget-inline-unit"
        aria-label={`${label} unit`}
        value={draft.unit}
        onChange={(event) =>
          updateDraft((current) => ({ ...current, unit: event.target.value }))
        }
      >
        {unitOptions.map((unit) => (
          <option key={unit} value={unit}>
            {getUnitDisplayLabel(unit)}
          </option>
        ))}
      </select>
    </div>
  );

  return (
    <tr
      ref={rowRef}
      className={`budget-inline-manual-row is-editing is-editing-${activeField}`}
      onKeyDownCapture={handleFieldTab}
      onKeyDown={handleRowKeyDown}
    >
      <td {...budgetDragProps(component)} className="budget-source-cell has-order-controls" data-budget-field="name">

          <BudgetOrderControls onMoveUp={onMoveUp} onMoveDown={onMoveDown} />
        {activeField === "name" ? <InlineSourceNameEditor
          ref={nameInputRef}
          className="budget-inline-input budget-inline-name"
          aria-label="Error source name"
          value={draft.name}
          onChange={(event) =>
            updateDraft((current) => ({ ...current, name: event.target.value }))
          }
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault();
              finish();
            }
          }}
        /> : fieldSummary("name", draft.name)}
      </td>
      <td className={`budget-inline-tolerance-cell${activeField === "tolerance" ? " is-expanded" : ""}`} data-budget-field="tolerance"
        onClick={() => activateField("tolerance")}>
        {inputMode === "tolerance" ? (
          ToleranceEditorComponent ? (
            <ToleranceEditorComponent
              onUncertaintyKindChange={onKindChange ? kind => {
                clearEditorDraft(draftKey);
                onKindChange(kind, draftRef.current);
              } : undefined}
              tolerance={draft.tolerance || {}}
              useRangeFullScale={false}
              referencePoint={referencePoint}
              activeRange={{
                id: component.id,
                ...manualFullScaleReference(draft, referencePoint),
              }}
              key={activeField}
              editable
              openRequested={activeField === "tolerance"}
              onEditingChange={active => { if (!active && activeField === "tolerance") finish(); }}
              onCommit={(typeKey, nextTerm) =>
                updateDraft((current) => {
                  const nextTolerance = applyToleranceChange
                    ? applyToleranceChange(
                        current.tolerance || {},
                        typeKey,
                        nextTerm,
                      )
                    : { ...(current.tolerance || {}), [typeKey]: nextTerm };
                  return {
                    ...current,
                    ...(typeKey === "floor" && nextTerm?.unit !== undefined ? { unit: nextTerm.unit } : {}),
                    tolerance: applyManualToleranceDistribution(
                      nextTolerance,
                      current.errorDistributionDivisor || "1.732",
                    ),
                    toleranceLimit: "",
                  };
                })
              }
            />
          ) : (
            activeField === "tolerance" ? magnitudeInput("toleranceLimit", "Tolerance limit") : fieldSummary("tolerance", draft.toleranceLimit)
          )
        ) : null}
      </td>
      <td data-budget-field="distribution">
        {activeField === "distribution" ? (
          <InlineMenuSelect
            className="inline-distribution-select"
            ariaLabel="Error limit distribution"
            width="118px"
            menuWidth={240}
            showOptionMeta={false}
            getDisplayLabel={option => option?.label}
            value={toleranceDistribution}
            options={oldErrorDistributions}
            onChange={(value) =>
              updateDraft((current) => ({
                ...current,
                errorDistributionDivisor: value,
                tolerance: applyManualToleranceDistribution(
                  current.tolerance,
                  value,
                ),
              }))
            }
          />
        ) : fieldSummary("distribution", oldErrorDistributions.find(item => item.value === toleranceDistribution)?.label)}
      </td>
      <td className="budget-component-type" data-budget-field="type">
        {activeField === "type" ? <select
          className="mini-select budget-inline-type"
          aria-label="Uncertainty type"
          value={draft.type}
          onChange={(event) => handleTypeChange(event.target.value)}
        >
          <option value="A">A</option>
          <option value="B">B</option>
        </select> : fieldSummary("type", draft.type)}
      </td>
      {showDof && <td>{draft.type === "A" ? formatDof(component.dof) : ""}</td>}
      <td>
        <span className="budget-standard-uncertainty" aria-label="Calculated standard uncertainty">{preview.pendingReason
          ? <PendingUncertainty reason={preview.pendingReason} />
          : Number(std.value) > 0 && Number.isFinite(Number(std.value)) ? `±${formatNumber(std.value, sigFigs)} ${getUnitDisplayLabel(std.unit)}` : "Not Set"}</span>
      </td>
      <td className="action-cell">{removeAction}</td>
    </tr>
  );
};

const MonteCarloTrialsInput = ({ value, onCommit, disabled = false }) => {
  const [draft, setDraft] = useState(String(value || 10000));
  const commit = () => {
    try {
      const parsed = normalizeRisk8MonteCarloTrials(draft);
      setDraft(String(parsed));
      onCommit?.(parsed);
    } catch {
      setDraft(String(value || 10000));
    }
  };
  return (
    <label
      className={`budget-mc-trials${disabled ? " is-disabled" : ""}`}
      title={disabled ? "Enable Monte Carlo to edit the trial count" : "Monte Carlo trial count"}
      onClick={(event) => event.stopPropagation()}
    >
      <span>N</span>
      <GrowingNumericInput
        type="number"
        min="100"
        step="1"
        value={draft}
        aria-label="Monte Carlo trials"
        disabled={disabled}
        onChange={(event) => setDraft(event.target.value)}
        onBlur={commit}
        onKeyDown={(event) => {
          if (event.key === "Enter") event.currentTarget.blur();
        }}
      />
    </label>
  );

};

const ResultsCard = ({
  title = "Results",
  results,
  unit,
  sigFigs,
  isFinal,
  useEffectiveDof,
  onToggleEffectiveDof,
}) => {
  // When effective DOF is off, ν_eff is not applied to k, so leave it blank.
  const effDofDisplay = useEffectiveDof ? formatDof(results?.effective_dof) : "";
  const unitSuffix = unit ? ` ${getUnitDisplayLabel(unit)}` : "";
  const withUnit = (text) => text === BLANK ? text : `${text}${unitSuffix}`;

  return (
    <aside className={`budget-results-card ${isFinal ? "final" : ""}`}>
      <div className="budget-results-title">
        {title}
      </div>
      <div
        className="budget-results-row"
        title={fullPrecisionValue(results?.combined)}
      >
        <span>Combined Uncertainty</span>
        <strong>
          {results?.pendingReason ? <span title={results.pendingReason}>{BLANK}</span> : withUnit(formatCalculatedResult(results?.combined))}
        </strong>
      </div>
      <div
        className="budget-results-row"
        title={fullPrecisionValue(results?.effective_dof)}
      >
        <span className="budget-results-dof-label">
          <label
            className="direction-toggle-switch"
            title="Apply Welch–Satterthwaite effective degrees of freedom"
          >
            <input
              type="checkbox"
              checked={!!useEffectiveDof}
              onChange={(e) => onToggleEffectiveDof?.(e.target.checked)}
            />
            <span className="direction-toggle-slider"></span>
          </label>
          Effective DOF
        </span>
        <strong>{effDofDisplay}</strong>
      </div>
      <div
        className="budget-results-row"
        title={fullPrecisionValue(results?.k_value)}
      >
        <span>Coverage Factor (k)</span>
        <strong>{formatNumber(results?.k_value, sigFigs)}</strong>
      </div>
      <div
        className="budget-results-row"
        title={fullPrecisionValue(results?.expanded)}
      >
        <span>Expanded Uncertainty</span>
        <strong>
          {results?.pendingReason ? <span title={results.pendingReason}>{BLANK}</span> : withUnit(formatCalculatedResult(results?.expanded))}
        </strong>
      </div>
    </aside>
  );
};

const UncertaintyBudgetTable = ({
  measurementAreaColor,
  components,
  onRemove,
  onEdit,
  calcResults,
  referencePoint,
  onRowContextMenu,
  equationString,
  measurementType,
  riskResults,
  riskRequirements,
  onShowDerivedBreakdown,
  isDerivedBreakdownOpen = false,
  isCorrelationOpen = false,
  onShowRiskBreakdown,
  onAddManualComponent,
  onAddTmdeToBudget,
  openBudgetScope,
  onOpenRepeatability,
  setNotification,
  onComponentUpdate,
  onMoveComponent,
  componentOrder = [],
  ToleranceEditorComponent,
  UnitSelectComponent,
  newDynamicComponentId,
  onDynamicEditorOpened,
  applyToleranceChange,
  formatToleranceSummary,
  onOpenCorrelation,
  formatRangeDetail,
  qualifierColumnNames,
  onBudgetSettingsChange,
  uncertaintyDisplayMode = 'auto',
  onUncertaintyDisplayModeChange,
  useEffectiveDofByGroup = {},
  budgetPropagationMethod,
  monteCarloTrials = 10000,
  onPropagationMethodChange,
  onMonteCarloTrialsChange,
  budgetInstruments = [],
  budgetUut,
  rangeWarningsByGroup = {},
  propagationWarnings = [],
}) => {
  // Effective DOF is toggled per (sub)budget. Persist the change as a patch to
  // the keyed map (variableType / "equation" / "final"). Default ON.
  const handleToggleEffectiveDof = (groupKey, checked) =>
    onBudgetSettingsChange?.({
      useEffectiveDofByGroup: { ...useEffectiveDofByGroup, [groupKey]: checked },
    });
  const groupDofKey = (group) =>
    group.kind === "input"
      ? group.variableType
      : group.kind === "equation"
        ? "equation"
        : "final";
  // An unnamed equation input is identified by its symbol.
  const rangeWarnings = (group) => rangeWarningsByGroup[groupDofKey(group) || group.variableSymbol || group.variable] || [];
  const derivedUnit = referencePoint?.unit || "Units";
  const derivedName = referencePoint?.name || "Derived";
  const isDirect = measurementType === "direct";
  const relativeAvailable = canDisplayRelativeUncertainty(referencePoint);
  const autoPpm = isPpmBudget(calcResults?.calculatedBudgetGroups?.find(group => group.kind === 'final')?.components || components);
  const singleFileSharePoint = import.meta.env.VITE_SHAREPOINT_SINGLEFILE === '1';
  const automaticDisplay = singleFileSharePoint || uncertaintyDisplayMode === 'auto';
  const displayInPpm = isDirect && relativeAvailable && (automaticDisplay ? autoPpm : uncertaintyDisplayMode === 'ppm');
  const displayUncertainty = magnitude => budgetUncertaintyDisplay(magnitude, referencePoint, displayInPpm ? 'ppm' : null);
  const displayResults = group => {
    if (!isDirect || group.kind !== 'final') return group.results;
    // Final result magnitudes are already expressed in the point's unit.
    const convert = value => displayUncertainty({ value, unit: derivedUnit }).value;
    return { ...group.results, combined: convert(group.results?.combined), expanded: convert(group.results?.expanded) };
  };
  const [uiSigFigs] = useState(4);
  const [switchedComponentId, setSwitchedComponentId] = useState(null);
  // Per-(sub)budget sig figs are no longer user-configurable — the tables render
  // at a fixed precision. Kept as a helper so existing call sites are untouched.
  const getGroupSigFigs = () => uiSigFigs;

  const groups = useMemo(() => {
    if (calcResults?.calculatedBudgetGroups?.length) {
      return calcResults.calculatedBudgetGroups;
    }
    const nativeCombined = Number.isFinite(
      Number(calcResults?.combined_uncertainty_absolute_base),
    )
      ? unitSystem.fromBaseUnit(
          Number(calcResults.combined_uncertainty_absolute_base),
          derivedUnit,
        )
      : calcResults?.combined_uncertainty;
    const nativeExpanded = Number.isFinite(
      Number(calcResults?.expanded_uncertainty_absolute_base),
    )
      ? unitSystem.fromBaseUnit(
          Number(calcResults.expanded_uncertainty_absolute_base),
          derivedUnit,
        )
      : calcResults?.expanded_uncertainty;
    return [
      {
        id: "final_budget",
        kind: "final",
        label: `${derivedName || "Final"} Uncertainty Budget`,
        unit: derivedUnit,
        components: components || [],
        results: {
          combined: nativeCombined,
          effective_dof: calcResults?.effective_dof,
          k_value: calcResults?.k_value,
          expanded: nativeExpanded,
        },
      },
    ];
  }, [calcResults, components, derivedName, derivedUnit]);

  // Budget rows can be updated through several paths (inline manual edits,
  // instrument-linked specifications, resolution inclusion, and propagation
  // controls). Some of those paths preserve nested object identities. Use a
  // content signature so the open chart always follows the displayed budget,
  // even when React receives a structurally shared calculation result.
  const contributionRevision = JSON.stringify({
    components: calcResults?.calculatedBudgetComponents || components || [],
    groups: calcResults?.calculatedBudgetGroups || groups,
    monteCarloInfluence: calcResults?.monteCarlo?.influenceFractions || [],
    budgetPropagationMethod,
  });

  const renderDistributionCell = (component) => {
    if (isRepeatabilityComponent(component)) return <span className="repeatability-fixed-distribution">Normal (Std. Unc.)</span>;
    if (component.isPropagationSummary) {
      return <span>{component.distribution}</span>;
    }
    if (isInstrumentLinkedTypeB(component)) {
      return <span>{component.distribution || "Not Set"}</span>;
    }

    // Every TMDE-derived row is governed by the instrument builder / inline
    // instrument editor. The budget is an inclusion surface only, so never
    // expose a second distribution override here (which could leave one of the
    // paired TMDE error-limit rows out of sync with the instrument spec).
    if (isTmdeSource(component)) {
      return <span>{component.distribution || "Not Set"}</span>;
    }

    if (component.isCore || component.isResolution) {
      return <span>{component.distribution || "Normal"}</span>;
    }

    const distributionPicker = (value, options) => (
      <InlineMenuSelect
        className="inline-distribution-select"
        ariaLabel={`Error limit distribution for ${component.name || "component"}`}
        width="118px"
        menuWidth={240}
        showOptionMeta={false}
        getDisplayLabel={option => option?.label}
        value={value}
        options={options}
        onChange={distribution => onComponentUpdate?.(component.id, { distribution }, component)}
      />
    );

    // Saved sessions can return null for absent original inputs. In that case
    // use the component's own divisor/distribution below, just as when omitted.
    if (component.originalInput != null) {
      if (component.type === "A") {
        return <span>{component.distribution || "Normal"}</span>;
      }
      return distributionPicker(component.originalInput.errorDistributionDivisor || "1.732", oldErrorDistributions);
    }

    if (component.distributionDivisor !== undefined) {
      return distributionPicker(component.distributionDivisor, errorDistributions);
    }

    if (component.distribution === "Other (Std. Unc.)") {
      return <span>Other (Std. Unc.)</span>;
    }

    return distributionPicker(component.distribution || "Normal", DIST_OPTIONS.map(value => ({value, label:value})));
  };

  const renderActions = (component) => {
    if (component.isPropagationSummary) {
      return null;
    }
    // The UUT resolution is opted into the budget from the add menu, so it gets a
    // remove control here (but not the manual-component edit pencil).
    if (component.isResolution) {
      return (
        <div className="budget-row-actions">
          <SymbolButton
            onClick={() => onRemove?.(component.id, component)}
            className="delete-action"
            title="Remove from budget"
           />
        </div>
      );
    }
    if (component.isCore && !isTmdeSource(component)) return null;
    // A TMDE-sourced row's tolerance is edited directly on the instrument tables
    // now, so it only gets a remove control here — no edit pencil.
    const showEdit =
      !isRepeatabilityComponent(component) &&
      !component.missingTolerance &&
      !isTmdeSource(component) &&
      !isInstrumentLinkedTypeB(component) &&
      !isStandaloneManualComponent(component);
    return (
      <div className="budget-row-actions">
        {showEdit && (
          <span
            onClick={(e) => onEdit?.(e, component)}
            className="action-icon"
            title="Edit Component"
          >
            <FontAwesomeIcon icon={faPencilAlt} />
          </span>
        )}
        <SymbolButton
          onClick={() => onRemove?.(component.id, component)}
          className="delete-action"
          title="Remove Component"
         />
      </div>
    );
  };

  const renderComponentTable = (group) => {
    const showDof = shouldShowDofColumn(group.components || []);
    // %IV on a final-budget manual component is defined by the selected UUT
    // measurement point. Input-variable subbudgets instead use that variable's
    // nominal. Do not let a calculated group summary replace either reference.
    const manualReferencePoint =
      group.kind === "input"
        ? group.nominalPoint || {
            value: group.nominalValue,
            unit: group.unit,
          }
        : referencePoint;
    const rank = new Map(componentOrder.map((id, index) => [String(id), index]));
    const defaultOrder = [...(group.components || []).filter(component => !isStandaloneManualComponent(component)), ...(group.components || []).filter(isStandaloneManualComponent)];
    const orderedComponents = defaultOrder.sort((a, b) =>
      (rank.get(String(a.id)) ?? rank.size) - (rank.get(String(b.id)) ?? rank.size));
    const visibleIds = orderedComponents.filter(component => !component.isPropagationSummary).map(component => component.id);
    const labeledComponents = orderedComponents.map(component => {
      if (budgetUut && (component.uutResolutionBudgetSource || component.name === "UUT Resolution")) {
        const name = `Resolution – ${formatErrorSourceDescription(budgetUut)}`;
        return { ...component, name, sourceDisplayName: name };
      }
      const ids = [component.sourceTmdeId, component.sourceTmdeMasterId, component.tmdeBudgetSourceId].filter(id => id != null).map(String);
      const source = budgetInstruments.find(instrument => [instrument.id, instrument.sourceId].some(id => id != null && ids.includes(String(id))));
      if (!source) return component;
      const kind = component.tmdeUncertaintySourceName || component.tmdeBudgetComponentKind || String(component.name || "Tolerance").split(" - ").at(-1);
      const name = formatTmdeBudgetLabel(source, component, kind);
      const ranges = getInstrumentRangeRows(source, { flattenTolerances: true });
      return { ...component, name, sourceDisplayName: name, budgetRangeOptions: ranges,
        budgetQualifierNames: qualifierColumnNames ?? source.instrument?.qualifierColumnNames ?? source.qualifierColumnNames ?? [] };
    });
    const displayNames = enumerateComponentDisplayNames(labeledComponents);
    return (
    <ResizableBudgetTable
      scope={`${group.kind}:${group.variableType || group.id}`}
      columns={[
        { key: "source", label: "Error Source Name" },
        { key: "limit", label: "Error Limit" },
        { key: "distribution", label: "Error Limit Distribution" },
        { key: "type", label: "Type" },
        ...(showDof ? [{ key: "dof", label: "DOF" }] : []),
        { key: "standard", label: "Standard Uncertainty" },
        { key: "actions", label: "", accessibleLabel: "Actions" },
      ]}
    >
      <tbody className="component-group-tbody">
        {labeledComponents.map((component, componentIndex) => {
          if (component.dynamicDefinitionId) return <DynamicBudgetComponentRow key={`${component.id}:${component.dynamicDefinition?.kind}`} component={component} referencePoint={manualReferencePoint} measurementPoint={manualReferencePoint} showDof={showDof} displayUncertainty={displayUncertainty}
            ToleranceEditorComponent={ToleranceEditorComponent}
            UnitSelectComponent={UnitSelectComponent} autoEdit={component.id === newDynamicComponentId || component.id === switchedComponentId} onEditorOpened={onDynamicEditorOpened}
            onKindChange={!component.tmdeUncertaintySourceId && !component.sourceTmdeId && !component.tmdeBudgetSourceId ? (kind, typeDraft) => { setSwitchedComponentId(component.id); onComponentUpdate?.(component.id,
              { uncertaintyKind: kind, typeDraft, referencePoint: manualReferencePoint }, component); } : undefined}
            onCommit={dynamicDefinition => onComponentUpdate?.(component.id, { dynamicDefinition }, component)} onRemove={onRemove}
            onMoveUp={() => onMoveComponent?.(component.id, -1, visibleIds)} onMoveDown={() => onMoveComponent?.(component.id, 1, visibleIds)}/>;
          if (isStandaloneManualComponent(component)) {
            return (
              <InlineManualComponentRow
                key={component.id}
                component={component}
                referencePoint={manualReferencePoint}
                displayUncertainty={displayUncertainty}
                showDof={showDof}
                sigFigs={getGroupSigFigs(group)}
                ToleranceEditorComponent={ToleranceEditorComponent}
                applyToleranceChange={applyToleranceChange}
                formatToleranceSummary={formatToleranceSummary}
                autoEdit={component.id === switchedComponentId}
                onKindChange={(kind, typeDraft) => { setSwitchedComponentId(component.id); onComponentUpdate?.(component.id,
                  { uncertaintyKind: kind, typeDraft, referencePoint: manualReferencePoint }, component); }}
                onCommit={(inlineManualDraft) =>
                  onComponentUpdate?.(
                    component.id,
                    {
                      inlineManualDraft,
                      referencePoint: manualReferencePoint,
                    },
                    component,
                  )
                }
                onRemove={onRemove}
                onMoveUp={() => onMoveComponent?.(component.id, -1, visibleIds)}
                onMoveDown={() => onMoveComponent?.(component.id, 1, visibleIds)}
              />
            );
          }
          const nativeStd = getComponentStdUncertainty(component, group.unit);
          const std = displayUncertainty(nativeStd);
          const tolLimit = getComponentToleranceLimit(component, nativeStd);
          const displayName = displayNames[componentIndex];
          const isStdEntry = isStandardUncertaintyEntry(component);
          // The entered magnitude of a manual Type-B is editable inline. A
          // tolerance-mode entry edits the Tolerance Limit cell; a directly-
          // entered standard uncertainty edits the Standard Uncertainty cell.
          const editableTolerance = component.isManual && !isTmdeSource(component) && !isStdEntry;
          const editableStd = component.isManual && !isTmdeSource(component) && !isRepeatabilityComponent(component) && isStdEntry;
          const commitManualValue = (value) =>
            onComponentUpdate?.(component.id, { manualValue: value }, component);
          return (
            <tr
              key={component.id}
              onContextMenu={(e) => onRowContextMenu?.(e, component)}
            >
              <td
                className={`budget-source-cell${
                  onMoveComponent && !component.isPropagationSummary
                    ? " has-order-controls"
                    : ""
                }`}
              >
                {onMoveComponent && !component.isPropagationSummary && (
                  <BudgetOrderControls
                    onMoveUp={() => onMoveComponent(component.id, -1, visibleIds)}
                    onMoveDown={() => onMoveComponent(component.id, 1, visibleIds)}
                  />
                )}
                <span className="budget-source-description">{displayName}</span>
                {component.tmdeTransferDetails?.length > 0 && <span className="budget-range-selector"
                  title="Uses saved input voltages and sensitivities. Edit the linked TMDE uncertainties in Instrument Overview.">
                  {[...new Set(component.tmdeTransferDetails.map(source=>source.range))].join('; ')}
                </span>}
                {component.budgetRangeOptions?.length > 1 && !isSecondaryUncertainty(component) && !component.isManual && !component.tmdeTransferSources && (
                  <InlineMenuSelect className="budget-range-selector budget-component-range-selector" ariaLabel={`Range for ${displayName}`}
                    width="max-content" menuWidth={440} showOptionMeta={false}
                    value={String(Math.max(0, component.budgetRangeOptions.findIndex(range =>
                      String(range.rangeId ?? range.id) === String(component.tmdeBudgetRangeId ?? component.sourceRangeId) &&
                      (!component.tmdeBudgetFunctionId || String(range.functionId) === String(component.tmdeBudgetFunctionId)))))}
                    getDisplayLabel={option => <RangeSummaryLabel value={option?.rangeLabel} />}
                    options={component.budgetRangeOptions.map((range, index) => {
                      const min = range.min ?? range.value ?? "";
                      const max = range.max ?? range.value ?? "";
                      const single = range.isSingleValue || String(min) === String(max) || min === "" || max === "";
                      const rangeLabel = groupDigits(`${single ? (min !== "" ? min : max !== "" ? max : "Not Set") : `${min} to ${max}`} ${getUnitDisplayLabel(range.unit || range.functionUnit)}`.trim());
                      const qualifierLabel = formatQualifierPath(range, component.budgetQualifierNames);
                      return { value: String(index), rangeLabel: [rangeLabel, qualifierLabel].filter(Boolean).join(" | "),
                        label: formatRangeDetail?.(range, manualReferencePoint, component.budgetQualifierNames)
                          || [rangeLabel, qualifierLabel, getToleranceErrorSummary(range, manualReferencePoint, { unitContext: "budget" })].filter(Boolean).join(" | ") };
                    })}
                    onChange={index => onComponentUpdate?.(component.id, { selectedBudgetRange: component.budgetRangeOptions[Number(index)] }, component)} />
                )}
                <DeviationFlag component={component} />
              </td>
              <td>
                {isRepeatabilityComponent(component) ? (
                  <button type="button" className="inline-tolerance-summary" aria-label="Edit repeatability measurements" onClick={event => onEdit?.(event, component)}>
                    {`±${formatNumber(nativeStd.value, getGroupSigFigs(group))} ${getUnitDisplayLabel(nativeStd.unit)}`.trim()}
                  </button>
                ) : editableTolerance ? (
                  <ManualValueCell
                    component={component}
                    onCommit={commitManualValue}
                    suffix={getUnitDisplayLabel(component.manualUnit || tolLimit.unit)}
                  />
                ) : component.authoredTolerance ? (
                  <StackedToleranceSummary text={formatToleranceSummary?.(component.authoredTolerance)?.[0] || "Pending measurement value"} />
                ) : component.isPropagationSummary ? (
                  `±${formatNumber(std.value, getGroupSigFigs(group))} ${getUnitDisplayLabel(std.unit)}`
                ) : isStdEntry ? (
                  ""
                ) : formatResolutionLimit(component, tolLimit) ?? (tolLimit.value == null || !Number.isFinite(Number(tolLimit.value)) ? (
                  "Not Set"
                ) : (
                  `±${formatNumber(tolLimit.value, uiSigFigs)} ${getUnitDisplayLabel(tolLimit.unit)}`
                ))}
              </td>
              <td>{renderDistributionCell(component)}</td>
              <td className="budget-component-type">{component.type || "B"}</td>
              {showDof && <td>{isRepeatabilityComponent(component) && Number.isFinite(Number(component.dof)) ? Math.round(Number(component.dof)) : formatDof(component.dof)}</td>}
              <td title={fullPrecisionValue(std.value)}>
                {component.pendingReason ? <PendingUncertainty reason={component.pendingReason} /> : editableStd ? (
                  <ManualValueCell
                    component={component}
                    onCommit={commitManualValue}
                    suffix={getUnitDisplayLabel(component.manualUnit || nativeStd.unit)}
                    displayText={`±${formatNumber(std.value, getGroupSigFigs(group))} ${getUnitDisplayLabel(std.unit)}`}
                  />
                ) : (
                  `±${formatNumber(std.value, getGroupSigFigs(group))} ${getUnitDisplayLabel(std.unit)}`
                )}
              </td>
              <td className="action-cell">{renderActions(component)}</td>
            </tr>
          );
        })}
      </tbody>
    </ResizableBudgetTable>
    );
  };

  const renderEquationTable = (group) => {
    const showDof = shouldShowDofColumn(group.rows || []);
    const showInfluence = group.method === "montecarlo";
    return (
    <>
    <ResizableBudgetTable
      scope={`${group.kind}:${group.variableType || group.id}`}
      columns={[
        { key: "variable", label: "Input Variable" },
        ...(showDof ? [{ key: "dof", label: "DOF" }] : []),
        { key: "standard", label: "Standard Uncertainty" },
        { key: "sensitivity", label: "Sensitivity Coefficient" },
        { key: "contribution", label: "Contribution" },
        ...(showInfluence ? [{ key: "influence", label: "MC Influence" }] : []),
      ]}
    >
      <tbody className="component-group-tbody">
        {(group.rows || []).map((row) => (
          <tr key={row.id}>
            <td>{row.name}</td>
            {showDof && <td>{formatDof(row.dof)}</td>}
            <td title={fullPrecisionValue(row.standardUncertainty)}>
              ±{formatNumber(row.standardUncertainty, getGroupSigFigs(group))}{" "}
              {getUnitDisplayLabel(row.unit)}
            </td>
            <td title={fullPrecisionValue(row.sensitivityCoefficient)}>{formatNumber(row.sensitivityCoefficient, 4)}</td>
            <td title={fullPrecisionValue(row.contribution)}>
              {formatNumber(row.contribution, getGroupSigFigs(group))}{" "}
              {derivedUnit}
            </td>
            {showInfluence && (
              <td>
                {row.influence != null && row.influence !== "" && Number.isFinite(Number(row.influence))
                  ? `${(Number(row.influence) * 100).toFixed(2)}%`
                  : ""}
              </td>
            )}
          </tr>
        ))}
      </tbody>
    </ResizableBudgetTable>
    {group.correlationApplied && (
      <p className="budget-correlation-note">
        Combined uncertainty includes input correlations (ρ); without
        correlation (RSS) it would be{" "}
        {formatNumber(group.uncorrelatedCombined, getGroupSigFigs(group))}{" "}
        {getUnitDisplayLabel(group.unit)}.
      </p>
    )}
    </>
    );
  };

  // Compact settings popover for the bottom readout. Only controls the sig figs
  // shown in THIS results area (expanded uncertainty + risk metrics) — the
  // budget tables above format independently.
  const getGroupScope = (group) => ({
    kind: group.kind,
    variableType: group.variableType,
    variableSymbol: group.variableSymbol || group.variable,
    label: budgetGroupLabel(group).replace(/\s+Uncertainty Budget$/i, ""),
    tableLabel: budgetGroupLabel(group),
    nominalPoint: group.nominalPoint || (group.kind === "final" ? referencePoint : {
      value: group.nominalValue,
      unit: group.unit,
    }),
    // What the unified "Add component to budget" menu should offer for this
    // (sub)budget. Manual components belong in any input/final budget;
    // repeatability (a Type A term) in input budgets and the direct final.
    canAddManual: group.kind === "input" || group.kind === "final",
    canAddRepeatability:
      group.kind === "input" || (isDirect && group.kind === "final"),
  });

  const canAddTmdeForGroup = (group) =>
    Boolean(onAddTmdeToBudget) &&
    // Derived: TMDEs are assigned per input variable; the final budget's "+"
    // exists so the derived UUT's own measuring resolution can be added there
    // (matching the direct final budget), instead of a nominal-scaling manual
    // component.
    ((measurementType === "derived" &&
      (group.kind === "input" || group.kind === "final")) ||
      (measurementType === "direct" && group.kind === "final"));

  // The measurement-equation table's two actions (correlation matrix +
  // calculation breakdown) now live as clean buttons in that table's header,
  // instead of behind a settings cog. Add Manual Component / Repeatability moved
  // into the unified "Add component to budget" (+) menu for input/final budgets.
  const renderEquationActions = () => (
    <>
      {onOpenCorrelation && components?.length >= 2 && (
        <button
          type="button"
          className="budget-section-action-btn"
          title="Input correlation matrix"
          aria-label="Input correlation matrix"
          aria-haspopup="dialog"
          aria-expanded={isCorrelationOpen}
          onClick={() => onOpenCorrelation()}
        >
          <FontAwesomeIcon icon={faProjectDiagram} />
        </button>
      )}
      <button
        type="button"
        className="budget-section-action-btn"
        title="Calculation breakdown"
        aria-label="Calculation breakdown"
          aria-haspopup="dialog"
          aria-expanded={isDerivedBreakdownOpen}
        onClick={() => onShowDerivedBreakdown?.()}
      >
        <FontAwesomeIcon icon={faCalculator} />
      </button>
    </>
  );

  const contributionChart = useMemo(() => {

    // Object keys drive the Plotly category labels. Preserve repeated source
    // names instead of silently replacing an earlier contributor.
    const toChartData = (items, getValue) => {
      const data = {};
      const labels = enumerateComponentDisplayNames(
        items,
        (item) =>
          String(
            item?.name || item?.label || "Uncertainty component",
          ).replace(/^Input:\s*/, ""),
      );
      items.forEach((item, index) => {
        const value = Math.abs(Number(getValue(item, index)) || 0);
        if (value > 0) data[labels[index]] = value;
      });
      return data;
    };
    const asChart = (data, options = {}) =>
      Object.keys(data).length > 0
        ? { data, revision: contributionRevision, ...options }
        : null;

    if (measurementType === "derived") {
      const equationGroup = groups.find((group) => group.kind === "equation");
      const equationRows = equationGroup?.rows || [];
      const method = equationGroup?.method || budgetPropagationMethod;
      const finalComponents =
        groups.find((group) => group.kind === "final")?.components || [];
      const standaloneComponents = finalComponents.filter(
        (component) => !component.isPropagationSummary,
      );
      const propagationSummary = finalComponents.find(
        (component) => component.isPropagationSummary,
      );
      const nativeEquationStandardUncertainty = [
        propagationSummary?.contribution,
        propagationSummary?.value_native,
        propagationSummary?.value,
        equationGroup?.results?.combined,
      ]
        .map(Number)
        .find((value) => Number.isFinite(value) && value > 0);
      const equationVariance = Number.isFinite(
        nativeEquationStandardUncertainty,
      )
        ? nativeEquationStandardUncertainty ** 2
        : 0;
      const standaloneVarianceRows = standaloneComponents.map((component) => {
        const standardUncertainty = Math.abs(
          Number(
            component.contribution ??
              component.value_native ??
              component.value,
          ) || 0,
        );
        return {
          ...component,
          chartVariance: standardUncertainty ** 2,
        };
      });
      const inputGroups = groups.filter((group) => group.kind === "input");
      const expandEquationSourceRows = (row) => {
        const inputGroup = inputGroups.find(
          (group) =>
            (row.variable && group.variable === row.variable) ||
            (row.variableType && group.variableType === row.variableType),
        );
        const sourceRows = (inputGroup?.components || [])
          .map((component) => {
            const standardUncertainty = Math.abs(
              Number(
                getComponentStdUncertainty(component, inputGroup?.unit).value,
              ) || 0,
            );
            const quantity = Math.max(1, Number(component.quantity) || 1);
            return {
              ...component,
              name:
                component.name ||
                component.sourceDisplayName ||
                component.tmdeIdentity ||
                row.name,
              sourceVariance: standardUncertainty ** 2 * quantity,
            };
          })
          .filter((component) => component.sourceVariance > 0);
        const sourceVarianceTotal = sourceRows.reduce(
          (sum, component) => sum + component.sourceVariance,
          0,
        );
        if (sourceVarianceTotal <= 0 || sourceRows.length === 0) return [row];
        return sourceRows.map((component) => ({
          ...component,
          chartVariance:
            (component.sourceVariance / sourceVarianceTotal) *
            Math.max(0, Number(row.chartVariance) || 0),
        }));
      };

      if (method === "montecarlo") {
        const fallbackInfluences = calcResults?.monteCarlo?.influenceFractions || [];
        const rawInfluences = equationRows.map((row, index) =>
          Math.max(
            0,
            Number(row.influence ?? fallbackInfluences[index]) || 0,
          ),
        );
        const influenceTotal = rawInfluences.reduce(
          (sum, influence) => sum + influence,
          0,
        );
        const allocatedEquationRows = equationRows.map((row, index) => ({
            ...row,
            chartVariance:
              (influenceTotal > 0
                ? rawInfluences[index] / influenceTotal
                : 0) * equationVariance,
          }));
        const chartRows = [
          ...allocatedEquationRows.flatMap(expandEquationSourceRows),
          ...standaloneVarianceRows,
        ];
        return asChart(
          toChartData(chartRows, (row) => row.chartVariance),
          {
            unit: "",
            valueMode: "share",
            valueLabel: "Variance contribution",
            title: "Monte Carlo uncertainty contribution",
          },
        );
      }

      // Taylor propagation rows contain c_i * u_i in the derived point's
      // native unit. First find each row's relative share of the equation
      // variance, then allocate the ACTUAL equation variance back across those
      // rows. The reconciliation matters when correlation or nonlinear terms
      // make the equation result differ from the plain RSS of its displayed
      // first-order rows. Standalone final-budget sources then join the exact
      // same variance pool used by Monte Carlo.
      const taylorRows = equationRows.map((row) => {
        const contribution = Math.abs(Number(row.contribution) || 0);
        return { ...row, rawVariance: contribution ** 2 };
      });
      const taylorRowVariance = taylorRows.reduce(
        (sum, row) => sum + row.rawVariance,
        0,
      );
      const reconciledEquationVariance =
        equationVariance > 0 ? equationVariance : taylorRowVariance;
      const allocatedTaylorRows = taylorRows.map((row) => ({
          ...row,
          chartVariance:
            taylorRowVariance > 0
              ? (row.rawVariance / taylorRowVariance) *
                reconciledEquationVariance
              : 0,
        }));
      const chartRows = [
        ...allocatedTaylorRows.flatMap(expandEquationSourceRows),
        ...standaloneVarianceRows,
      ];
      return asChart(
        toChartData(chartRows, (row) => row.chartVariance),
        {
          unit: "",
          valueMode: "share",
          valueLabel: "Variance contribution",
          title: "Taylor series uncertainty contribution",
        },
      );
    }

    const sourceComponents = calcResults?.calculatedBudgetComponents || [];
    const sourceRows = sourceComponents.map((component) => {
      const standardUncertainty = Math.abs(
        Number(
          component.contribution ??
            component.value_native ??
            component.value,
        ) || 0,
      );
      const quantity = Math.max(1, Number(component.quantity) || 1);
      return {
        ...component,
        chartVariance: standardUncertainty ** 2 * quantity,
      };
    });
    return asChart(
      toChartData(sourceRows, (item) => item.chartVariance),
      {
        unit: "",
        valueMode: "share",
        valueLabel: "Variance contribution",
        title: "Uncertainty contribution",
      },
    );
  }, [
    budgetPropagationMethod,
    calcResults?.calculatedBudgetComponents,
    calcResults?.monteCarlo?.influenceFractions,
    contributionRevision,
    derivedUnit,
    groups,
    measurementType,
  ]);
  const isMonteCarlo = budgetPropagationMethod === "montecarlo";
  const setMonteCarloEnabled = (enabled) =>
    onPropagationMethodChange?.(enabled ? "montecarlo" : "equation");

  const renderPropagationControl = () => (
    <div
      className="budget-propagation-control"
      title="Choose Taylor Series or Monte Carlo uncertainty propagation"
    >
      <span className={`budget-propagation-label ${!isMonteCarlo ? "is-active" : ""}`}>
        Taylor Series
      </span>
      <label className="direction-toggle-switch">
        <input
          type="checkbox"
          checked={isMonteCarlo}
          aria-label="Use Monte Carlo approximation"
          onChange={(event) => setMonteCarloEnabled(event.target.checked)}
        />
        <span className="direction-toggle-slider"></span>
      </label>
      <span className={`budget-propagation-label ${isMonteCarlo ? "is-active" : ""}`}>
        Monte Carlo
      </span>
      <MonteCarloTrialsInput
        value={monteCarloTrials}
        onCommit={onMonteCarloTrialsChange}
        disabled={!isMonteCarlo}
      />
    </div>
  );
  // Coverage factor for the footnote — read from the SAME computed result the
  // expanded uncertainty above uses, never hardcoded. It already tracks the
  // configured confidence and any Type A repeatability that lowers the
  // effective DOF (which raises k via the Student-t quantile).
  return (
    <div className="budget-stack" style={measurementAreaColor ? { "--primary-color": measurementAreaAccent(measurementAreaColor) } : undefined}>
      {groups.map((group) => (
        <React.Fragment key={group.kind === "input" ? `input:${group.variableSymbol || group.variable || group.id}` : group.id}>
          <section className="budget-section-row">
            <div
              className={`budget-stack-section ${group.kind === "final" ? "final" : ""}`}
            >
              <div className="budget-section-title-row">
                <h4 className={group.kind === "input" && !group.variableType ? "budget-symbol-heading" : undefined}>{group.kind === "input" && !group.variableType
                  ? <>{budgetGroupLabel(group).replace(/\s+uncertainty budget$/i, "")} <span className="budget-heading-suffix">Uncertainty Budget</span></>
                  : budgetGroupLabel(group)}</h4>
                <div className="budget-section-title-actions">
                  {isDirect && group.kind === 'final' && !singleFileSharePoint && (
                    <label className="budget-uncertainty-display" title={relativeAvailable ? `Relative uncertainty is referenced to |${referencePoint.value} ${getUnitDisplayLabel(referencePoint.unit)}|. Error limits retain their entered units.` : 'Relative display requires a finite, nonzero test point with a known unit.'}>
                      <span>Display</span>
                      <select className="mini-select" aria-label="Uncertainty display" value={uncertaintyDisplayMode === 'ppm' && !relativeAvailable ? 'absolute' : uncertaintyDisplayMode}
                        onChange={event => onUncertaintyDisplayModeChange?.(event.target.value)}>
                        <option value="auto">Auto ({autoPpm && relativeAvailable ? 'ppm' : 'absolute'})</option>
                        <option value="absolute">Absolute</option>
                        <option value="ppm" disabled={!relativeAvailable}>Relative (ppm)</option>
                      </select>
                      {!relativeAvailable && <span className="budget-display-note">Relative unavailable at zero or an unset point</span>}
                    </label>
                  )}
                  {group.kind === "equation" && propagationWarnings.length > 0 && (
                    <span className="budget-range-warning" tabIndex={0} role="img"
                      aria-label={`Calculation warning: ${propagationWarnings.join(" ")}`}
                      title={propagationWarnings.join("\n\n")}>
                      <FontAwesomeIcon icon={faExclamationTriangle} />
                    </span>
                  )}
                  {group.kind === "equation" && !isDirect &&
                    renderPropagationControl()}
                  {group.kind === "equation"
                    ? renderEquationActions()
                    : canAddTmdeForGroup(group) && (
                      <>
                        {rangeWarnings(group).length > 0 && (
                          <span
                            className="budget-range-warning"
                            tabIndex={0}
                            title={rangeWarnings(group).map(w => `${w.name}: ${w.reason}`).join("\n\n")}
                            aria-label={rangeWarnings(group).map(w => `${w.name}: ${w.reason}`).join(" ")}
                          >
                            <FontAwesomeIcon icon={faExclamationTriangle} />
                          </span>
                        )}
                        <SymbolButton add
                          type="button"
                          className="btn-add-item"
                          data-tour="budget-add-component"
                          title="Add component to budget"
                          aria-label="Add component to budget"
                          aria-haspopup="dialog"
                          aria-expanded={Boolean(openBudgetScope && openBudgetScope.kind === group.kind && openBudgetScope.variableType === group.variableType)}
                          onClick={(event) =>
                            onAddTmdeToBudget(getGroupScope(group), event)
                          }
                         />
                      </>
                      )}
                </div>
              </div>
              <div
                className="budget-section-table-wrap"
                data-scoped-zoom-key="budget-table"
              >
                {group.kind === "equation"
                  ? renderEquationTable(group)
                  : renderComponentTable(group)}
              </div>
              {group.kind === "final" && calcResults && contributionChart && (
                <div className="budget-final-support">
                  {contributionChart && (
                    <Suspense
                      fallback={
                        <div className="budget-contribution-loading" role="status">
                          Loading contribution chart...
                        </div>
                      }
                    >
                      <PercentageBarGraph
                        color={measurementAreaColor}
                        data={contributionChart.data}
                        revision={contributionChart.revision}
                        unit={contributionChart.unit}
                        valueMode={contributionChart.valueMode}
                        valueLabel={contributionChart.valueLabel}
                        title={contributionChart.title}
                      />
                    </Suspense>
                  )}
                </div>
              )}
            </div>
            <div
              className="budget-results-zoom-surface"
              data-scoped-zoom-key="budget-results"
            >
              <div className="scoped-zoom-content">
                <ResultsCard
                  title={group === groups.at(-1) ? "Final Results" : "Results"}
                  results={displayResults(group)}
                  unit={group.kind === 'final' && displayInPpm ? 'ppm' : group.kind === "final" ? derivedUnit : group.unit || derivedUnit}
                  sigFigs={getGroupSigFigs(group)}
                  isFinal={group === groups.at(-1)}
                  useEffectiveDof={
                    (useEffectiveDofByGroup[groupDofKey(group)] ?? true) !== false
                  }
                  onToggleEffectiveDof={(checked) =>
                    handleToggleEffectiveDof(groupDofKey(group), checked)
                  }
                />
              </div>
            </div>
            {group === groups.at(-1) && (
              <div className="budget-decision-zoom-surface" data-scoped-zoom-key="budget-decision">
                <div className="scoped-zoom-content">
                  <DecisionRiskCards onShowBreakdown={onShowRiskBreakdown} results={riskResults} requiredPfa={riskRequirements?.reqPFA} formatValue={value => formatNumber(value, 4)} />
                </div>
              </div>
            )}
          </section>
        </React.Fragment>
      ))}
    </div>
  );
};

export default UncertaintyBudgetTable;
