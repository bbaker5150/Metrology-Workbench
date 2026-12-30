import { groupDigits } from "../../../utils/digitGrouping";
import SymbolButton from "../../../components/common/SymbolButton";
import StackedToleranceSummary from "./StackedToleranceSummary";
import { choosePointRange, isManualPointTolerance, samePointRange } from "../../../utils/pointUutRange";
import InstrumentSpecificationsButton from "../../instruments/components/InstrumentSpecificationsButton";
import InstrumentTableViewMenu, { useInstrumentTableView } from "./InstrumentTableViewMenu";
import useBlankInstrumentEscape from "../../../hooks/useBlankInstrumentEscape";
import useInstrumentSpecificationsEscape from "../../../hooks/useInstrumentSpecificationsEscape";
import useBudgetPickerPosition from "../../../hooks/useBudgetPickerPosition";
import { instrumentForRole } from '../../../utils/acShuntInstrumentRole';
import { isAutomaticFullScale, patchInstrumentRange, rangeMaximum } from "../../../utils/instrumentFullScale";
import { InstrumentTableViewport, InstrumentDeleteAction } from "./InstrumentTableActions";
import { consecutiveCellGroup } from "../../../utils/consecutiveCellGroup";
import { cutQualifierRows, formatQualifierValue, formatQualifierPath, editQualifierRange, instrumentQualifierDepth, instrumentQualifierNames, qualifierAt, qualifierDepth, qualifierGroupKey, createInstrumentRangeViewCache } from "../../../utils/qualifierRanges";
import { measurementPreview } from '../../../utils/measurementPreview';
import { measurementAreaAccent } from "../../../utils/measurementAreaColors";
import { newMeasurementAreaColor } from "../../../utils/measurementAreaGrouping";
import MeasurementAreaEmptyHint from "../../../components/common/MeasurementAreaEmptyHint";
import UncertaintyTypeMenu from "./UncertaintyTypeMenu";
import { switchBudgetUncertaintyKind } from "../utils/switchBudgetUncertaintyKind";
import DynamicUncertaintyFields from "./DynamicUncertaintyFields";
import { instrumentUncertaintySources, withInstrumentUncertaintySources } from "../../../utils/instrumentUncertaintySources";
import { FLUSH_EDITORS } from "../../../hooks/usePageExitRecovery";
import { resolveY5020Resolution } from "../../../utils/y5020Resolution";
import { readEditorDraft, saveEditorDraft, clearEditorDraft } from "../../../utils/editorRecovery";
import { BUDGET_COMPONENT_MIME, associateBudgetComponent, canUseInstrumentBudgetComponent, instantiateInstrumentBudgetComponent } from "../../../utils/instrumentBudgetComponents";
import { inputSymbol, inputBinding } from "../../../utils/budgetScope";
import useExclusiveMenu from "../../../hooks/useExclusiveMenu";
import { claimWorkspaceClipboard, ownsWorkspaceClipboard } from "../../../utils/workspaceClipboard";
import { getPointRequirements } from "../../../utils/pointRequirements";
import { formatPointLimit, matchingResolution } from "../../../utils/pointLimitDisplay";
import { claimWorkspaceSelection, WORKSPACE_SELECTION_EVENT } from "../../../utils/workspaceSelection";
import GrowingNumericInput from "../../../components/common/GrowingNumericInput";
import BiasValueEditor from "../../../components/common/BiasValueEditor";
import CustomUnitDialog from "../../../components/common/CustomUnitDialog";
import { useSessionUnits } from "../../../context/SessionUnitsContext";
import RangeSummaryLabel from "../../../components/common/RangeSummaryLabel";
import PointRiskVisualizer from "./PointRiskVisualizer";
import LegacyPointBiasNotice from "./LegacyPointBiasNotice";
import { measureTableColumnWidths } from "../../../utils/measureTableColumnWidths";
import { setInstrumentDragPreview } from "../../../utils/instrumentDragPreview";
import { libraryInstrumentDropHandlers } from "../../../utils/libraryInstrumentDrag";
import { instrumentRowSelectionFromEvent } from "../../../utils/instrumentCellSelection";
import { SI_PREFIX_OPTIONS, prefixedUnitKey } from "../../../utils/siPrefixes";
import { updateSharedDynamicDefinition } from "../../../utils/riskCompute";
import { isEmptyDefinition, resolveDynamicComponent, availableDynamicDefinitions, canUseDynamicDefinition, createDynamicDefinition, dynamicDefinitionLabel, removeDynamicDefinitionFromPicker, validateBudgetEquation } from "../../../utils/dynamicBudgetComponents";
import { budgetUnitMismatch } from "../../../utils/incompleteBudget";
import MeasurementAreaEntry from "../../../components/common/MeasurementAreaEntry";
import { showFirstInstrumentHint } from "../../../utils/instrumentOnboarding";
/**
 * src/features/analysis/components/UncertaintyPanel.jsx
 */
import { formatInstrumentIdentity, formatErrorSourceDescription, formatTmdeBudgetLabel, getUutDescription } from "../../../utils/instrumentIdentity";
import React, {
  useState,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useCallback,
} from "react";
import ReactDOM from "react-dom";
import * as math from "../../../utils/equationMath";
import katex from "katex";
import "katex/dist/katex.min.css";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import {
  faPlus,
  faPen,
  faTrashAlt,
  faExclamationTriangle,
  faCheckCircle,
  faTimesCircle,
  faMicroscope,
  faCube,
  faArrowRight,
  faRulerCombined,
  faTools,
  faBookOpen,
  faFileLines,
  faUser,
  faClock,
  faLinkSlash,
  faChevronDown,
  faChevronRight,
  faCopy,
  faPaste,
  faScissors,
  faFlask,
  faRedo,
  faArrowUp,
  faArrowDown,
} from "@fortawesome/free-solid-svg-icons";
import ContextMenu from "../../../components/common/ContextMenu";
import useInstrumentTableLayout from "../../../hooks/useInstrumentTableLayout";
import usePointerResize from "../../../hooks/usePointerResize";

import { getBudgetRangeWarnings } from "../../../utils/pointDiagnostics";
import { resizeTableColumn } from "../../../utils/fillTrailingColumn";
import useTableSizeHistory, { TABLE_SIZE_RESET_EVENT } from "../../../hooks/useTableSizeHistory";
export { getBudgetRangeWarnings } from "../../../utils/pointDiagnostics";
import { formatRangeLabel } from "../../../utils/rangeFormatting";
import { getNextInstrumentSelection } from "../../../utils/instrumentSelection";
import { reorderInstrumentRows, instrumentDropPosition } from "../../../utils/instrumentReorder";
import {
  assessRangeCompatibility,
} from "../../../utils/tmdeCompatibility";
import { resolvePointAreaId } from "../../../utils/areaWorkspace";
import {
  makeFunctionKey,
  instrumentFunctions,
  instrumentMatchesSearch,
} from "../../../utils/functionGrouping";
import {
  measurementAreaKeyOf,
  resolveSessionMeasurementAreas,
  instrumentMeasurementAreas,
  instrumentHasMeasurementArea,
  renameMeasurementArea,
  setMeasurementAreaColor,
  migrateMeasurementAreas,
  getMeasurementAreaDependencies,
  getMeasurementAreaDeletionConfirmationMessage,
  deleteMeasurementArea,
} from "../../../utils/measurementAreaGrouping";
import {
  detailSectionOrderValue,
  moveDetailSection,
  normalizeDetailSectionOrder,
} from "../../../utils/detailSectionOrder";
import { getInstrumentRangeRows, isDraftInstrumentRange } from "../../../utils/instrumentFunctionSelection";
import { getAnchoredMenuPlacement, getDocumentZoom } from "../../../utils/anchoredMenuPosition";
import { rankUnitOptions } from "../../../utils/unitSearch";
import {
  rebindTmdeInstancesToMaster,
  refreshTmdeInstancesFromMasters,
  tmdeInstanceMatchesMaster,
} from "../../../utils/tmdeReconcile";

// Shared, engine-verified f(x) symbol catalog (see utils/equationSymbols.js).
import { symbolCategories } from "../../../utils/equationSymbols";

// Sub-components
import UncertaintyBudgetTable from "./UncertaintyBudgetTable";
import EquationLibraryMenu from "./EquationLibraryMenu";
import {
  validateEquation,
  extractEquationVariables,
  stripEquationPrefix,
} from "../../../utils/equationValidation";
import {
  equationTexOptions,
  formatEquationVariableSymbol,
} from "../../../utils/equationPresentation";

// Utils
import {
  getToleranceSummary,
  selectGreatestTolerance,
  getToleranceErrorSummary,
  getAbsoluteLimits,
  fullScaleInUnit,
  calculateUncertaintyFromToleranceObject,
  effectiveFloorTerm,
  canonicalUnit,
  convertPpmToUnit,
  getUnitDisplayLabel,
  getUniqueUnitDisplayLabels,
  getUniqueUnits,
  unitSystem,
  unitCategories,
  errorDistributions,
  resolveErrorDistribution,
  DISTRIBUTION_NOT_SET,
} from "../../../utils/uncertaintyMath";
import {
  oldErrorDistributions,
  getBudgetComponentsFromTolerance,
  getUutResolutionComponent,
  resolveInstrumentTypeB,
} from "../utils/budgetUtils";
import { normalizeInlineManualComponent } from "../utils/manualComponentUtils";
import {
  computeSyncState,
  buildValidatedSnapshot,
  diffFromSnapshot,
  isValidatedLinked,
} from "../../../utils/instrumentSync";
import { formatInstrumentSyncError } from "../../../utils/instrumentSyncError";
import { floorMagnitudeText, floorBoundText, floorBoundsAreSymmetric } from "../../../utils/floorToleranceNotation";
import { v4 as uuidv4 } from "uuid";
import useInstrumentSync from "../../../hooks/useInstrumentSync";
import TypeBComponentsEditor from "../../instruments/components/TypeBComponentsEditor";
import InlineMenuSelect from "../../../components/common/InlineMenuSelect";



// Cross-view clipboard for cut/copy/paste of UUT/TMDE instrument rows. Kept at
// module scope (not React state) so a copy in one table view can be pasted in
// another, and so it doesn't trigger re-renders on its own.
//   { mode: "copy"|"cut", detached, items: [{ kind, item, sourceFunctionKey }] }
let instrumentClipboard = null;

// The active clipboard payload is either an instrument or a range. Copying
// either clears the other, so shortcuts and menus always paste the latest copy.
// Range payload: { kind: "uut"|"tmde", range, ranges: [{ range, customFields }] }
let rangeClipboard = null;
const currentInstrumentClipboard = () => ownsWorkspaceClipboard("instrument") ? instrumentClipboard : null;
const currentRangeClipboard = () => ownsWorkspaceClipboard("range") ? rangeClipboard : null;

export const insertAfterId = (rows, row, targetId, idOf = candidate => candidate.id) => {
  const index = rows.findIndex(candidate => String(idOf(candidate)) === String(targetId));
  const next = [...rows];
  next.splice(index < 0 ? next.length : index + 1, 0, row);
  return next;
};

const clipboardEntries = clip => clip.items || [{ kind: clip.kind, item: clip.item, sourceFunctionKey: clip.sourceFunctionKey }];

export const cutInstrumentsFromSession = (session, entries) => {
  const next = { ...session };
  for (const entry of entries) {
    const key = entry.kind === "uut" ? "uuts" : "tmdes";
    const sourceKey = makeFunctionKey(entry.sourceFunctionKey || instrumentMeasurementAreas(entry.item)[0]?.key);
    next[key] = (next[key] || []).flatMap(row => {
      if (!sameId(row.id, entry.item.id)) return [row];
      if (entry.selectedRangeIds?.length) {
        const remaining = getInstrumentRangeRows(row).map(range => String(range.rangeId ?? range.id)).filter(id => !entry.selectedRangeIds.includes(id));
        if (remaining.length) return [instrumentWithSelectedRanges(row, remaining)];
      }
      const areas = instrumentMeasurementAreas(row).filter(area => area.key !== sourceKey);
      return areas.length ? [{ ...row, measurementAreaNames: areas.map(area => area.name) }] : [];
    });
  }
  return next;
};

export const pasteInstrumentIntoSession = (session, clip, kind, areaKey, targetId) => {
  const area = resolveSessionMeasurementAreas(session).find(a =>
    a.key === areaKey || String(a.id) === String(areaKey));
  const entries = clipboardEntries(clip);
  let next = clip.mode === "cut" && !clip.detached ? cutInstrumentsFromSession(session, entries) : { ...session };
  const listKey = kind === "uut" ? "uuts" : "tmdes";
  const added = [];
  let anchor = targetId || (next[listKey] || []).filter(x => instrumentHasMeasurementArea(x, area?.key)).at(-1)?.id;
  for (const entry of entries) {
    let row = buildPastedInstrumentRow(entry.item, kind, area, clip.mode);
    // If a membership remains elsewhere, the destination needs an independent
    // row and definition. Reusing its ID links selection across the areas.
    const existing = [...(next.uuts || []), ...(next.tmdes || [])]
      .some(item => sameId(item.id, row.id));
    if (existing) row = buildPastedInstrumentRow(entry.item, kind, area, "copy");
    const rows = (next[listKey] || []).filter(item => !sameId(item.id, row.id));
    next[listKey] = insertAfterId(rows, row, anchor);
    added.push(row);
    anchor = row.id;
  }
  return { session: next, row: added.at(-1), rows: added };
};

export const instrumentWithSelectedRanges = (item, ids) => {
  if (!ids?.length) return item;
  const selected = new Set(ids.map(String));
  const filter = ranges => ranges?.filter(range => selected.has(String(range.rangeId ?? range.id)));
  const definition = item.instrument;
  return { ...item,
    ...(item.ranges ? { ranges: filter(item.ranges) } : {}),
    ...(definition ? { instrument: { ...definition,
      ...(definition.ranges ? { ranges: filter(definition.ranges) } : {}),
      ...(definition.functions ? { functions: definition.functions.map(fn => ({ ...fn, ranges: filter(fn.ranges) })).filter(fn => fn.ranges?.length) } : {}),
    } } : {}),
    rangeCustomFields: Object.fromEntries(Object.entries(item.rangeCustomFields || {}).filter(([id]) => selected.has(id))),
  };
};

const selectedInstrumentEntries = (session, selectedUuts, selectedTmdes, kind, item, sourceKey, areaByRow) => {
  const selected = kind === "uut" ? selectedUuts : selectedTmdes;
  if (!selected.some(id => sameId(id, item.id))) return [{ kind, item, sourceFunctionKey: sourceKey || instrumentMeasurementAreas(item)[0]?.key }];
  return [["uut", selectedUuts, session.uuts], ["tmde", selectedTmdes, session.tmdes]].flatMap(([rowKind, ids, rows]) =>
    (rows || []).filter(row => ids.some(id => sameId(id, row.id))).map(row => ({
      kind: rowKind, item: row,
      sourceFunctionKey: rowKind === kind && sameId(row.id, item.id) ? sourceKey || instrumentMeasurementAreas(row)[0]?.key : areaByRow[`${rowKind}:${row.id}`] || instrumentMeasurementAreas(row)[0]?.key,
    })));
};

const pasteAreaFromEvent = (event, item) =>
  event.currentTarget?.closest?.("[data-measurement-area]")?.dataset.measurementArea ||
  event.target?.closest?.("[data-measurement-area]")?.dataset.measurementArea ||
  instrumentMeasurementAreas(item)[0]?.key;

// Build a pasted instrument row. "copy" gets fresh ids (a true duplicate);
// "cut" preserves the original id (a move) and is applied to the source row.
const buildPastedInstrumentRow = (src, kind, area, mode) => {
  const areaFields =
    kind === "uut"
      ? {
          description: src.description || src.name || src.instrument?.description || "",
          measurementAreaNames: area ? [area.name] : instrumentMeasurementAreas(src).map(a => a.name),
          measurementAreaId: area ? area.id : "",
          measurementArea: area ? area.name : "",
          measurementAreaColor: area ? area.color : "",
        }
      : {
          name: src.name || src.description || src.instrument?.description || "",
          isInstrumentBased: Boolean(src.instrument) || src.isInstrumentBased,
          measurementAreaNames: area ? [area.name] : instrumentMeasurementAreas(src).map(a => a.name),
          measurementAreaId: area ? area.id : "",
          measurementArea: area ? area.name : "",
        };
  const nestedArea =
    kind === "tmde"
      ? {
          measurementArea: area ? area.name : src.instrument?.measurementArea || "",
          measurementAreaColor: area
            ? area.color
            : src.instrument?.measurementAreaColor || "",
        }
      : {};
  if (mode === "cut") {
    return {
      ...src,
      ...areaFields,
      instrument: src.instrument
        ? { ...src.instrument, ...nestedArea }
        : src.instrument,
    };
  }
  const copiedRowId = uuidv4();
  const sourceDefinition = src.instrument || null;
  const sourceDefinitionId = sourceDefinition?.id;
  const copiedDefinitionId = sourceDefinition ? uuidv4() : null;
  const isLocalCopy = !sourceDefinition || sourceDefinition.scope !== "validated";
  const copiedRow = {
    ...src,
    id: copiedRowId,
    ...areaFields,
    instrument: sourceDefinition
      ? { ...sourceDefinition, id: copiedDefinitionId, scope: sourceDefinition.scope || (isValidatedLinked(sourceDefinition) ? "local" : "session"), ...nestedArea }
      : sourceDefinition,
  };

  // Session rows and older imports often use self-referential aliases. Carrying
  // those aliases into a copied row makes reconciliation treat the original and
  // copy as one instrument even though their row/definition ids are different.
  if (String(src.sourceId ?? "") === String(src.id ?? "")) {
    copiedRow.sourceId = copiedRowId;
  }
  ["definitionId", "instrumentId", "sourceInstrumentId"].forEach((key) => {
    if (
      sourceDefinitionId !== undefined &&
      sourceDefinitionId !== null &&
      String(src[key] ?? "") === String(sourceDefinitionId)
    ) {
      copiedRow[key] = copiedDefinitionId;
    }
  });
  if (
    copiedRow.sourceInstrument &&
    sourceDefinitionId !== undefined &&
    String(copiedRow.sourceInstrument.id ?? "") === String(sourceDefinitionId)
  ) {
    copiedRow.sourceInstrument = {
      ...copiedRow.sourceInstrument,
      id: copiedDefinitionId,
    };
  }
  if (
    isLocalCopy && copiedRow.instrument &&
    sourceDefinitionId !== undefined &&
    String(copiedRow.instrument.sourceId ?? "") === String(sourceDefinitionId)
  ) {
    copiedRow.instrument.sourceId = copiedDefinitionId;
  }

  // A copied local instrument is a new local library record, not another row
  // for the original record. Preserve shared sourceId lineage for future sync,
  // but remove the local record aliases used to synchronize session roles.
  if (isLocalCopy) {
    delete copiedRow.libraryInstrumentId;
    if (copiedRow.instrument) delete copiedRow.instrument.libraryInstrumentId;
  }

  return copiedRow;
};

// Library-search dropdown shown under the description make/model fields.
// Portaled to <body> with fixed positioning so the cell's overflow:hidden
// (App.css) can't clip it. Position/top/left are set inline at render.
const buildGroupedUnitOptions = () => {
  const allSupportedUnits = getUniqueUnits(Object.keys(unitSystem.units));
  const options = [{ label: "General", options: [{ value: "", label: "Units" }] }];
  const usedUnits = new Set();

  Object.entries(unitCategories).forEach(([category, units]) => {
    const validUnits = getUniqueUnits(units).filter((unit) =>
      allSupportedUnits.includes(unit),
    );
    if (validUnits.length > 0) {
      options.push({
        label: category,
        options: validUnits.map((unit) => {
          usedUnits.add(unit);
          return { value: unit, label: getUnitDisplayLabel(unit) };
        }),
      });
    }
  });

  const leftovers = allSupportedUnits
    .filter((unit) => !usedUnits.has(unit))
    .sort()
    .map((unit) => ({ value: unit, label: getUnitDisplayLabel(unit) }));

  if (leftovers.length > 0) options.push({ label: "Other", options: leftovers });
  return options;
};

const unitKeyFromParts = (base, prefix = "") => {
  const key = prefixedUnitKey(base, prefix);
  return unitSystem.units[key]?.prefixBase === base ? key : `${prefix}(${base})`;
};

const buildUnitPartModel = () => {
  const allSupportedUnits = Object.keys(unitSystem.units);
  const supportedUnitSet = new Set(allSupportedUnits);
  const scalableByUnit = new Map();
  const baseOptionsByCategory = [{ label: "General", options: [{ value: "Units", unit: "", label: "Units", scalable: true }] }];
  const usedBaseUnits = new Set(["Units"]);
  const usedScalableUnits = new Set();

  allSupportedUnits.forEach(unit => {
    const definition = unitSystem.units[unit];
    const base = definition.prefixBase || unit;
    scalableByUnit.set(unit, { base, prefix: definition.prefixKey || "", defaultPrefix: "", prefixes: SI_PREFIX_OPTIONS.map(option => option.key) });
    usedScalableUnits.add(unit);
  });

  Object.entries(unitCategories).forEach(([category, units]) => {
    const categoryOptions = [];
    units.forEach((unit) => {
      if (!supportedUnitSet.has(unit)) return;
      const scalable = scalableByUnit.get(unit);
      const base = scalable?.base || unit;
      const key = base;
      if (usedBaseUnits.has(key)) return;
      usedBaseUnits.add(key);
      categoryOptions.push({
        value: base,
        label: getUnitDisplayLabel(base),
        category,
        scalable: Boolean(scalable),
        unit,
      });
    });
    if (categoryOptions.length > 0) {
      baseOptionsByCategory.push({ label: category, options: categoryOptions });
    }
  });

  const knownBaseValues = new Set(
    baseOptionsByCategory.flatMap((group) => group.options.map((option) => option.value)),
  );
  const leftovers = [...new Set(allSupportedUnits.map(unit => scalableByUnit.get(unit)?.base || unit))]
    .filter((unit) => !knownBaseValues.has(unit))
    .sort()
    .map((unit) => ({
      value: unit,
      label: getUnitDisplayLabel(unit),
      category: "Other",
      scalable: true,
      unit,
    }));

  if (leftovers.length > 0) {
    baseOptionsByCategory.push({ label: "Other", options: leftovers });
  }

  return { baseOptionsByCategory, scalableByUnit };
};

const normalizeUnitToken = (unit) =>
  String(unit || "")
    .trim()
    .replace(/[₀０]/g, "0")
    .replace(/[₁１]/g, "1")
    .replace(/[₂２]/g, "2")
    .replace(/[³₃３]/g, "3")
    .replace(/[µμ]/g, "u")
    .replace(/Ω/g, "Ohm")
    .replace(/Ω/g, "Ohm")
    .replace(/°/g, "deg")
    .replace(/[·⋅]/g, "-")
    .replace(/\s+/g, "")
    .replace(/\.$/, "")
    .replace(/h20/gi, "h2o")
    .toLowerCase();

const resolveUnitOption = (flatUnitOptions, value) => {
  const raw = canonicalUnit(String(value || "").trim());
  if (!raw) return flatUnitOptions.find(option => option.value === "") || null;
  const normalized = normalizeUnitToken(raw);
  return (
    flatUnitOptions.find((option) => option.value === raw) ||
    flatUnitOptions.find(
      (option) =>
        normalizeUnitToken(option.value) === normalized ||
        normalizeUnitToken(option.label) === normalized,
    ) ||
    null
  );
};

export const UnitSelect = ({
  value = "",
  onChange,
  onTab,
  ariaLabel = "Unit",
  width = null,
  compact = false,
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [menuRect, setMenuRect] = useState(null);
  const [menuAccentColor, setMenuAccentColor] = useState("");
  const [activeBase, setActiveBase] = useState("");
  const [customDialogOpen, setCustomDialogOpen] = useState(false);
  const { customUnits, addCustomUnit } = useSessionUnits();
  const rootRef = useRef(null);
  const searchRef = useRef(null);
  const selectedRef = useRef(null);
  const activeRef = useRef(null);
  const groupedUnitOptions = useMemo(() => buildGroupedUnitOptions(), []);
  const flatUnitOptions = useMemo(
    () => groupedUnitOptions.flatMap((group) => group.options || []),
    [groupedUnitOptions],
  );
  const selectedOption = resolveUnitOption(flatUnitOptions, value);
  const selectedUnit = selectedOption?.value || value || "";
  const { baseOptionsByCategory: standardBaseOptions, scalableByUnit } = useMemo(() => buildUnitPartModel(), []);
  const baseOptionsByCategory = useMemo(() => [...standardBaseOptions,
    { label: "Custom unit", options: customUnits.map(unit => ({ value: unit, unit, label: unit })) },
  ], [standardBaseOptions, customUnits]);
  const scalableByBase = useMemo(() => {
    const byBase = new Map();
    scalableByUnit.forEach((model) => {
      if (!byBase.has(model.base)) byBase.set(model.base, model);
    });
    return byBase;
  }, [scalableByUnit]);
  const selectedModel = scalableByUnit.get(selectedUnit || "Units");
  const selectedBase = selectedModel?.base || selectedUnit;
  const selectedPrefix = selectedModel?.prefix || "";
  const flatBaseOptions = useMemo(
    () => baseOptionsByCategory.flatMap((group) => group.options || []),
    [baseOptionsByCategory],
  );
  const selectedBaseOption =
    flatBaseOptions.find((option) => option.value === selectedBase) ||
    flatBaseOptions.find((option) => option.unit === selectedUnit) ||
    null;
  // One ranked list rather than a stack of function groups: a search puts the
  // units that answer it at the top, and each row names its own function.
  const visibleOptions = useMemo(
    // Prefixes have their own control. Search uses the same base-only choices
    // as browsing, rather than reintroducing mV/µV as separate units.
    () => rankUnitOptions(baseOptionsByCategory, query),
    [baseOptionsByCategory, query],
  );
  const unitWidth = `${Math.max(4, (selectedBaseOption?.label || selectedOption?.label || value || "Units").length) + 3}ch`;
  const prefixOptions = selectedModel
    ? selectedModel.prefixes
        .map((prefix) => SI_PREFIX_OPTIONS.find((option) => option.key === prefix))
        .filter(Boolean)
    : [];
  // Range rows have to share a fixed table cell with one or two numeric
  // bounds. Keep that context deliberately compact while preserving the full
  // "Base" label and chevron; other unit selectors retain their roomier size.
  const prefixSelectWidth = selectedModel ? (compact ? "70px" : "74px") : "58px";
  const positionMenu = useCallback(() => {
    const rect = (rootRef.current?.querySelector(".inline-unit-base-button") || rootRef.current)?.getBoundingClientRect();
    const accentColor = rootRef.current
      ? window
          .getComputedStyle(rootRef.current)
          .getPropertyValue("--function-input-accent")
          .trim()
      : "";
    setMenuAccentColor(accentColor);
    if (rect) {
      const zoom = getDocumentZoom();
      setMenuRect(getAnchoredMenuPlacement({
        anchorRect: { top: rect.top / zoom, bottom: rect.bottom / zoom, left: rect.left / zoom, right: rect.right / zoom },
        viewportWidth: window.innerWidth / zoom,
        viewportHeight: window.innerHeight / zoom,
        preferredWidth: Math.max(rect.width / zoom, 240),
        preferredMaxHeight: 320,
        gap: 4,
      }));
    }
  }, []);
  const openMenu = (initialQuery = "") => {
    positionMenu();
    setQuery(initialQuery);
    setActiveBase(initialQuery ? "" : selectedBase);
    setIsOpen(true);
  };
  const closeMenu = () => setIsOpen(false);
  useExclusiveMenu(isOpen, closeMenu);
  useLayoutEffect(() => {
    if (!isOpen) return undefined;
    positionMenu();
    const observer = typeof ResizeObserver === "function" ? new ResizeObserver(positionMenu) : null;
    for (const element of [rootRef.current, rootRef.current?.closest("table")]) if (element) observer?.observe(element);
    window.addEventListener("scroll", positionMenu, true);
    window.addEventListener("resize", positionMenu);
    return () => {
      observer?.disconnect();
      window.removeEventListener("scroll", positionMenu, true);
      window.removeEventListener("resize", positionMenu);
    };
  }, [isOpen, positionMenu]);
  const focusBaseControl = () => {
    rootRef.current
      ?.querySelector(".inline-unit-base-button")
      ?.focus({ preventScroll: true });
  };
  const chooseBaseUnit = (option) => {
    if (option.scalable) {
      const model = scalableByBase.get(option.value);
      onChange(option.value === "Units" ? "" : unitKeyFromParts(option.value, model?.defaultPrefix || ""));
    } else {
      onChange(option.unit || option.value);
    }
    closeMenu();
    // The option list is portaled to <body>. Once it unmounts, explicitly
    // return keyboard focus to the unit trigger so Tab continues the range
    // entry chain instead of falling back to the document body.
    focusBaseControl();
  };
  const choosePrefix = (prefix) => {
    if (!selectedModel) return;
    onChange(selectedModel.base === "Units" && !prefix ? "" : unitKeyFromParts(selectedModel.base, prefix));
  };
  const handleTab = (event) => {
    if (event.key !== "Tab" || event.shiftKey || !onTab) return;
    // A scalable unit has a second, native prefix control. Let Tab move from
    // the base-unit button to that control; the prefix control owns the final
    // Tab that advances into tolerance editing.
    if (selectedModel && event.currentTarget.classList.contains("inline-unit-base-button")) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    closeMenu();
    onTab(event);
  };
  const handleBaseKeyDown = (event) => {
    if (event.key === "Tab") {
      handleTab(event);
      return;
    }
    if (
      event.key.length !== 1 ||
      event.ctrlKey ||
      event.metaKey ||
      event.altKey
    ) {
      return;
    }
    // Let users type a unit immediately after tabbing onto the base control.
    // The menu opens with that first character already in its search field;
    // subsequent characters are handled by the focused search input normally.
    event.preventDefault();
    event.stopPropagation();
    if (isOpen) setQuery((current) => `${current}${event.key}`);
    else openMenu(event.key);
  };

  useEffect(() => {
    if (!isOpen) return undefined;
    const onPointerDown = (event) => {
      const target = event.target;
      if (
        rootRef.current?.contains(target) ||
        target?.closest?.(".inline-unit-menu")
      ) {
        return;
      }
      closeMenu();
    };
    document.addEventListener("mousedown", onPointerDown);
    return () => document.removeEventListener("mousedown", onPointerDown);
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    if (
      visibleOptions.length > 0 &&
      !visibleOptions.some((option) => option.value === activeBase)
    ) {
      setActiveBase(visibleOptions[0].value);
    }
  }, [activeBase, isOpen, visibleOptions]);

  useLayoutEffect(() => {
    if (!isOpen) return;
    searchRef.current?.focus({ preventScroll: true });
    (activeRef.current || selectedRef.current)?.scrollIntoView?.({ block: "nearest" });
  }, [activeBase, isOpen, query]);

  return (
    <div
      ref={rootRef}
      className={`inline-unit-select${selectedModel ? " inline-unit-split-select" : ""}${compact ? " inline-unit-select--compact" : ""}`}
      onMouseDown={(e) => e.stopPropagation()}
      aria-label={ariaLabel}
      style={{
        "--inline-unit-width": width || unitWidth,
        "--inline-prefix-width": prefixSelectWidth,
      }}
    >
      <button
        type="button"
        className={`inline-unit-combobox inline-unit-base-button${isOpen ? " is-open" : ""}`}
        aria-label={`${ariaLabel} base unit`}
        aria-haspopup="listbox"
        aria-expanded={isOpen}
        title={selectedBaseOption?.label || selectedOption?.label || value || "Unit"}
        onMouseDown={event => {
          // Keep the range input focused until the portaled search is mounted.
          // A native blur can commit/reflow the first row before its click,
          // removing the trigger and turning that press into a click-away.
          if (event.button === 0) event.preventDefault();
        }}
        onClick={(e) => {
          e.stopPropagation();
          if (isOpen) closeMenu();
          else openMenu();
        }}
        onKeyDown={handleBaseKeyDown}
      >
        <span>{selectedBaseOption?.label || selectedOption?.label || value || "Unit"}</span>
        <FontAwesomeIcon icon={faChevronDown} size="xs" />
      </button>
      {selectedModel && (
        <InlineMenuSelect
          value={selectedPrefix}
          options={prefixOptions.map((prefix) => ({
            value: prefix.key,
            label: prefix.label,
            shortLabel: prefix.shortLabel,
            power: prefix.power,
          }))}
          ariaLabel={`${ariaLabel} prefix`}
          title="Unit prefix"
          prefixTable
          onChange={choosePrefix}
          onTab={onTab ? handleTab : undefined}
          width={prefixSelectWidth}
          menuWidth={300}
          className="inline-unit-prefix-select"
        />
      )}
      {isOpen &&
        menuRect &&
        ReactDOM.createPortal(
          <div
            className="inline-unit-menu"
            style={{
              top: menuRect.top,
              bottom: menuRect.bottom,
              left: menuRect.left,
              width: menuRect.width,
              maxHeight: menuRect.maxHeight,
              ...(menuAccentColor
                ? { "--function-input-accent": menuAccentColor }
                : {}),
            }}
            onMouseDown={(e) => e.stopPropagation()}
            onClick={(e) => e.stopPropagation()}
          >
            <input
              ref={searchRef}
              className="inline-unit-search"
              value={query}
              placeholder="Search units..."
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.nativeEvent.isComposing) return;
                e.stopPropagation();
                if (e.key === "Tab") {
                  closeMenu();
                  focusBaseControl();
                  return;
                }
                if (e.key === "Escape") {
                  e.preventDefault();
                  closeMenu();
                  focusBaseControl();
                  return;
                }
                if (e.key === "ArrowDown" || e.key === "ArrowUp") {
                  e.preventDefault();
                  if (visibleOptions.length === 0) return;
                  const currentIndex = Math.max(
                    0,
                    visibleOptions.findIndex((option) => option.value === activeBase),
                  );
                  const offset = e.key === "ArrowDown" ? 1 : -1;
                  const nextIndex =
                    (currentIndex + offset + visibleOptions.length) % visibleOptions.length;
                  setActiveBase(visibleOptions[nextIndex].value);
                  return;
                }
                if (e.key === "Enter") {
                  e.preventDefault();
                  const activeOption =
                    visibleOptions.find((option) => option.value === activeBase) ||
                    visibleOptions[0];
                  if (activeOption) chooseBaseUnit(activeOption);
                }
              }}
            />
            <div className="inline-unit-options" role="listbox" aria-label={ariaLabel}
              style={{ maxHeight: Math.max(1, menuRect.maxHeight - 90) }}
            >
              {visibleOptions.length === 0 ? (
                <div className="inline-unit-empty">No matching units</div>
              ) : (
                visibleOptions.map((option) => {
                  const isSelected = option.value === selectedBase;
                  const isActive = option.value === activeBase;
                  return (
                    <button
                      key={option.value}
                      ref={isActive ? activeRef : isSelected ? selectedRef : null}
                      type="button"
                      role="option"
                      aria-selected={isSelected}
                      className={`inline-unit-option${isSelected ? " is-selected" : ""}${
                        isActive ? " is-active" : ""
                      }`}
                      onMouseEnter={() => setActiveBase(option.value)}
                      onClick={() => chooseBaseUnit(option)}
                    >
                      <span>{option.label}</span>
                      {/* The unit key used to sit here, which just repeated the
                          label. Its function is the useful thing to know. */}
                      <small>{option.functionName}</small>
                    </button>
                  );
                })
              )}
            </div>
            <button type="button" className="inline-unit-option inline-unit-custom-action"
              onClick={() => { setCustomDialogOpen(true); closeMenu(); }}>Custom</button>
          </div>,
          document.body,
        )}
      <CustomUnitDialog isOpen={customDialogOpen} onClose={() => { setCustomDialogOpen(false); focusBaseControl(); }}
        onSelect={expression => { addCustomUnit(expression); onChange(expression); setCustomDialogOpen(false); closeMenu(); focusBaseControl(); }} />
    </div>
  );
};

// Read/write a UUT/TMDE's tolerance for a specific range, matched by range id.
// The summary tables edit the INSTRUMENT's range spec directly (range.tolerances)
// — this is the canonical spec, distinct from per-point overrides (a detail-view
// concern). Handles the common instrument.functions[].ranges[] shape plus the
// instrument.ranges / item.ranges / single-default fallbacks.
const sameId = (a, b) => String(a) === String(b);
// Range rows are normalized for display by getInstrumentRangeRows. Older
// session records identify the same row with `rangeId` while the inline editor
// writes newly-created rows with `id`; all range reads/writes must resolve both
// forms or an edit can land on the synthetic fallback instead of the row the
// user is looking at.
export const rangeIdOf = (range = {}) => range?.rangeId ?? range?.id;
const rangeMatches = (range, rangeId) => {
  if (rangeId === undefined || rangeId === null || rangeId === "") return false;
  return [range?.rangeId, range?.id].some((candidate) =>
    sameId(candidate, rangeId),
  );
};
const itemStateKey = (kind, itemId) => `${kind}:${itemId || ""}`;
const cleanFunctionName = (value) => String(value || "").trim();
const functionNameMatches = (a, b) =>
  cleanFunctionName(a).toLowerCase() === cleanFunctionName(b).toLowerCase();
const cleanAreaName = (value) => String(value || "").trim();
const areaNameKey = (value) => cleanAreaName(value).toLowerCase();

const findCanonicalArea = (areas = [], area = {}) => {
  const byId = area?.id
    ? areas.find((candidate) => String(candidate.id) === String(area.id))
    : null;
  if (byId) return byId;

  const key = areaNameKey(area?.name);
  return key
    ? areas.find((candidate) => areaNameKey(candidate.name) === key) || null
    : null;
};

const referencesArea = (record = {}, area = {}, canonicalArea = null) => {
  const areaIds = [area?.id, canonicalArea?.id]
    .filter(Boolean)
    .map((id) => String(id));
  const areaNames = [area?.name, canonicalArea?.name]
    .map(areaNameKey)
    .filter(Boolean);
  const hasId = (id) => id && areaIds.includes(String(id));
  const hasName = (name) => {
    const key = areaNameKey(name);
    return key && areaNames.includes(key);
  };

  return (
    hasId(record.measurementAreaId) ||
    hasName(record.measurementArea) ||
    hasId(record.instrument?.measurementAreaId) ||
    hasName(record.instrument?.measurementArea)
  );
};
export const getItemRangeTolerance = (item, rangeId) => {
  const inst = item?.instrument || {};
  const find = (ranges) => (ranges || []).find((r) => rangeMatches(r, rangeId));
  const custom = find(item?.ranges);
  if (custom) return custom.tolerances || custom.tolerance || {};
  if (Array.isArray(inst.functions)) {
    for (const fn of inst.functions) {
      const r = find(fn.ranges);
      if (r) return r.tolerances || r.tolerance || {};
    }
  }
  const r2 = find(inst.ranges);
  if (r2) return r2.tolerances || r2.tolerance || {};
  const r3 = find(item?.ranges);
  if (r3) return r3.tolerances || r3.tolerance || {};
  return item?.tolerance || inst.tolerance || {};
};
// The raw stored range object (clean min/max/unit/resolution + nested
// tolerances), used by the range clipboard so a paste duplicates the real range
// rather than the resolved/flattened render copy.
const findItemRange = (item, rangeId) => {
  const inst = item?.instrument || {};
  const find = (ranges) => (ranges || []).find((r) => rangeMatches(r, rangeId));
  const custom = find(item?.ranges);
  if (custom) return custom;
  if (Array.isArray(inst.functions)) {
    for (const fn of inst.functions) {
      const r = find(fn.ranges);
      if (r) return r;
    }
  }
  return find(inst.ranges) || find(item?.ranges) || null;
};
const makeSeededRange = (item, inst = {}, rangePatch = {}) => ({
  id: uuidv4(),
  min: "",
  max: "",
  unit: "",
  resolution: "",
  tolerances: item?.tolerance || inst.tolerance || {},
  ...rangePatch,
});

export const applyItemRangeFunction = (item, rangeId, rawFunctionName) => {
  const inst = item?.instrument || {};
  const nextName = cleanFunctionName(rawFunctionName);
  const rangeMatches = (range) =>
    sameId(range?.id, rangeId) || sameId(range?.rangeId, rangeId);
  const functions = Array.isArray(inst.functions) ? inst.functions : [];

  if (functions.length > 0) {
    const sourceIndex = functions.findIndex((fn) =>
      (fn.ranges || []).some(rangeMatches),
    );
    const targetIndex = nextName
      ? functions.findIndex((fn) => functionNameMatches(fn.name, nextName))
      : -1;

    if (sourceIndex >= 0) {
      if (targetIndex >= 0 && targetIndex !== sourceIndex) {
        const rangeToMove = (functions[sourceIndex].ranges || []).find(rangeMatches);
        if (!rangeToMove) return item;
        return {
          ...item,
          instrument: {
            ...inst,
            functions: functions
              .map((fn, index) => {
                if (index === sourceIndex) {
                  return {
                    ...fn,
                    ranges: (fn.ranges || []).filter((range) => !rangeMatches(range)),
                  };
                }
                if (index === targetIndex) {
                  return {
                    ...fn,
                    ranges: [
                      ...(fn.ranges || []),
                      {
                        ...rangeToMove,
                        unit: rangeToMove.unit || fn.unit || functions[sourceIndex].unit || "",
                      },
                    ],
                  };
                }
                return fn;
              })
              .filter((fn, index) => index !== sourceIndex || (fn.ranges || []).length > 0),
          },
        };
      }

      return {
        ...item,
        instrument: {
          ...inst,
          functions: functions.map((fn, index) =>
            index === sourceIndex ? { ...fn, name: nextName } : fn,
          ),
        },
      };
    }

    const seededRange = makeSeededRange(item, inst, {
      unit: functions[targetIndex >= 0 ? targetIndex : 0]?.unit || "",
    });
    const appendIndex = targetIndex >= 0 ? targetIndex : 0;
    return {
      ...item,
      instrument: {
        ...inst,
        functions: functions.map((fn, index) =>
          index === appendIndex
            ? {
                ...fn,
                name: targetIndex >= 0 ? fn.name : nextName,
                ranges: [...(fn.ranges || []), seededRange],
              }
            : fn,
        ),
      },
    };
  }

  if (Array.isArray(inst.ranges) && inst.ranges.length > 0) {
    const matched = inst.ranges.find(rangeMatches) || inst.ranges[0];
    const remaining = inst.ranges.filter((range) => range !== matched);
    const { ranges: _legacyRanges, ...restInst } = inst;
    return {
      ...item,
      instrument: {
        ...restInst,
        functions: [
          {
            id: uuidv4(),
            name: nextName,
            unit: matched.unit || "",
            ranges: [matched],
          },
          ...(remaining.length
            ? [
                {
                  id: uuidv4(),
                  name: "",
                  unit: remaining[0]?.unit || "",
                  ranges: remaining,
                },
              ]
            : []),
        ],
      },
    };
  }

  const seededRange = makeSeededRange(item, inst);
  return {
    ...item,
    instrument: {
      ...inst,
      functions: [
        {
          id: uuidv4(),
          name: nextName,
          unit: seededRange.unit || "",
          ranges: [seededRange],
        },
      ],
    },
  };
};

// Merge a shallow patch into the matched range (e.g. {tolerances}, {resolution}).
export const applyItemRangePatch = (item, rangeId, rangePatch) => {
  const inst = item?.instrument || {};
  const has = (ranges) => (ranges || []).some((r) => rangeMatches(r, rangeId));
  // Legacy imports store measuringResolution beside (or inside) tolerances.
  // Keep aliases in agreement so the table and existing budget links see one edit.
  const resolutionPatch = {};
  for (const [current, legacy] of [["resolution", "measuringResolution"], ["resolutionUnit", "measuringResolutionUnit"], ["resolutionDistribution", "measuringResolutionDistribution"]]) {
    if (Object.hasOwn(rangePatch, current) || Object.hasOwn(rangePatch, legacy)) {
      const value = Object.hasOwn(rangePatch, current) ? rangePatch[current] : rangePatch[legacy];
      resolutionPatch[current] = value;
      resolutionPatch[legacy] = value;
    }
  }
  rangePatch = { ...rangePatch, ...resolutionPatch };
  const target = findItemRange(item, rangeId);
  const sharedPatch = Object.fromEntries(Object.entries(rangePatch).filter(([key]) => ["min", "max", "value", "isSingleValue", "unit", "unitless"].includes(key)));
  const patch = (ranges) =>
    (ranges || []).map((r) => {
      if (!rangeMatches(r, rangeId)) return target?.qualifier && qualifierGroupKey(r) === qualifierGroupKey(target) && Object.keys(sharedPatch).length ? patchInstrumentRange(r, sharedPatch) : r;
      const next = patchInstrumentRange(r, rangePatch);
      if (Object.keys(resolutionPatch).length) {
        for (const nested of ["tolerance", "tolerances"]) {
          if (next[nested] && typeof next[nested] === "object") next[nested] = { ...next[nested], ...resolutionPatch };
        }
      }
      return next;
    });
  // The displayed instance range list takes precedence over its library definition.
  if (has(item?.ranges)) return { ...item, ranges: patch(item.ranges) };
  if (Array.isArray(inst.functions) && inst.functions.some((fn) => has(fn.ranges))) {
    return {
      ...item,
      instrument: {
        ...inst,
        functions: inst.functions.map((fn) =>
          has(fn.ranges) ? { ...fn, ranges: patch(fn.ranges) } : fn,
        ),
      },
    };
  }
  if (has(inst.ranges)) {
    return { ...item, instrument: { ...inst, ranges: patch(inst.ranges) } };
  }
  if (has(item?.ranges)) {
    return { ...item, ranges: patch(item.ranges) };
  }
  // No matching range. A pure tolerance edit has a sensible flat home, but a
  // freshly added inline instrument has no real range yet (its row renders a
  // synthetic "default" range), so a unit/min/max/resolution edit would patch
  // nothing and be silently dropped. Materialize a range to carry the edit.
  const isToleranceOnly =
    rangePatch.tolerances !== undefined &&
    Object.keys(rangePatch).length === 1;
  if (isToleranceOnly) {
    const existingFunctions = Array.isArray(inst.functions) ? inst.functions : [];
    if (existingFunctions.length > 0) {
      // A function can own an accuracy specification without finite bounds.
      // Persist that as an unbounded, unit-bearing range so compatibility and
      // budget selection apply it to every measurement value in the function.
      const targetFunction = existingFunctions[0];
      const unit = targetFunction.unit || targetFunction.units?.[0] || "";
      const universalRange = {
        id: uuidv4(),
        min: "",
        max: "",
        unit,
        resolution: "",
        tolerances: rangePatch.tolerances,
      };
      return {
        ...item,
        instrument: {
          ...inst,
          functions: existingFunctions.map((fn, index) =>
            index === 0
              ? { ...fn, ranges: [...(fn.ranges || []), universalRange] }
              : fn,
          ),
        },
      };
    }
    return { ...item, tolerance: rangePatch.tolerances };
  }
  const seededRange = {
    id: uuidv4(),
    min: "",
    max: "",
    unit: "",
    resolution: "",
    tolerances: item?.tolerance || inst.tolerance || {},
    ...rangePatch,
  };
  const existingFunctions = Array.isArray(inst.functions) ? inst.functions : [];
  if (existingFunctions.length > 0) {
    // Attach to the first function so units stay grouped under it.
    return {
      ...item,
      instrument: {
        ...inst,
        functions: existingFunctions.map((fn, i) =>
          i === 0
            ? {
                ...fn,
                unit: fn.unit || rangePatch.unit || "",
                ranges: [...(fn.ranges || []), seededRange],
              }
            : fn,
        ),
      },
    };
  }
  return {
    ...item,
    instrument: {
      ...inst,
      functions: [
        { id: uuidv4(), name: "", unit: rangePatch.unit || "", ranges: [seededRange] },
      ],
    },
  };
};
const applyItemRangeTolerance = (item, rangeId, tolerance) =>
  applyItemRangePatch(item, rangeId, { tolerances: tolerance });

// Absolute tolerance terms describe the same physical quantity as their range.
// Keep those units synchronized when a range changes from, for example, in to
// ft. Relative IV/FS terms and dB deliberately retain their own unit systems.
const physicalToleranceUnit = (component, rangeUnit = "") =>
  component?._unitExplicit ? component.unit || "" : component?.unit || rangeUnit;

export const syncTolerancePhysicalUnits = (tolerance = {}, unit = "") => {
  const next = { ...(tolerance || {}) };
  ["floor", "readings_iv", "singleSided"].forEach((key) => {
    if (next[key] && typeof next[key] === "object") {
      next[key] = { ...next[key], unit: physicalToleranceUnit(next[key], unit) };
    }
  });
  return next;
};

export const applyRangeUnitChange = (item, rangeId, unit) => {
  const tolerance = syncTolerancePhysicalUnits(
    getItemRangeTolerance(item, rangeId),
    unit,
  );
  // Apply both values in one patch. This is important for the synthetic first
  // range: it materializes exactly once and carries the synchronized tolerance
  // with it instead of generating a range id between two separate writes.
  return applyItemRangePatch(item, rangeId, { unit, unitless: !unit, tolerances: tolerance });
};

// Copy a tolerance's TERM STRUCTURE but blank the numbers, so a freshly-added
// range inherits the same tolerance components (e.g. %IV + %FS + Floor) as the
// range it was added from — the user just fills in values. Keeps each term's
// unit/distribution/symmetric shape; drops sub-tolerance arrays (would carry
// values) and preserves scalar config like bandDistribution.
const blankToleranceFrom = (sourceTol = {}) => {
  if (!sourceTol || typeof sourceTol !== "object") return {};
  const out = {};
  Object.entries(sourceTol).forEach(([key, comp]) => {
    if (Array.isArray(comp)) return;
    if (comp && typeof comp === "object") {
      const next = { ...comp };
      if ("high" in next) next.high = "";
      if ("low" in next) next.low = "";
      if ("value" in next) next.value = "";
      out[key] = next;
    } else {
      out[key] = comp;
    }
  });
  return out;
};

// Every additional range starts in the units of its function's first range.
const firstRangeUnit = (item, activeRangeId) => {
  const fn = (item?.instrument?.functions || []).find(({ ranges = [] }) =>
    ranges.some(range => rangeMatches(range, activeRangeId)));
  return (Array.isArray(item?.ranges) && item.ranges.length ? null : fn?.ranges?.[0]?.unit) ??
    getInstrumentRangeRows(item)[0]?.unit ?? "";
};

// Add a blank range alongside the active range (same function), or remove one.
// Returns { item, newRangeId? }. At least one range is always kept.
export const addRangeToItem = (item, activeRangeId) => {
  item = { ...item, rangeOrderMode: "manual" };
  const inst = item?.instrument || {};
  const activeRange = findItemRange(item, activeRangeId);
  if (activeRange?.qualifier) {
    const peers = getInstrumentRangeRows(item).filter(range => qualifierGroupKey(range) === qualifierGroupKey(activeRange));
    activeRangeId = rangeIdOf(peers.at(-1)) || activeRangeId;
  }
  const seededTolerances = blankToleranceFrom(getItemRangeTolerance(item, activeRangeId));
  for (const key of ["floor", "readings_iv", "singleSided"]) {
    if (seededTolerances[key]) {
      const { _unitExplicit, ...term } = seededTolerances[key];
      seededTolerances[key] = { ...term, unit: "" };
    }
  }
  const unit = firstRangeUnit(item, activeRangeId);
  const newRange = { id: uuidv4(), min: "", max: "", unit, ...(unit ? {} : { unitless: true }), resolution: "", tolerances: seededTolerances };
  if (Array.isArray(item.ranges) && item.ranges.length > 0) {
    return { item: { ...item, ranges: insertAfterId(item.ranges, newRange, activeRangeId, rangeIdOf) }, newRangeId: newRange.id };
  }
  if (Array.isArray(inst.functions) && inst.functions.length) {
    let fnIdx = inst.functions.findIndex((fn) =>
      (fn.ranges || []).some((r) => rangeMatches(r, activeRangeId)),
    );
    if (fnIdx < 0) fnIdx = 0;
    const functions = inst.functions.map((fn, i) =>
      i === fnIdx
        ? {
            ...fn,
            ranges: insertAfterId(fn.ranges || [], newRange, activeRangeId, rangeIdOf),
          }
        : fn,
    );
    return { item: { ...item, instrument: { ...inst, functions } }, newRangeId: newRange.id };
  }
  if (Array.isArray(inst.ranges)) {
    return {
      item: { ...item, instrument: { ...inst, ranges: insertAfterId(inst.ranges, newRange, activeRangeId, rangeIdOf) } },
      newRangeId: newRange.id,
    };
  }
  if (Array.isArray(item.ranges)) {
    return { item: { ...item, ranges: insertAfterId(item.ranges, newRange, activeRangeId, rangeIdOf) }, newRangeId: newRange.id };
  }
  // No structured ranges yet: seed a functions array so future ranges nest cleanly.
  const existingTol = item.tolerance || inst.tolerance || {};
  const seeded = [
    { id: uuidv4(), min: "", max: "", unit: "", resolution: "", tolerances: existingTol },
    newRange,
  ];
  return {
    item: { ...item, instrument: { ...inst, functions: [{ id: uuidv4(), name: "", ranges: seeded }] } },
    newRangeId: newRange.id,
  };
};

export const removeParentRangeFromItem = (item, rangeId) => {
  const ranges = getInstrumentRangeRows(item);
  const range = ranges.find(candidate => sameId(rangeIdOf(candidate), rangeId));
  const ids = range?.qualifier ? ranges.filter(candidate => qualifierGroupKey(candidate) === qualifierGroupKey(range)).map(rangeIdOf) : [rangeId];
  return ids.reduce((current, id) => removeRangeFromItem(current, id), item);
};

// Deep-clone a range for the range clipboard / paste, with a fresh id so the
// pasted copy is an independent duplicate.
const cloneRangeForPaste = (range = {}, identities = new Map()) => {
  const clone = JSON.parse(JSON.stringify(range || {}));
  clone.id = uuidv4();
  const identity = key => {
    if (!identities.has(key)) identities.set(key, uuidv4());
    return identities.get(key);
  };
  if (clone.qualifier) clone.qualifierGroupId = identity(`group:${qualifierGroupKey(range)}`);
  let node = clone.qualifier;
  while (node) {
    if (node.id) node.id = identity(`qualifier:${node.id}`);
    if (node.qualifierGroupId) node.qualifierGroupId = identity(`group:${node.qualifierGroupId}`);
    node = node.qualifier;
  }
  if (clone.rangeId !== undefined) clone.rangeId = clone.id;
  delete clone._id;
  return clone;
};

// Append a pasted (cloned) range next to the active range, mirroring
// addRangeToItem's function/array placement. Returns { item, newRangeId }.
export const pasteRangeIntoItem = (item, activeRangeId, clipRange, identities) => {
  item = { ...item, rangeOrderMode: "manual" };
  const inst = item?.instrument || {};
  const newRange = cloneRangeForPaste(clipRange, identities);
  if (Array.isArray(item.ranges) && item.ranges.length > 0) {
    return { item: { ...item, ranges: insertAfterId(item.ranges, newRange, activeRangeId, rangeIdOf) }, newRangeId: newRange.id };
  }
  if (Array.isArray(inst.functions) && inst.functions.length) {
    let fnIdx = inst.functions.findIndex((fn) =>
      (fn.ranges || []).some((r) => rangeMatches(r, activeRangeId)),
    );
    if (fnIdx < 0) fnIdx = 0;
    const functions = inst.functions.map((fn, i) =>
      i === fnIdx ? { ...fn, ranges: insertAfterId(fn.ranges || [], newRange, activeRangeId, rangeIdOf) } : fn,
    );
    return { item: { ...item, instrument: { ...inst, functions } }, newRangeId: newRange.id };
  }
  if (Array.isArray(inst.ranges)) {
    return {
      item: { ...item, instrument: { ...inst, ranges: insertAfterId(inst.ranges, newRange, activeRangeId, rangeIdOf) } },
      newRangeId: newRange.id,
    };
  }
  if (Array.isArray(item.ranges)) {
    return { item: { ...item, ranges: insertAfterId(item.ranges, newRange, activeRangeId, rangeIdOf) }, newRangeId: newRange.id };
  }
  return {
    item: { ...item, instrument: { ...inst, functions: [{ id: uuidv4(), name: "", ranges: [newRange] }] } },
    newRangeId: newRange.id,
  };
};

// Clipboard rows are leaves, but a range is the whole qualifier tree. Preserve
// its shared identities across one paste, and allocate new ones on each paste.
export const collectRangeClipboard = (sources, depth = 0) => {
  const rows = [], uncertainties = [], seen = new Set(), selection = {};
  for (const { kind, source, id } of sources) {
    const ranges = getInstrumentRangeRows(source);
    const selected = ranges.find(range => sameId(rangeIdOf(range), id));
    if (isUncertaintyRowId(id)) {
      const uncertainty = instrumentUncertaintySources(source).find(entry => uncertaintyRowId(entry.id) === id);
      const key = `${kind}:${source.id}`;
      if (depth || !uncertainty || seen.has(`${key}:${id}`)) continue;
      seen.add(`${key}:${id}`);
      (selection[key] ||= []).push(String(id));
      uncertainties.push(JSON.parse(JSON.stringify(uncertainty)));
      continue;
    }
    const covered = depth === 0 && selected?.qualifier
      ? ranges.filter(range => qualifierGroupKey(range) === qualifierGroupKey(selected)) : [selected];
    for (const resolved of covered.filter(Boolean)) {
      const rangeId = rangeIdOf(resolved), key = `${kind}:${source.id}`;
      if (seen.has(`${key}:${rangeId}`)) continue;
      const raw = findItemRange(source, rangeId);
      if (!raw || (depth && !qualifierAt(raw, depth))) continue;
      seen.add(`${key}:${rangeId}`);
      (selection[key] ||= []).push(String(rangeId));
      const range = JSON.parse(JSON.stringify({ ...raw, unit: raw.unit || resolved.unit || '' }));
      // Namespace IDs so independent instruments cannot merge on paste.
      if (range.qualifier) range.qualifierGroupId = `${key}:${qualifierGroupKey(resolved)}`;
      let node = range.qualifier;
      while (node) { if (node.id) node.id = `${key}:${node.id}`; node = node.qualifier; }
      rows.push({ range, customFields: { ...(source.rangeCustomFields?.[rangeId] || source.customFields || {}) } });
    }
  }
  return { ranges: rows, range: rows[0]?.range, depth, selection, uncertainties };
};

// Pasted uncertainties are independent copies: fresh ids keep later edits and
// budget links from reaching back to the instrument they were copied from.
export const pasteUncertaintySources = (item, uncertainties, afterRowId = null) => {
  const sources = [...instrumentUncertaintySources(item)];
  const copies = uncertainties.map(source => {
    const copy = JSON.parse(JSON.stringify(source));
    copy.id = uuidv4();
    if (copy.dynamicDefinition?.id) copy.dynamicDefinition.id = uuidv4();
    return copy;
  });
  const after = sources.findIndex(source => uncertaintyRowId(source.id) === afterRowId);
  sources.splice(after < 0 ? sources.length : after + 1, 0, ...copies);
  return withInstrumentUncertaintySources(item, sources);
};

// Everything a delete from the row menu covers: every selected row, with a
// range that carries qualifiers always taken as a whole.
export const selectedRowsForDelete = (session, selection) => {
  const entries = [["uut", session.uuts], ["tmde", session.tmdes]].flatMap(([kind, items]) => (items || []).flatMap(source =>
    (selection[`${kind}:${source.id}`] || []).map(id => ({ kind, source, id }))));
  const clip = collectRangeClipboard(entries);
  const ranges = new Set(clip.ranges.map(entry => entry.range.qualifierGroupId || entry.range.id)).size;
  const count = ranges + clip.uncertainties.length;
  return { count, selection: clip.selection,
    label: count < 2 ? null : clip.uncertainties.length ? `Delete ${count} Selected Rows` : `Delete ${count} Selected Ranges` };
};

const clipboardCountLabel = (clip, depth) => {
  const ranges = depth ? new Set(clip.ranges.map(entry => JSON.stringify(qualifierAt(entry.range, depth)))).size
    : new Set(clip.ranges.map(entry => entry.range.qualifierGroupId || entry.range.id)).size;
  const uncertainties = clip.uncertainties?.length || 0;
  return [
    ranges ? `${ranges} ${depth ? "Qualifier" : "Range"}${ranges === 1 ? "" : "s"}` : "",
    uncertainties ? `${uncertainties} ${uncertainties === 1 ? "Uncertainty" : "Uncertainties"}` : "",
  ].filter(Boolean).join(" and ");
};

const clipboardPasteLabel = clip => clip?.depth ? "Paste Qualifiers"
  : clip?.uncertainties?.length && !clip.ranges.length
    ? `Paste ${clip.uncertainties.length === 1 ? "Uncertainty" : "Uncertainties"}`
    : new Set(clip?.ranges?.map(entry => entry.range.qualifierGroupId || entry.range.id)).size > 1 ? "Paste Ranges" : "Paste Range";

const onlyUncertaintyRowsSelected = (selectedRangeIds = {}) => {
  const ids = Object.values(selectedRangeIds).flat();
  return ids.length > 0 && ids.every(isUncertaintyRowId);
};

// The row that a shortcut acts on: the active range when it is selected,
// otherwise whichever selected row (such as an additional uncertainty) is.
const clipboardTargetRow = (selectedIds, activeRange) =>
  selectedIds?.length && !selectedIds.some(id => sameId(id, rangeIdOf(activeRange)))
    ? { id: selectedIds[0] } : activeRange;

export const pasteRangeClipboard = (item, activeRangeId, clip, targetDepth = 1, afterUncertaintyId = null) => {
  const identities = new Map();
  let updated = item, newRangeId = activeRangeId;
  const target = findItemRange(item, activeRangeId);
  const rows = getInstrumentRangeRows(item);
  if (clip.depth && !target) return { item, newRangeId: activeRangeId };
  const destinationGroup = target?.qualifierGroupId || uuidv4();
  const depth = Math.min(Math.max(1, targetDepth), qualifierDepth(target) + 1);
  // Insert after the entire destination branch, never inside a shared cell.
  if (target?.qualifier) {
    const resolvedTarget = rows.find(row => sameId(rangeIdOf(row), activeRangeId)) || target;
    const group = rows.filter(row => qualifierGroupKey(row) === qualifierGroupKey(resolvedTarget));
    const branch = clip.depth && depth > 1 ? group.filter(row =>
      Array.from({ length: depth - 1 }, (_, i) => i + 1).every(level => {
        const a = qualifierAt(row, level), b = qualifierAt(target, level);
        return a?.id && b?.id ? a.id === b.id : formatQualifierValue(a) === formatQualifierValue(b);
      })) : group;
    newRangeId = rangeIdOf(branch.at(-1)) || activeRangeId;
    if (clip.depth && !target.qualifierGroupId) {
      for (const row of group) updated = applyItemRangePatch(updated, rangeIdOf(row), { qualifierGroupId: destinationGroup });
    }
  }
  if (clip.uncertainties?.length) updated = pasteUncertaintySources(updated, clip.uncertainties, afterUncertaintyId);
  for (const entry of clip.ranges || [{ range: clip.range }]) {
    let range = entry.range;
    if (clip.depth && target) {
      const subtree = qualifierAt(range, clip.depth);
      if (!subtree) continue;
      range = { ...range };
      // The destination owns current/range and all ancestor qualifiers; the
      // copied branch owns its limits, distribution, and nested qualifiers.
      for (const key of ['min','max','value','unit','unitless','isSingleValue','functionId','functionName','functionUnit']) {
        delete range[key];
        if (target[key] !== undefined) range[key] = target[key];
      }
      const graft = (parent, level) => level === 1 ? { ...parent, qualifier: subtree }
        : { ...parent, qualifier: graft(parent.qualifier || {}, level - 1) };
      range.qualifier = graft(target, depth).qualifier;
      range.qualifierGroupId = destinationGroup;
      identities.set(`group:${destinationGroup}`, destinationGroup);
      let ancestor = target.qualifier;
      for (let level = 1; level < depth && ancestor; level++, ancestor = ancestor.qualifier) {
        if (ancestor.id) identities.set(`qualifier:${ancestor.id}`, ancestor.id);
        if (ancestor.qualifierGroupId) identities.set(`group:${ancestor.qualifierGroupId}`, ancestor.qualifierGroupId);
      }
    }
    const result = pasteRangeIntoItem(updated, newRangeId, range, identities);
    updated = result.item; newRangeId = result.newRangeId;
    if (entry.customFields) updated = { ...updated, rangeCustomFields: { ...updated.rangeCustomFields, [newRangeId]: { ...entry.customFields } } };
  }
  if (clip.depth && target && !target.qualifier && newRangeId !== activeRangeId) updated = removeRangeFromItem(updated, activeRangeId);
  return { item: updated, newRangeId };
};

export const uncertaintyRowId = id => `uncertainty:${id}`;
const isUncertaintyRowId = id => String(id).startsWith("uncertainty:");

export const removeRangeFromItem = (item, rangeId) => {
  if (isUncertaintyRowId(rangeId)) {
    const sources = instrumentUncertaintySources(item);
    const remaining = sources.filter(source => uncertaintyRowId(source.id) !== rangeId);
    return remaining.length === sources.length ? item : withInstrumentUncertaintySources(item, remaining);
  }
  const inst = item?.instrument || {};
  const filt = (ranges) => (ranges || []).filter((r) => !rangeMatches(r, rangeId));
  if (Array.isArray(item.ranges) && item.ranges.length > 0) {
    const removed = item.ranges.find((range) => rangeMatches(range, rangeId));
    if (!removed) return item;
    const remaining = filt(item.ranges);
    return {
      ...item,
      ranges:
        remaining.length > 0
          ? remaining
          : [
              {
                id: uuidv4(),
                min: "",
                max: "",
                unit: removed.unit || item.unit || "",
                resolution: "",
                tolerances: {},
              },
            ],
    };
  }
  if (Array.isArray(inst.functions)) {
    const containingFunction = inst.functions.find((fn) =>
      (fn.ranges || []).some((range) => rangeMatches(range, rangeId)),
    );
    const hasRange = !!containingFunction;
    if (!hasRange) return item;
    return {
      ...item,
      instrument: {
        ...inst,
        functions: inst.functions.map((fn) => {
          if (fn !== containingFunction) return fn;
          const remaining = filt(fn.ranges);
          // Keep a real, blank range in the function after its last range is
          // deleted. This is the same editable starting state as a newly
          // created instrument; leaving the function with zero ranges makes
          // the collapsed em-dash row synthetic and therefore impossible to
          // activate again.
          if (remaining.length > 0) return { ...fn, ranges: remaining };
          const removed = (fn.ranges || []).find((range) =>
            rangeMatches(range, rangeId),
          );
          return {
            ...fn,
            ranges: [
              {
                id: uuidv4(),
                min: "",
                max: "",
                unit: removed?.unit || fn.unit || fn.units?.[0] || "",
                resolution: "",
                tolerances: {},
              },
            ],
          };
        }),
      },
    };
  }
  if (Array.isArray(inst.ranges) && inst.ranges.length > 0) {
    const removed = inst.ranges.find((range) => rangeMatches(range, rangeId));
    if (!removed) return item;
    const remaining = filt(inst.ranges);
    return {
      ...item,
      instrument: {
        ...inst,
        ranges:
          remaining.length > 0
            ? remaining
            : [
                {
                  id: uuidv4(),
                  min: "",
                  max: "",
                  unit: removed.unit || inst.unit || "",
                  resolution: "",
                  tolerances: {},
                },
              ],
      },
    };
  }

  return item;
};

const rangeSortNumber = (range = {}, field) => {
  const rawValue = range?.isSingleValue || range?.isSingle
    ? range.value !== "" && range.value != null
      ? range.value
      : range.min
    : range?.[field];
  if (rawValue === "" || rawValue == null) return null;
  const numeric = Number(typeof rawValue === "string" ? rawValue.trim() : rawValue);
  return Number.isFinite(numeric) ? numeric : null;
};

// Sort by the lower bound (or single-value point), then upper bound, while
// keeping incomplete/non-numeric rows at the end and preserving their relative
// order. This is intentionally a pure transform so it can run when an editor
// closes without reordering rows while the user is typing.
export const sortRangesAscending = (ranges = []) =>
  (Array.isArray(ranges) ? ranges : [])
    .map((range, index) => ({ range, index }))
    .sort((a, b) => {
      const aMin = rangeSortNumber(a.range, "min");
      const bMin = rangeSortNumber(b.range, "min");
      if (aMin !== null && bMin === null) return -1;
      if (aMin === null && bMin !== null) return 1;
      if (aMin !== null && bMin !== null && aMin !== bMin) return aMin - bMin;

      const aMax = rangeSortNumber(a.range, "max");
      const bMax = rangeSortNumber(b.range, "max");
      if (aMax !== null && bMax === null) return -1;
      if (aMax === null && bMax !== null) return 1;
      if (aMax !== null && bMax !== null && aMax !== bMax) return aMax - bMax;
      return a.index - b.index;
    })
    .map(({ range }) => range);

// Sort every range container an instrument can carry (function-scoped, nested,
// or legacy top-level ranges) and preserve referential identity when no order
// changed. Callers can therefore skip persistence for already-sorted items.
export const sortRangesInItem = (item) => {
  // Preserve deliberate paste placement when an editor closes.
  if (item?.rangeOrderMode === "manual") return item;
  if (!item || typeof item !== "object") return item;
  let nextItem = item;
  const inst = item.instrument || {};

  if (Array.isArray(inst.functions)) {
    let functionsChanged = false;
    const functions = inst.functions.map((fn) => {
      if (!Array.isArray(fn?.ranges) || fn.ranges.length < 2) return fn;
      const ranges = sortRangesAscending(fn.ranges);
      const changed = ranges.some((range, index) => range !== fn.ranges[index]);
      if (!changed) return fn;
      functionsChanged = true;
      return { ...fn, ranges };
    });
    if (functionsChanged) {
      nextItem = { ...nextItem, instrument: { ...inst, functions } };
    }
  }

  if (Array.isArray(inst.ranges) && inst.ranges.length > 1) {
    const ranges = sortRangesAscending(inst.ranges);
    if (ranges.some((range, index) => range !== inst.ranges[index])) {
      nextItem = {
        ...nextItem,
        instrument: { ...(nextItem.instrument || inst), ranges },
      };
    }
  }

  if (Array.isArray(item.ranges) && item.ranges.length > 1) {
    const ranges = sortRangesAscending(item.ranges);
    if (ranges.some((range, index) => range !== item.ranges[index])) {
      nextItem = { ...nextItem, ranges };
    }
  }

  return nextItem;
};

// Remove a Ctrl/Cmd-selected batch in one immutable transform. The underlying
// single-range helper removes every selected range, including the final range.
export const removeSelectedRangesFromItem = (item, rangeIds = []) =>
  (rangeIds || []).reduce(
    (current, rangeId) => removeRangeFromItem(current, rangeId),
    item,
  );

// Keyboard deletion can have more than one selection state populated at once:
// selecting a range activates its parent UUT/TMDE, so the instrument id remains
// selected while the user Ctrl/Cmd-selects additional ranges. Keep the most
// recently interacted target explicit so Delete never falls back to removing
// the parent definition after a range row was the last thing selected.
export const hasSelectedRangeIds = (selectedRangeIds = {}) =>
  Object.values(selectedRangeIds || {}).some(
    (ids) => Array.isArray(ids) && ids.length > 0,
  );

export const getDeleteSelectionTarget = ({
  lastSelectionTarget = null,
  selectedRangeIds = {},
  selectedUutIds = [],
  selectedTmdeIds = [],
} = {}) => {
  const hasRanges = hasSelectedRangeIds(selectedRangeIds);
  if (lastSelectionTarget === "range") return hasRanges ? "range" : null;
  if (lastSelectionTarget === "uut") {
    return selectedUutIds.length > 0 ? "uut" : null;
  }
  if (lastSelectionTarget === "tmde") {
    return selectedTmdeIds.length > 0 ? "tmde" : null;
  }

  // Safe fallback for callers that have not established a target yet. Range
  // selection still wins over stale instrument selections in that case.
  if (hasRanges) return "range";
  if (selectedUutIds.length > 0) return "uut";
  if (selectedTmdeIds.length > 0) return "tmde";
  return null;
};

// A range with no committed numeric bounds at all — used to detect "the user
// cleared this range" so we can prune it on blur. Note this is stricter than a
// half-filled range (min OR max missing), which stays put.
export const rangeIsBlank = (range = {}) => {
  const empty = (v) => v === "" || v === null || v === undefined;
  if (range?.isSingleValue) return empty(range.value) && empty(range.min);
  return empty(range.min) && empty(range.max);
};

// Render a number without scientific notation (e.g. "1e-7" -> "0.0000001") for
// display in editable cells. Non-numeric values pass through unchanged.
const formatNominal = (value) => {
  if (!Number.isFinite(value)) return "";
  return Math.abs(value) >= 1e6 && Math.abs(value) < 1e15
    ? String(Number(value.toPrecision(10)))
    : value.toPrecision(6);
};

const toPlainNumber = (v) => {
  if (v === "" || v == null) return "";
  const n = Number(v);
  if (!Number.isFinite(n)) return String(v);
  if (n !== 0 && Math.abs(n) < 1e-4) {
    return n.toFixed(20).replace(/0+$/, "").replace(/\.$/, "");
  }
  return String(n);
};

// Measurement-equation inputs use the same two-view interaction as the
// instrument tables: a compact, readable string until the user deliberately
// clicks the cell, then the real inline control. Keep these as small controlled
// components so each cell owns click-away behavior without expanding the whole
// table. Portaled unit menus are considered part of the nominal editor.
const useMeasurementInputEditor = ({ closeOnOutside = true } = {}) => {
  const [editing, setEditing] = useState(false);
  const rootRef = useRef(null);

  useEffect(() => {
    if (!editing || !closeOnOutside) return undefined;
    const closeOnOutsideMouseDown = (event) => {
      const target = event.target;
      if (
        rootRef.current?.contains(target) ||
        target?.closest?.(".inline-unit-menu")
      ) {
        return;
      }
      setEditing(false);
    };
    document.addEventListener("mousedown", closeOnOutsideMouseDown);
    return () =>
      document.removeEventListener("mousedown", closeOnOutsideMouseDown);
  }, [closeOnOutside, editing]);

  return { editing, setEditing, rootRef };
};

export const isValidEquationVariableSymbol = (value) =>
  /^[\p{L}_][\p{L}\p{N}_]*$/u.test(String(value || "").trim());

export const renameEquationVariable = (equationString, oldSymbol, newSymbol) => {
  const source = String(equationString || "");
  const oldName = String(oldSymbol || "").trim();
  const newName = String(newSymbol || "").trim();
  if (!oldName || !isValidEquationVariableSymbol(newName) || oldName === newName) {
    return source;
  }

  const equalsIndex = source.indexOf("=");
  const prefix = equalsIndex >= 0 ? source.slice(0, equalsIndex + 1) : "";
  const expression = equalsIndex >= 0 ? source.slice(equalsIndex + 1) : source;
  const escaped = oldName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const token = new RegExp(`(^|[^\\p{L}\\p{N}_])${escaped}(?=$|[^\\p{L}\\p{N}_])`, "gu");
  return `${prefix}${expression.replace(token, (_match, before) => `${before}${newName}`)}`;
};

export const reconcileEquationVariableState = ({
  variables = [],
  currentMappings = {},
  currentNominals = {},
  rememberedMappings = {},
}) => {
  const knownSymbols = Array.from(
    new Set([...Object.keys(currentMappings), ...Object.keys(currentNominals)]),
  );
  const removedSymbols = knownSymbols.filter(
    (symbol) => !variables.includes(symbol),
  );
  const addedSymbols = variables.filter(
    (symbol) => !knownSymbols.includes(symbol),
  );
  const simpleRename =
    removedSymbols.length === 1 && addedSymbols.length === 1
      ? { from: removedSymbols[0], to: addedSymbols[0] }
      : null;
  const mappings = {};
  const nominals = {};

  variables.forEach((symbol) => {
    const sourceSymbol = simpleRename?.to === symbol ? simpleRename.from : symbol;
    mappings[symbol] =
      currentMappings[sourceSymbol] ??
      rememberedMappings[symbol] ??
      rememberedMappings[sourceSymbol] ??
      "";
    if (currentNominals[sourceSymbol] !== undefined) {
      nominals[symbol] = currentNominals[sourceSymbol];
    }
  });

  return { mappings, nominals, simpleRename };
};

export const MeasurementInputSymbolCell = ({ symbol, onCommit, output = false }) => {
  const { editing, setEditing, rootRef } = useMeasurementInputEditor({
    closeOnOutside: false,
  });
  const [draft, setDraft] = useState(symbol || "");

  useEffect(() => {
    if (!editing) setDraft(symbol || "");
  }, [editing, symbol]);

  const commit = () => {
    const next = String(draft || "").trim();
    if ((output && !next) || isValidEquationVariableSymbol(next)) onCommit?.(next);
    else setDraft(symbol || "");
    setEditing(false);
  };

  return (
    <div ref={rootRef} className="measurement-input-cell-editor">
      {editing ? (
        <input
          autoFocus
          type="text"
          className="instrument-custom-field-input measurement-input-symbol-input"
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          onBlur={commit}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault();
              commit();
            } else if (event.key === "Escape") {
              event.preventDefault();
              setDraft(symbol || "");
              setEditing(false);
            }
          }}
          aria-label={output ? "Output variable" : `Equation variable ${symbol}`}
          onFocus={event => event.currentTarget.select()}
        />
      ) : (
        <button
          type="button"
          className="inline-tolerance-summary"
          title="Rename variable"
          aria-label={output ? "Edit output variable" : `Rename equation variable ${symbol}`}
          onFocus={() => setEditing(true)}
          onClick={() => setEditing(true)}
        >
          {formatEquationVariableSymbol(symbol) || "Not Set"}
        </button>
      )}
    </div>
  );
};

export const MeasurementInputNameCell = ({
  symbol,
  value = "",
  onChange,
}) => {
  return <div className="measurement-input-cell-editor"><EditableCustomFieldCell value={value}
    expandOnFocus onCommit={onChange} ariaLabel={`Display name for equation variable ${symbol}`}
    editLabel={`Edit name for equation variable ${symbol}`} /></div>;
};

export const MeasurementInputNominalCell = ({
  symbol,
  name = "",
  value = "",
  unit = "",
  onValueChange,
  onUnitChange,
}) => {
  const { editing, setEditing, rootRef } = useMeasurementInputEditor();
  const hasValue = value !== "" && value !== null && value !== undefined;
  const valueLabel = hasValue ? groupDigits(toPlainNumber(value)) : "";
  const unitLabel = getUnitDisplayLabel(unit || "");
  // An inferred unit alone is not a nominal. Keep the untouched state aligned
  // with the UUT/TMDE tables instead of presenting a bare unit as though the
  // input had already been configured.
  const summary = hasValue
    ? [valueLabel, unitLabel].filter(Boolean).join(" ")
    : "";

  return (
    <div ref={rootRef} className="measurement-input-cell-editor">
      {editing ? (
        <div className="inline-resolution-editor measurement-input-nominal">
          <GrowingNumericInput
            autoFocus
            type="number"
            step="any"
            className="inline-tolerance-input inline-resolution-input measurement-input-value"
            value={value ?? ""}
            placeholder="Enter value"
            onChange={(event) => onValueChange?.(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter" || event.key === "Escape") {
                event.preventDefault();
                setEditing(false);
              }
            }}
            onFocus={event => event.currentTarget.select()}
            aria-label={`Nominal value for equation variable ${symbol}`}
          />
          <UnitSelect
            value={unit || ""}
            onChange={onUnitChange}
            ariaLabel={`Nominal unit for equation variable ${symbol}`}
            compact width="max-content"
          />
        </div>
      ) : (
        <button
          type="button"
          className={`inline-tolerance-summary${
            summary ? "" : " is-empty"
          }`}
          aria-label={`Edit nominal for equation variable ${symbol}`}
          onFocus={() => setEditing(true)}
          title="Edit nominal"
          onClick={() => setEditing(true)}
        >
          {summary || "Not Set"}
        </button>
      )}
    </div>
  );
};

// reading/range/floor share one "spec band" distribution (see ToleranceForm);
// surface its human label for the Distribution column. dB/manual keep their own
// and are only edited in the tolerance popover.
const BAND_DIST_KEYS = ["reading", "readings_iv", "range", "floor"];
// The spec-band divisor value (e.g. "1.732"). Returns null when the tolerance
// carries no band component (so the cell can render an em-dash, not a dropdown).
const getBandDistDivisor = (tolerance = {}) => {
  if (!tolerance || typeof tolerance !== "object") return null;
  const dynamic = tolerance.tmdeUncertaintyDefinition;
  if (dynamic) return dynamic.mode === "standard" ? "1" : dynamic.distribution || null;
  const key = BAND_DIST_KEYS.find((k) => tolerance[k]);
  if (key) return tolerance[key].distribution || "1.732";
  return tolerance.bandDistribution || null;
};
const getBandDistLabel = (tolerance = {}) => {
  const divisor = getBandDistDivisor(tolerance);
  if (!divisor) return "—";
  return (
    resolveErrorDistribution(divisor)?.label ||
    `k=${divisor}`
  );
};


export const applyTmdeIdentityToPoints = (points = [], tmde = {}) => {
  const identity = formatInstrumentIdentity(tmde);
  const ids = new Set(
    [tmde.id, tmde.sourceId, tmde.instrument?.id, tmde.instrument?.sourceId]
      .filter((value) => value !== undefined && value !== null && value !== "")
      .map(String),
  );
  const componentMatches = (component = {}) =>
    [component.sourceTmdeId, component.tmdeBudgetSourceId]
      .filter((value) => value !== undefined && value !== null && value !== "")
      .some((value) => ids.has(String(value)));

  return points.map((point) => {
    let changed = false;
    const tmdeTolerances = (point.tmdeTolerances || []).map((instance) => {
      if (!tmdeInstanceMatchesMaster(instance, tmde)) return instance;
      changed = true;
      return { ...instance, nickname: tmde.nickname || "" };
    });
    const components = (point.components || []).map((component) => {
      if (!componentMatches(component)) return component;
      changed = true;
      const suffix =
        component.tmdeBudgetComponentKind ||
        String(component.name || "Accuracy").split(" - ").slice(-1)[0];
      const pointSuffix = String(component.sourcePointLabel || "").includes(" · ")
        ? ` · ${String(component.sourcePointLabel).split(" · ").slice(1).join(" · ")}`
        : "";
      const name = formatTmdeBudgetLabel(tmde, component, suffix);
      return {
        ...component,
        name,
        sourceDisplayName: name,
        tmdeIdentity: identity,
        sourcePointLabel: `${identity}${pointSuffix}`,
      };
    });
    return changed ? { ...point, tmdeTolerances, components } : point;
  });
};

const findRangeForFunction = (source = {}, functionKey = null) => {
  const ranges = getInstrumentRangeRows(source);
  if (!ranges.length) return null;
  if (!functionKey) return ranges[0];
  const exact = ranges.find(
    (range) =>
      makeFunctionKey(
        range.functionName || "",
        range.functionUnit || range.unit || "",
      ) === functionKey,
  );
  if (exact) return exact;
  const loose = ranges.find((range) =>
    functionPartsMatch(range.functionName || "", range.functionUnit || range.unit || "", functionKey),
  );
  if (loose) return loose;
  return ranges[0];
};

export const formatRangeToleranceDetail = (range = null, referencePoint, qualifierNames = []) => {
  if (!range) return "";
  const rangeLabel = formatRangeLabel(range, { preferBounds: true });
  const specLabel = (getCollapsedSpecRows(range, referencePoint)[0] || "").trim();
  const qualifierLabel = formatQualifierPath(range, qualifierNames);
  const distributionLabel = getBandDistLabel(range);
  const isPlaceholder = (value) => {
    const normalized = String(value || "").trim();
    return (
      !normalized ||
      normalized === "-" ||
      normalized === "\u2014" ||
      /not set/i.test(normalized)
    );
  };
  return [rangeLabel, qualifierLabel, specLabel, distributionLabel]
    .filter((value) => !isPlaceholder(value))
    .join(" | ");
};

const formatInstrumentRangeDetail = (source = {}, functionKey = null) =>
  formatRangeToleranceDetail(findRangeForFunction(source, functionKey));

// Write a new band divisor across all present band components of a tolerance.
const applyBandDistribution = (tolerance = {}, value) => {
  if (tolerance.tmdeUncertaintyDefinition) return { ...tolerance, tmdeUncertaintyDefinition: {
    ...tolerance.tmdeUncertaintyDefinition, mode: "tolerance", distribution: value,
  } };
  const next = { ...tolerance };
  let touched = false;
  BAND_DIST_KEYS.forEach((k) => {
    if (next[k]) {
      next[k] = { ...next[k], distribution: value };
      touched = true;
    }
  });
  if (!touched) next.bandDistribution = value;
  return next;
};

export const SyncBadge = ({ item, onSync, onDemote, onReview, allowSessionDemotion = true, canDemoteSharedInstruments = false }) => {
  const state = computeSyncState(item?.instrument || item || {});
  const icons = { red: faFileLines, orange: faUser, yellow: faClock, green: faCheckCircle };
  const labels = {
    green: canDemoteSharedInstruments ? "Validated shared. Right-click to make a local copy." : "Validated shared.",
    yellow: onReview ? "Awaiting validation. Click to review submission." : onDemote ? "Awaiting validation. Right-click to withdraw to My library." : "Awaiting validation. Submitted for SME review.",
    orange: allowSessionDemotion ? "My library. Click to submit for SME validation. Right-click for Session only." : "My library. Click to submit for SME validation.",
    red: "Session only. Click to save to My library.",
  };
  const label = labels[state];
  const click = state === "yellow" ? onReview : onSync;
  return <button type="button" className={`inline-sync-badge inline-sync-badge--${state}`} onClick={event => {
    event.stopPropagation();
    click?.(item.instrument || item);
  }} onContextMenu={event => {
    event.preventDefault(); event.stopPropagation();
    if ((state === "green" && canDemoteSharedInstruments) || state === "yellow" || (state === "orange" && allowSessionDemotion)) onDemote?.();
  }} disabled={!onSync && !onDemote && !onReview} title={label} aria-label={label}>
    <FontAwesomeIcon icon={icons[state]} />
  </button>;
};

const syncDiffSummary = (diffs = []) => {
  if (!diffs.length) return "An SME will review its specifications before sharing it.";
  const fields = diffs.map((diff) => diff.field).join(", ");
  return `Changed shared-library fields: ${fields}.`;
};

// Route a potentially-destructive (or easy-to-misclick) action through the
// shared notification modal so it always asks first. Falls back to running the
// action directly if no notification setter is available.
const confirmViaNotification = (
  setNotification,
  { title, message, confirmText = "Confirm", onConfirm },
) => {
  if (!setNotification) {
    onConfirm?.();
    return;
  }
  setNotification({
    title,
    message,
    confirmText,
    secondaryText: "Cancel",
    onConfirm: () => {
      setNotification(null);
      onConfirm?.();
    },
    onSecondary: () => setNotification(null),
  });
};

// Every expanded UUT/TMDE table cell follows one dismissal contract: Escape
// collapses it from anywhere in the editor, and a pointer press outside the
// active column collapses it after blur-driven commits have run. Unit and
// tolerance menus are portaled to <body>, so they remain part of the editor.
const INLINE_EDITOR_PORTAL_SELECTOR =
  // Moving the library is a layout gesture, not an editor handoff.
  "[data-theme-toggle], .instrument-library-header, " +
  ".inline-unit-menu, .custom-unit-dialog, .inline-tolerance-shape-menu, .inline-tolerance-shape-backdrop, .inline-desc-search";

const isInstrumentScrollTarget = target => target?.matches?.(".instrument-panel-table-container, .instrument-floating-scrollbar, .budget-section-table-wrap, .dynamic-table-scroll");

// Commit the field without letting Enter activate a surrounding table/host
// control after blur has replaced the input with its read-only cell.
const finishInstrumentFieldOnEnter = event => {
  if (event.defaultPrevented || event.key !== "Enter" || event.shiftKey || event.ctrlKey || event.metaKey || event.altKey || event.nativeEvent?.isComposing || event.keyCode === 229) return;
  event.preventDefault();
  event.stopPropagation();
  const field = event.target?.matches?.('input, textarea') ? event.target : event.currentTarget;
  const editor = field.closest('.inline-desc-fields, .inline-range-editor.is-editing, .inline-resolution-editor, .inline-tolerance-editor');
  // Moving focus inside the active editor commits this field without making
  // its focusout handler mistake Enter for leaving the entire instrument.
  // Blank add-range rows are deliberately excluded: their blur creates a row.
  if (editor) {
    if (!editor.hasAttribute('tabindex')) editor.setAttribute('tabindex', '-1');
    editor.focus({ preventScroll: true });
  } else field.blur();
};

const activeInlineEditors = new WeakMap();

// All instrument columns share one handoff. Close the previous editor before
// the destination paints so expanded rows never briefly stack or collapse.
// Blur first to save its focused draft, using the latest dismissal callback.
const useInlineEditorHandoff = ({ expanded, rootRef, onDismiss }) => {
  const dismissRef = useRef(onDismiss);
  useLayoutEffect(() => { dismissRef.current = onDismiss; }, [onDismiss]);
  useLayoutEffect(() => {
    const root = rootRef.current;
    if (!expanded || !root) return;
    const scope = root.closest(".uncertainty-module") || root.ownerDocument;
    const close = () => {
      const focused = root.ownerDocument.activeElement;
      if (root.contains(focused)) focused.blur?.();
      dismissRef.current();
    };
    const previous = activeInlineEditors.get(scope);
    activeInlineEditors.set(scope, close);
    previous?.();
    return () => {
      if (activeInlineEditors.get(scope) === close) activeInlineEditors.delete(scope);
    };
  }, [expanded, rootRef]);
};

const useInlineColumnDismiss = ({
  expanded,
  rootRef,
  onDismiss,
  portalSelector = INLINE_EDITOR_PORTAL_SELECTOR,
  isRelatedTarget,
}) => {
  useInlineEditorHandoff({ expanded, rootRef, onDismiss });
  useEffect(() => {
    if (!expanded) return undefined;

    let dismissOnRelease = false;
    let scrolling = false;
    const handlePointerDown = (event) => {
      if (rootRef.current?.closest('.instrument-library-window[hidden]')) return;
      if (rootRef.current?.closest('.instrument-library-window') && event.target.closest?.('[data-library-toggle]')) return;
      const isPress = event.type === "pointerdown" || event.type === "mousedown";
      if (isPress) { dismissOnRelease = false; scrolling = isInstrumentScrollTarget(event.target); }
      // The floating composer owns this interaction until it is applied or
      // closed. Clicking away only snaps its equation into the preview.
      if (document.querySelector(".custom-unit-dialog")) return;
      if (scrolling || isInstrumentScrollTarget(event.target)) return;
      const target = event.target;
      if (!(target instanceof Node)) return;
      if (rootRef.current?.contains(target)) return;
      if (isRelatedTarget?.(target, rootRef.current)) return;
      if (
        target instanceof Element &&
        target.closest(".instrument-size-control, .instrument-column-insert-button")
      ) {
        return;
      }
      if (target instanceof Element && target.closest(portalSelector)) return;
      // Preserve layout until the destination has received its click.
      if (isPress) { dismissOnRelease = true; return; }
      window.setTimeout(() => onDismiss(), 0);
    };
    const handlePointerUp = () => {
      if (dismissOnRelease) window.setTimeout(() => onDismiss(), 0);
      dismissOnRelease = false;
    };
    const handleKeyDown = (event) => {
      if (rootRef.current?.closest('.instrument-library-window[hidden]')) return;
      if (event.key !== "Escape") return;
      if (event.target.closest?.('.context-menu')) return;
      onDismiss();
    };

    document.addEventListener("pointerdown", handlePointerDown, true);
    document.addEventListener("pointerup", handlePointerUp, true);
    document.addEventListener("mousedown", handlePointerDown, true);
    document.addEventListener("mouseup", handlePointerUp, true);
    document.addEventListener("click", handlePointerDown, true);
    document.addEventListener("keydown", handleKeyDown, true);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown, true);
      document.removeEventListener("pointerup", handlePointerUp, true);
      document.removeEventListener("mousedown", handlePointerDown, true);
      document.removeEventListener("mouseup", handlePointerUp, true);
      document.removeEventListener("click", handlePointerDown, true);
      document.removeEventListener("keydown", handleKeyDown, true);
    };
  }, [expanded, onDismiss, portalSelector, rootRef, isRelatedTarget]);
};

export const getRangeColumnClickContext = (target) => {
  const element = target?.closest ? target : null;
  const group = element?.closest?.("[data-range-group]");
  const toleranceCell = element?.closest?.("[data-range-tolerance-key]");
  return {
    key: group?.getAttribute("data-range-group") || null,
    inRangeColumn: Boolean(element?.closest?.("[data-range-cell]")),
    toleranceKey:
      toleranceCell?.getAttribute("data-range-tolerance-key") || null,
  };
};

// Range actions sit beside the editor, sometimes on another row of the same
// instrument. Dismissing on their pointer-down moves the button before click.
const isRelatedRangeAction = (target, editor) => {
  if (!target?.closest?.(".range-row-add, .range-row-delete, .range-qualifier-add")) return false;
  const editorGroup = getRangeColumnClickContext(editor).key;
  return Boolean(editorGroup) && getRangeColumnClickContext(target).key === editorGroup;
};

export const handoffMaterializedRangeToTolerance = ({
  kind,
  itemId,
  newRangeId,
  setPendingToleranceRangeKey,
  setExpandedRangeKeys,
}) => {
  if (!newRangeId) return;
  const groupKey = itemStateKey(kind, itemId);
  setPendingToleranceRangeKey(`${groupKey}:${newRangeId}`);
  // Queue the editor request and collapse the range group in the same event.
  // If the new expanded row renders first, it consumes the request and is then
  // unmounted by the click-away collapse, which leaves the collapsed tolerance
  // cell requiring a second click.
  setExpandedRangeKeys((previous) => {
    if (!previous.has(groupKey)) return previous;
    const next = new Set(previous);
    next.delete(groupKey);
    return next;
  });
};

// Inline-editable Description cell: mfr. / model / name as three tabbable
// sub-fields (feature/inline-instrument-tables). Edits stay local while typing
// and commit on blur, so we PUT the session once per field, not per keystroke.
// `onCommit(field, value)` receives field ∈ {make, model, name}.
// Per-area (+) button in the subsection header (replaces the instrument count).
// pointerEvents:auto is required because the area-section row sets
// `pointer-events:none` (App.css) — without this the button is unclickable.
const inlineAreaAddBtnStyle = {
  marginLeft: "8px",
  background: "transparent",
  border: "1px solid var(--border-color)",
  borderRadius: "4px",
  color: "var(--text-color-muted)",
  cursor: "pointer",
  padding: "0 7px",
  fontSize: "0.72rem",
  lineHeight: "1.6",
  pointerEvents: "auto",
};
const inlineDescInputStyle = {
  background: "transparent",
  border: "1px solid transparent",
  borderRadius: "4px",
  padding: "2px 5px",
  color: "var(--text-color)",
  font: "inherit",
  width: "100%",
};
function associatedTypeBRecords(item, library, submittedOnly = false) {
  const definition = item.instrument || {};
  if (Array.isArray(definition.typeBComponents)) return definition.typeBComponents;
  if (submittedOnly) return [];
  const linkedId = item.libraryInstrumentId || definition.libraryInstrumentId || definition.id || definition.sourceId;
  const match = library?.find(entry => linkedId && sameId(entry.id, linkedId))
    || library?.find(entry => definition.sourceId && sameId(entry.id, definition.sourceId))
    || library?.find(entry => (definition.manufacturer || definition.model) &&
      entry.manufacturer === definition.manufacturer && entry.model === definition.model && entry.typeBComponents?.length);
  return match?.typeBComponents || resolveInstrumentTypeB(item);
}

function InstrumentTypeBDialog({ target, session, library, onSave, onClose, readOnly = false }) {
  if (!target) return null;
  const item = (target.kind === "uut" ? session.uuts : session.tmdes)?.find(row => sameId(row.id, target.id));
  if (!item) return null;
  const title = `Associated Type B — ${formatInstrumentIdentity(item, "Instrument")}`;
  return ReactDOM.createPortal(
    <div className="modal-overlay instrument-typeb-overlay" onMouseDown={onClose}>
      <div className="modal-content instrument-typeb-dialog" role="dialog" aria-modal="true" aria-label={title}
        onMouseDown={event => event.stopPropagation()}>
        <div className="modal-header">
          <h3>{title}</h3>
          <SymbolButton type="button" className="modal-close-button" aria-label="Close associated Type B" onClick={onClose} />
        </div>
        <div className="instrument-typeb-dialog-body">
          <TypeBComponentsEditor components={associatedTypeBRecords(item, library, readOnly)} readOnly={readOnly}
            onChange={readOnly ? undefined : records => onSave(target.kind, { ...item, instrument: { ...item.instrument, typeBComponents: records } })}
            referenceUnit={item.instrument?.functions?.[0]?.unit || item.tolerance?.unit || ""} />
        </div>
      </div>
    </div>, document.body);
}

export const EditableDescriptionCell = ({
  make = "",
  model = "",
  name = "",
  nickname = "",
  onCommit,
  instruments = [],
  currentDefinitionId,
  onPickLibrary,
  readOnly = false,
}) => {
  const [local, setLocal] = useState({ make, model, name, nickname });
  const [editing, setEditing] = useState(false);
  const [open, setOpen] = useState(false);
  const anchorRef = useRef(null);
  // Enter commits a field but moves focus onto the editor itself, so a later
  // click away or Escape has no input blur to react to. Share the dismissal
  // the other instrument columns use instead of relying on that blur.
  const closeDescriptionEditor = useCallback(() => {
    const focused = document.activeElement;
    if (anchorRef.current?.contains(focused)) focused.blur?.();
    setEditing(false);
    setOpen(false);
  }, []);
  useInlineColumnDismiss({ expanded: editing, rootRef: anchorRef, onDismiss: closeDescriptionEditor });
  useLayoutEffect(() => {
    if (editing) anchorRef.current?.querySelector("input")?.focus();
  }, [editing]);
  useEffect(() => {
    setLocal({ make, model, name, nickname });
  }, [make, model, name, nickname]);

  const dismissDescriptionEditor = useCallback(() => {
    setLocal({ make, model, name, nickname });
    setEditing(false);
    setOpen(false);
  }, [make, model, name, nickname]);

  // Live library matches as the user types (make/model/name). Token-AND search
  // over the user's local + shared library (the `instruments` prop).
  const query = `${local.make || ""} ${local.model || ""} ${local.name || ""}`
    .trim()
    .toLowerCase();
  const tokens = query.split(/\s+/).filter(Boolean);
  const results = useMemo(() => {
    if (!onPickLibrary) return [];
    const matches = tokens.length
      ? (instruments || []).filter(inst => instrumentMatchesSearch(inst, query))
      : instruments || [];
    // Collapse each shared instrument and its linked local copies into one
    // "family": always surface the shared (in-sync) version, and only also list
    // a local when it actually diverges from shared (the changed version). This
    // stops an auto-created, unchanged local copy from hiding the shared entry.
    const families = new Map();
    const standalone = [];
    matches.forEach((inst) => {
      if (currentDefinitionId != null && sameId(inst.id, currentDefinitionId)) return;
      const family =
        inst.sourceId || (inst.scope === "validated" ? inst.id : null);
      if (!family) {
        standalone.push(inst);
        return;
      }
      if (!families.has(family)) families.set(family, { shared: null, locals: [] });
      const grp = families.get(family);
      if (inst.scope === "validated") grp.shared = inst;
      else grp.locals.push(inst);
    });
    const ordered = [];
    families.forEach((grp) => {
      if (grp.shared) ordered.push(grp.shared);
      grp.locals.forEach((loc) => {
        if (!grp.shared || diffFromSnapshot(loc).length > 0) ordered.push(loc);
      });
    });
    return [...ordered, ...standalone];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [instruments, query, onPickLibrary, currentDefinitionId]);

  const props = (field) => ({
    value: local[field] || "",
    onChange: (e) => {
      setLocal((s) => ({ ...s, [field]: e.target.value }));
      setOpen(true);
    },
    onFocus: () => {
      setEditing(true);
      setOpen(true);
    },
    // Read the live DOM value on blur (not closure state) so a commit is never
    // missed when focus moves in the same tick as the last keystroke.
    onBlur: (e) => {
      const next = e.target.value || "";
      const baseline = { make, model, name, nickname }[field] || "";
      if (next !== baseline) onCommit(field, next);
      const minimizingLibrary = anchorRef.current?.closest('.instrument-library-window') &&
        e.relatedTarget?.closest?.('[data-library-toggle], [aria-label="Close instrument library"]');
      // Delay so an onMouseDown pick on a dropdown row registers first.
      setTimeout(() => {
        const root = anchorRef.current;
        if (minimizingLibrary || root?.closest('.instrument-library-window[hidden]')) return;
        if (!root || (!root.contains(document.activeElement) && !document.activeElement?.closest?.(".inline-desc-search"))) {
          setEditing(false);
          setOpen(false);
        }
      }, 150);
    },
    onKeyDown: (e) => {
      if (e.key === "ArrowDown" && open) { e.preventDefault(); document.querySelector('.inline-desc-search [role="option"]')?.focus(); }
      finishInstrumentFieldOnEnter(e);
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        dismissDescriptionEditor();
      }
      if (field === "name" && e.key === "Tab" && !e.shiftKey) {
        setOpen(false);
        moveToNextInlineTableColumn(e);
      }
    },
    onMouseDown: (e) => e.stopPropagation(),
    onDoubleClick: (e) => {
      e.stopPropagation();
      e.currentTarget.select();
    },
    draggable: false,
    onDragStart: (e) => {
      e.preventDefault();
      e.stopPropagation();
    },
    className: "inline-desc-input",
  });

  // Keep the portaled dropdown glued to the cell while the table scrolls, and
  // flip it above the row when there isn't room below (so the list never gets
  // truncated off the bottom of the page with no way to reach the rest).
  const [menuPos, setMenuPos] = useState(null);
  const showMenu = open && query.length > 0 && results.length > 0;
  useLayoutEffect(() => {
    const fields = anchorRef.current?.querySelector(".inline-desc-fields");
    if (!showMenu || !fields) {
      setMenuPos(null);
      return undefined;
    }
    const updateMenuPos = () => {
      const rect = fields.getBoundingClientRect();
      const zoom = getDocumentZoom();
      const placement = getAnchoredMenuPlacement({
        anchorRect: { top: rect.top / zoom, bottom: rect.bottom / zoom, left: rect.left / zoom, right: rect.right / zoom },
        viewportWidth: window.innerWidth / zoom, viewportHeight: window.innerHeight / zoom,
        preferredWidth: Math.max(280, rect.width / zoom), preferredMaxHeight: 320, gap: 4,
      });
      setMenuPos({ ...placement, accent: getComputedStyle(fields).getPropertyValue("--function-input-accent").trim() });
    };
    updateMenuPos();
    // Opening a new or copied row can resize the table after the first layout.
    const observer = typeof ResizeObserver === "function" ? new ResizeObserver(updateMenuPos) : null;
    for (const element of [fields, fields.closest("tr"), fields.closest("table")]) {
      if (element) observer?.observe(element);
    }
    window.addEventListener("scroll", updateMenuPos, true);
    window.addEventListener("resize", updateMenuPos);
    return () => {
      observer?.disconnect();
      window.removeEventListener("scroll", updateMenuPos, true);
      window.removeEventListener("resize", updateMenuPos);
    };
  }, [showMenu]);

  const displayDescription = formatInstrumentIdentity({
    manufacturer: local.make, model: local.model, description: local.name, nickname: local.nickname,
  }, readOnly ? "Untitled instrument" : "Click to add description");
  return (
    <div ref={anchorRef} className="inline-desc-cell">
      {readOnly ? <span className="inline-desc-combined">{displayDescription}</span> : editing ? (
        <div className="inline-desc-fields" onMouseDown={(e) => e.stopPropagation()}>
          <label className="inline-desc-field">
            <input {...props("make")} placeholder="Mfr." className="inline-desc-subinput" />
            <span>Mfr.</span>
          </label>
          <label className="inline-desc-field">
            <input {...props("model")} placeholder="Model" className="inline-desc-subinput" />
            <span>Model</span>
          </label>
          <label className="inline-desc-field">
            <input {...props("name")} placeholder="Name" className="inline-desc-subinput" />
            <span>Name</span>
          </label>
          <label className="inline-desc-field inline-desc-field--nickname">
            <input {...props("nickname")} placeholder="Tag / nickname" className="inline-desc-subinput" />
            <span>Tag</span>
          </label>
        </div>
      ) : (
        <button
          type="button"
          className={`inline-desc-combined${displayDescription === "Click to add description" ? " is-empty" : ""}`}
          title="Edit manufacturer, model, and name"
          onMouseDown={(e) => {
            e.stopPropagation();
            if (e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey) return;
            e.preventDefault();
            setEditing(true);
            setOpen(true);
          }}
          onClick={(e) => {
            if (e.ctrlKey || e.metaKey || e.shiftKey) return;
            setEditing(true);
            setOpen(true);
            requestAnimationFrame(() => {
              anchorRef.current?.querySelector("input")?.focus();
            });
          }}
        >
          {displayDescription}
        </button>
      )}

      {showMenu &&
        menuPos &&
        ReactDOM.createPortal(
          <div
            className="inline-desc-search inline-unit-menu"
            style={{ top: menuPos.top, bottom: menuPos.bottom, left: menuPos.left, width: menuPos.width, maxHeight: menuPos.maxHeight, "--function-input-accent": menuPos.accent || "var(--primary-color)" }}
          >
            <div className="inline-unit-options" role="listbox" aria-label="Choose instrument" style={{ maxHeight: Math.max(1, menuPos.maxHeight - 12) }}>
            {results.map((inst) => {
              const detail = formatInstrumentRangeDetail(inst);
              const functions = instrumentFunctions(inst).map(fn => fn.name).filter(name => name !== "Measurement").join(", ");
              const state = computeSyncState(inst);
              const status = { red: [faFileLines, "Session only"], orange: [faUser, "My library"], yellow: [faClock, "Awaiting validation"], green: [faCheckCircle, "Validated shared"] }[state];
              return (
                <button
                  type="button"
                  role="option"
                  aria-selected={false}
                  key={inst.id}
                  className="inline-desc-search-item inline-unit-option"
                  onClick={event => { if (event.detail === 0) { onPickLibrary(inst); setOpen(false); } }}
                  onKeyDown={event => {
                    if (event.key === "Escape") { event.preventDefault(); dismissDescriptionEditor(); requestAnimationFrame(() => anchorRef.current?.querySelector(".inline-desc-combined")?.focus()); }
                    if (event.key === "ArrowDown" || event.key === "ArrowUp") { event.preventDefault(); (event.key === "ArrowDown" ? event.currentTarget.nextElementSibling : event.currentTarget.previousElementSibling)?.focus(); }
                  }}
                  // Pick before the editor blur; keyboard activation uses onClick.
                  onMouseDown={(e) => {
                    e.preventDefault();
                    onPickLibrary(inst);
                    setOpen(false);
                  }}
                >
                  <span
                    style={{
                      display: "flex",
                      flexDirection: "column",
                      gap: "2px",
                      minWidth: 0,
                    }}
                  >
                    <span
                      style={{
                        fontWeight: 500,
                        overflow: "hidden",
                        textOverflow: "ellipsis",
                        whiteSpace: "nowrap",
                      }}
                    >
                      {formatInstrumentIdentity(inst)}
                    </span>
                    {functions && <small>{functions}</small>}
                    {detail && (
                      <span
                        style={{
                          fontSize: "0.72rem",
                          color: "var(--text-color-muted)",
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                          whiteSpace: "nowrap",
                        }}
                      >
                        {detail}
                      </span>
                    )}
                  </span>
                  <span className={`inline-sync-badge inline-sync-badge--${state}`} role="img" aria-label={status[1]} title={status[1]}>
                    <FontAwesomeIcon icon={status[0]} />
                  </span>
                </button>
              );
            })}
            </div>
          </div>,
          document.body,
        )}
    </div>
  );
};

// Default divisor for a resolution's rounding distribution — rectangular, the
// standard assumption for a least-significant-digit / quantization error.
const RESOLUTION_DIST_DEFAULT = "3.464";

const EditableCustomFieldCell = ({ value = "", onCommit, ariaLabel, editLabel, expandOnFocus = true, readOnly = false }) => {
  const [draft, setDraft] = useState(value ?? "");
  const [editing, setEditing] = useState(false);
  const inputRef = useRef(null);
  useInlineEditorHandoff({ expanded: editing, rootRef: inputRef, onDismiss: () => setEditing(false) });
  useEffect(() => setDraft(value ?? ""), [value]);
  const commit = () => {
    if (String(draft) !== String(value ?? "")) onCommit?.(draft);
    setEditing(false);
  };
  const cancel = () => {
    setDraft(value ?? "");
    setEditing(false);
  };
  if (readOnly) return <span className={`inline-tolerance-summary${value ? "" : " is-empty"}`}>{value || "Not Set"}</span>;
  if (!editing) {
    return (
      <button
        type="button"
        className={`inline-tolerance-summary${value ? "" : " is-empty"}`}
        title="Edit field"
        onFocus={() => { if (expandOnFocus) setEditing(true); }}
        aria-label={editLabel}
        onMouseDown={(event) => { event.stopPropagation(); event.preventDefault(); setEditing(true); }}
        onClick={(event) => {
          event.stopPropagation();
          setEditing(true);
        }}
      >
        {value || "Not Set"}
      </button>
    );
  }
  return (
    <input
      autoFocus
      ref={inputRef}
      className="instrument-custom-field-input"
      aria-label={ariaLabel}
      onFocus={event => event.currentTarget.select()}
      style={{ width: `${Math.max(150, String(draft).length * 8 + 22)}px` }}
      value={draft}
      placeholder="Not Set"
      onChange={(event) => setDraft(event.target.value)}
      onBlur={commit}
      onKeyDown={(event) => {
        finishInstrumentFieldOnEnter(event);
        if (event.key === "Escape") {
          event.preventDefault();
          cancel();
        }
      }}
      onMouseDown={(event) => event.stopPropagation()}
      onClick={(event) => event.stopPropagation()}
    />
  );
};

export const instrumentCustomFieldGroup = (item, key, rows, index = 0) => {
  const valueAt = i => item.rangeCustomFields?.[rangeIdOf(rows[i].range)]?.[key] ?? item.customFields?.[key] ?? "";
  if (!rows) return { value: item.customFields?.[key] || "", rangeIds: [] };
  const group = consecutiveCellGroup(rows, index, valueAt);
  return group ? { value: group.value, rangeIds: group.rows.map(({ range }) => rangeIdOf(range)) } : null;
};

export const removeInstrumentCustomColumn = (sessionData = {}, kind, key) => {
  const listKey = kind === "uut" ? "uuts" : "tmdes";
  const columns = sessionData.instrumentCustomColumns || {};
  return {
    ...sessionData,
    instrumentCustomColumns: {
      ...columns,
      [kind]: (columns[kind] || []).filter((column) => column.key !== key),
    },
    [listKey]: (sessionData[listKey] || []).map((item) => {
      const customFields = { ...(item.customFields || {}) };
      delete customFields[key];
      const rangeCustomFields = Object.fromEntries(Object.entries(item.rangeCustomFields || {}).map(([id, fields]) => {
        const next = { ...fields }; delete next[key]; return [id, next];
      }));
      return { ...item, customFields, ...(item.rangeCustomFields ? { rangeCustomFields } : {}) };
    }),
  };
};

const EditableCustomColumnHeader = ({
  column,
  editing,
  onCommit,
  onEdit,
  onDelete,
  inputLabel = "Column name",
  onDraftChange,
  readOnly = false,
}) => {
  const editLabel = column.editLabel ?? column.label ?? "Name";
  const [draft, setDraft] = useState(editLabel);
  useEffect(() => { if (!editing) setDraft(editLabel); }, [editLabel, editing]);
  const finish = () => onCommit(String(draft || "").trim() || "Name");
  if (readOnly) return <span className="instrument-custom-column-header"><span className="instrument-custom-column-label">{column.label || "Name"}</span></span>;
  if (!editing) {
    return (
      <span className="instrument-custom-column-header">
        <button
          type="button"
          className="instrument-custom-column-label"
          title="Edit column name"
          onClick={(event) => {
            event.stopPropagation();
            setDraft(editLabel);
            onEdit(column.key);
          }}
        >
          {column.label || "Name"}
        </button>
        {onDelete && <SymbolButton
          type="button"
          className="instrument-custom-column-delete"
          title={`Delete ${column.label || "custom"} column`}
          aria-label={`Delete ${column.label || "custom"} column`}
          onClick={(event) => {
            event.stopPropagation();
            onDelete?.();
          }}
         />}
      </span>
    );
  }
  return (
    <input
      autoFocus
      className="instrument-custom-column-name-input"
      value={draft}
      aria-label={inputLabel}
      onChange={(event) => { setDraft(event.target.value); onDraftChange?.(event.target.value); }}
      onFocus={(event) => event.currentTarget.select()}
      onBlur={finish}
      onKeyDown={(event) => {
        finishInstrumentFieldOnEnter(event);
        if (event.key === "Escape") {
          setDraft(column.label || "Name");
          event.currentTarget.blur();
        }
      }}
      onClick={(event) => event.stopPropagation()}
    />
  );
};

const INSTRUMENT_COLUMN_RESIZE_EVENT = "uncert-size-instrument-column";
export const INSTRUMENT_SIZE_RESET_EVENT = TABLE_SIZE_RESET_EVENT;
const INSTRUMENT_COLUMN_DEFAULTS = {
  uut: {
    description: 240,
    range: 300,
    tolerance: 288,
    resolution: 300,
    sync: 96,
  },
  tmde: {
    description: 210,
    range: 252,
    tolerance: 228,
    distribution: 150,
    resolution: 300,
    sync: 96,
  },
};

const instrumentColumnKey = (column) => `custom:${column.key}`;

const INSTRUMENT_STANDARD_COLUMNS = {
  uut: ["description", "range", "tolerance", "resolution", "sync"],
  tmde: [
    "description",
    "range",
    "tolerance",
    "distribution",
    "resolution",
    "sync",
  ],
};

const INSTRUMENT_COLUMN_LABELS = {
  description: "Description",
  range: "Range",
  qualifier: "Qualifier",
  tolerance: "Tolerance",
  distribution: "Distribution",
  resolution: "Resolution",
  notes: "Notes",
  sync: "Status",
};

export const getInstrumentColumnOrder = (kind, customColumns = [], qualifierEnabled = false, libraryNotes = false) => {
  const order = [...(INSTRUMENT_STANDARD_COLUMNS[kind] || [])];
  if (qualifierEnabled) order.splice(order.indexOf("range") + 1, 0, ...Array.from({ length: Number(qualifierEnabled) }, (_, i) => i ? `qualifier${i + 1}` : "qualifier"));
  let legacyAnchor = "resolution";
  customColumns.forEach((column) => {
    const key = instrumentColumnKey(column);
    const requestedAnchor = column.insertAfter || legacyAnchor;
    const syncIndex = order.indexOf("sync");
    const anchorIndex = order.indexOf(requestedAnchor);
    const insertionIndex =
      anchorIndex >= 0 && anchorIndex < syncIndex ? anchorIndex + 1 : syncIndex;
    order.splice(insertionIndex, 0, key);
    if (!column.insertAfter) legacyAnchor = key;
  });
  if (libraryNotes) order.splice(order.indexOf("sync"), 0, "notes");
  return order;
};

const customColumnsAfter = (kind, customColumns, anchorKey, qualifierEnabled = false) => {
  const order = getInstrumentColumnOrder(kind, customColumns, qualifierEnabled);
  const byKey = new Map(
    customColumns.map((column) => [instrumentColumnKey(column), column]),
  );
  const start = order.indexOf(anchorKey) + 1;
  const result = [];
  for (let index = start; index < order.length; index += 1) {
    const column = byKey.get(order[index]);
    if (!column) break;
    result.push(column);
  }
  return result;
};

const uutTableTitle = (count) =>
  Number(count) > 1 ? "Units Under Test" : "Unit Under Test";

const selectedInstrumentDeleteLabel = (count) =>
  `Delete Instrument${Number(count) === 1 ? "" : "s"}`;

export const getInstrumentContextTargetIds = (selectedIds, clickedId) => {
  const currentSelection = Array.isArray(selectedIds) ? selectedIds : [];
  return currentSelection.some((id) => sameId(id, clickedId))
    ? [...currentSelection]
    : [clickedId];
};

const resolutionDistributionDisplayLabel = (option) =>
  String(option?.label || "");

const renderedInstrumentColumnWidths = (table) => {
  const headers = Array.from(table?.querySelectorAll("thead [data-instrument-column]") || []);
  if (!headers.length || headers.some(header => !header.getBoundingClientRect().width)) return null;
  return Object.fromEntries(headers.map(header => [header.dataset.instrumentColumn, header.getBoundingClientRect().width / (table.getBoundingClientRect().width / table.offsetWidth || 1)]));
};

const useInstrumentColumnWidths = (kind, customColumns = [], qualifierEnabled = false, scope = "workspace") => {
  const beginResize = usePointerResize();
  const customSignature = customColumns
    .map((column) => `${column.key}:${column.insertAfter || "legacy"}`)
    .join("|");
  const defaults = useMemo(() => {
    const base = scope === "simplified"
      ? { description: 420, sync: 72, __absolute: true, __fillColumn: "description" }
      : { ...(INSTRUMENT_COLUMN_DEFAULTS[kind] || {}), ...(scope === "library" && { notes: 190, sync: 80 }),
          ...Object.fromEntries(Array.from({ length: Number(qualifierEnabled) }, (_, index) => [index ? `qualifier${index + 1}` : 'qualifier', 220])) };
    customColumns.forEach((column) => {
      base[instrumentColumnKey(column)] = 160;
    });
    return base;
    // customSignature intentionally represents the dynamic column set.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kind, customSignature, qualifierEnabled, scope]);
  // Keep existing proportional defaults until the user resizes a column.
  // Explicit resizing stores pixels so neighboring columns retain their widths.
  const storageKey = `uncertalytics:${scope === "workspace" ? "" : `${scope}:`}${kind}:instrument-column-widths:v2`;
  const instanceIdRef = useRef(uuidv4());
  const beginSizeEdit = useTableSizeHistory(storageKey);
  const mergeDefaults = saved => ({ ...defaults, ...saved, ...(saved.__absolute && !Array.isArray(saved.__qualifierWidths)
    ? { __qualifierWidths: Object.keys(saved).filter(key => /^qualifier\d*$/.test(key)) } : {}) });
  const [widths, setWidths] = useState(() => {
    try {
      const saved = JSON.parse(window.localStorage.getItem(storageKey) || "{}");
      return mergeDefaults(saved);
    } catch {
      return defaults;
    }
  });

  useEffect(() => {
    const syncWidths = (event) => {
      if (
        event.detail?.kind !== kind ||
        (event.detail?.scope || "workspace") !== scope ||
        event.detail?.source === instanceIdRef.current
      ) {
        return;
      }
      setWidths(mergeDefaults(event.detail.widths));
    };
    window.addEventListener(INSTRUMENT_COLUMN_RESIZE_EVENT, syncWidths);
    return () =>
      window.removeEventListener(INSTRUMENT_COLUMN_RESIZE_EVENT, syncWidths);
  }, [kind, defaults, scope]);

  useEffect(() => {
    const resetWidths = event => {
      if (event.detail?.key && event.detail.key !== storageKey) return;
      try {
        const value = event.detail?.sizes?.[storageKey];
        if (value != null) {
          setWidths(mergeDefaults(JSON.parse(value)));
          return;
        }
        window.localStorage.removeItem(storageKey);
      } catch {
        // Reset still applies to the current view when storage is blocked.
      }
      setWidths(defaults);
    };
    window.addEventListener(INSTRUMENT_SIZE_RESET_EVENT, resetWidths);
    return () =>
      window.removeEventListener(INSTRUMENT_SIZE_RESET_EVENT, resetWidths);
  }, [defaults, storageKey]);

  const minimumWidth = useCallback((key) => {
    if (/^qualifier\d*$/.test(key)) return 48;
    if (!Object.hasOwn(INSTRUMENT_COLUMN_LABELS, key)) return 64;
    if (key === "sync") return 64;
    if (key === "notes") return 130;
    if (key === "distribution") return 60;
    if (key === "range") return 80;
    if (key === "tolerance" || key === "resolution") return 60;
    return 50;
  }, []);

  const keys = useMemo(
    () => scope === "simplified" ? ["description", "sync"] : getInstrumentColumnOrder(kind, customColumns, qualifierEnabled, scope === "library"),
    // customSignature intentionally captures insertion positions.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [kind, customSignature, qualifierEnabled, scope],
  );
  const resolvedWidths = useMemo(
    () =>
      Object.fromEntries(
        keys.map((key) => [key, key === "sync" ? Math.max(64, widths[key] || defaults[key]) : widths[key] || defaults[key] || 160]),
      ),
    [defaults, keys, widths],
  );
  const totalWidth = keys.reduce(
    (sum, key) => sum + resolvedWidths[key],
    0,
  );
  // Legacy absolute layouts may contain a deliberately narrowed qualifier.
  // New resizes record the actual qualifier keys touched by the user so a
  // resize elsewhere does not freeze automatic qualifier sizing.
  const manualQualifierWidths = widths.__qualifierWidths || (widths.__absolute
    ? keys.filter(key => /^qualifier\d*$/.test(key) && Object.hasOwn(widths, key)) : []);
  const preserveQualifierWidths = (next, key) => {
    if (keys.some(column => /^qualifier\d*$/.test(column))) {
      next.__qualifierWidths = [...new Set([...manualQualifierWidths, ...(/^qualifier\d*$/.test(key) ? [key] : [])])];
    }
    return next;
  };

  const saveWidths = useCallback(
    (next) => {
      try {
        window.localStorage.setItem(storageKey, JSON.stringify(next));
      } catch {
        // Column sizing remains available for this view when storage is blocked.
      }
      window.dispatchEvent(
        new CustomEvent(INSTRUMENT_COLUMN_RESIZE_EVENT, {
          detail: { kind, scope, widths: next, source: instanceIdRef.current },
        }),
      );
    },
    [kind, storageKey, scope],
  );

  const resizePair = useCallback((key, deltaPixels, tablePixelWidth, sourceWidths = null) => {
    if (!keys.includes(key)) return;
    const base = sourceWidths || widths;
    const total = keys.reduce((sum, k) => sum + (base[k] || defaults[k] || 160), 0);
    const scale = sourceWidths ? 1 : Math.max(1, tablePixelWidth || total) / total;
    const rendered = Object.fromEntries(keys.map(k => [k, (base[k] || defaults[k] || 160) * scale]));
    const next = preserveQualifierWidths(resizeTableColumn(widths.__absolute ? resolvedWidths : null, rendered, key, deltaPixels, minimumWidth(key)), key);
    next.__absolute = true;
    // The resized Status column must keep its requested width. Give unused
    // viewport space to its neighbour instead of expanding Status again.
    next.__fillColumn = key === keys[keys.length - 1] ? keys[keys.length - 2] : keys[keys.length - 1];
    setWidths(next);
    // Publish outside a React state updater: another mounted table may
    // synchronously receive this event and update its own state.
    saveWidths(next);
  }, [defaults, keys, minimumWidth, saveWidths, widths, resolvedWidths]);

  const startResize = useCallback(
    (event, key) => {
      if (event.button !== 0) return;
      event.preventDefault();
      event.stopPropagation();
      const startX = event.clientX;
      const table = event.currentTarget.closest("table");
      const visualScale = table?.offsetWidth ? table.getBoundingClientRect().width / table.offsetWidth : 1;
      const tablePixelWidth =
        event.currentTarget.closest("table")?.getBoundingClientRect().width ||
        1200;
      const startWidths = renderedInstrumentColumnWidths(event.currentTarget.closest("table")) || { ...resolvedWidths };

      const handleMove = (moveEvent) => {
        resizePair(
          key,
          (moveEvent.clientX - startX) / visualScale,
          tablePixelWidth,
          startWidths,
        );
      };
      beginResize(event, { onMove: handleMove, onFinish: beginSizeEdit() });
    },
    [beginResize, beginSizeEdit, resizePair, resolvedWidths],
  );

  return {
    keys,
    qualifierEnabled,
    isAutoQualifier: key => /^qualifier\d*$/.test(key) && !manualQualifierWidths.includes(key),
    fillColumn: widths.__fillColumn || keys[keys.length - 1],
    widthFor: (key) =>
      widths.__absolute ? `${resolvedWidths[key] || 160}px` : `${((resolvedWidths[key] || 160) / totalWidth) * 100}%`,
    tableWidth: widths.__absolute ? `${totalWidth}px` : "100%",
    minimumTableWidth: widths.__absolute ? totalWidth : keys.reduce((sum, key) => sum + minimumWidth(key), 0),
    startResize,
    resizeBy: (key, delta, table) => {
      const finish = beginSizeEdit();
      const rendered = renderedInstrumentColumnWidths(table);
      // Keyboard increments adjust the saved width, not temporary expansion
      // from an open editor or viewport fill. Opposite keys must round-trip.
      const source = widths.__absolute ? { ...(rendered || resolvedWidths), [key]: resolvedWidths[key] } : rendered;
      resizePair(key, delta, table?.getBoundingClientRect().width, source);
      finish();
    },
    fitColumn: (key, table) => {
      const finish = beginSizeEdit();
      const measured = measureTableColumnWidths(table, "instrumentColumn");
      const current = renderedInstrumentColumnWidths(table) || resolvedWidths;
      const next = preserveQualifierWidths({ ...resizeTableColumn(widths.__absolute ? resolvedWidths : null, current, key, (measured[key] || current[key]) - current[key], minimumWidth(key)), __absolute: true }, key);
      // Autofitting the final column keeps that measured width; its immediate
      // left neighbour becomes the sole viewport filler until a different fit.
      next.__fillColumn = key === keys[keys.length - 1] ? keys[keys.length - 2] : keys[keys.length - 1];
      setWidths(next); saveWidths(next);
      finish();
    },
    resetWidths: () => {
      const finish = beginSizeEdit();
      setWidths(defaults);
      saveWidths(defaults);
      finish();
    },
  };
};

const ResizableInstrumentHeader = ({
  children,
  columnKey,
  label,
  columns,
  className = "",
  onInsertAfter,
  nextLabel,
}) => (
  <th
    className={`instrument-resizable-header ${className}`.trim()}
    aria-label={label}
    data-instrument-column={columnKey}
    onDoubleClick={event => { if (!event.target.closest(".instrument-column-insert-button")) columns.fitColumn(columnKey, event.currentTarget.closest("table")); }}
  >
    <span className="instrument-resizable-header-content" title={label}>{children}</span>
    {onInsertAfter && (
      <SymbolButton add
        type="button"
        className="instrument-column-insert-button"
        popover="manual"
        // Preserve the pressed target until click: blurring an expanded editor
        // can shrink its column and move this button between down and up.
        onMouseDown={(event) => { event.preventDefault(); event.stopPropagation(); }}
        title={`Add column between ${label} and ${nextLabel}`}
        aria-label={`Add column between ${label} and ${nextLabel}`}
        onClick={(event) => {
          event.preventDefault();
          event.stopPropagation();
          onInsertAfter(columnKey);
        }}
       />
    )}
    <button
      type="button"
      className="instrument-column-resize-handle instrument-size-control"
      title={`Drag to resize ${label} column`}
      aria-label={`Resize ${label} column`}
      onPointerDown={(event) => columns.startResize(event, columnKey)}
      onDoubleClick={event => { event.stopPropagation(); columns.fitColumn(columnKey, event.currentTarget.closest("table")); }}
      onKeyDown={(event) => {
        if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
        event.preventDefault();
        columns.resizeBy(
          columnKey,
          event.key === "ArrowLeft" ? -12 : 12,
          event.currentTarget.closest("table"),
        );
      }}
    />
  </th>
);

const InstrumentTableColgroup = ({ columns }) => (
  <colgroup>
    {columns.keys.map((columnKey) => (
      <col key={columnKey} data-fill={columns.fillColumn === columnKey} data-qualifier-auto={columns.isAutoQualifier(columnKey) || undefined} style={{ width: columns.widthFor(columnKey) }} />
    ))}
  </colgroup>
);

const InstrumentTableHeader = ({
  kind,
  customColumns,
  columns,
  renderCustomColumnHeader,
  qualifierNames = [],
  qualifierEditNames,
  libraryMode = false,
  libraryRenderColumnHeader,
  onRenameQualifier,
  onInsertAfter,
}) => {
  const [editingQualifier, setEditingQualifier] = useState(null);
  const customByKey = new Map(
    customColumns.map((column) => [instrumentColumnKey(column), column]),
  );
  const order = columns.keys;
  const labelFor = (columnKey) => {
    const custom = customByKey.get(columnKey);
    if (custom) return custom.label || "Name";
    if (kind === "tmde" && columnKey === "tolerance") return libraryMode ? "Tolerance/Uncertainty" : "Uncertainty";
    if (columnKey.startsWith("qualifier")) return qualifierNames[Number(columnKey.slice(9) || 1) - 1] ?? "Qualifier";
    return INSTRUMENT_COLUMN_LABELS[columnKey] || columnKey;
  };
  return (
    <thead>
      <tr>
        {order.map((columnKey, index) => {
          const custom = customByKey.get(columnKey);
          const label = labelFor(columnKey);
          return (
            <ResizableInstrumentHeader
              key={columnKey}
              columnKey={columnKey}
              label={label}
              columns={columns}
              className={
                columnKey === "sync"
                  ? "cell-sync"
                  : columnKey === "distribution"
                    ? "cell-distribution"
                    : ""
              }
              onInsertAfter={columnKey !== "notes" && index < order.length - 1 ? onInsertAfter : null}
              nextLabel={index < order.length - 1 ? labelFor(order[index + 1]) : ""}
            >
              {custom
                ? renderCustomColumnHeader(kind, custom)
                : columnKey === "range"
                  ? (
                      <span className="range-header-cell">
                        <span>Range</span>
                      </span>
                    )
                  : columnKey.startsWith("qualifier") ? <EditableCustomColumnHeader readOnly={!onRenameQualifier} column={{ key: columnKey, label, editLabel: qualifierEditNames ? qualifierEditNames[Number(columnKey.slice(9) || 1) - 1] || "Qualifier" : label }} editing={editingQualifier === columnKey} onEdit={setEditingQualifier}
                      inputLabel={`Qualifier ${Number(columnKey.slice(9) || 1)} column name`}
                      onDraftChange={name => onRenameQualifier?.(Number(columnKey.slice(9) || 1) - 1, name)}
                      onCommit={name => { onRenameQualifier?.(Number(columnKey.slice(9) || 1) - 1, name); setEditingQualifier(null); }} />
                    : libraryMode && libraryRenderColumnHeader && ["description", "sync"].includes(columnKey)
                      ? libraryRenderColumnHeader(columnKey, label) : label}
            </ResizableInstrumentHeader>
          );
        })}
      </tr>
    </thead>
  );
};

const getInstrumentTableContentHeight = (container) => {
  const table = container?.querySelector?.(":scope > table");
  if (!table) return null;

  const tableHeight =
    table.getBoundingClientRect?.().height ||
    table.scrollHeight ||
    table.offsetHeight;
  if (!Number.isFinite(tableHeight) || tableHeight <= 0) return null;

  const style = window.getComputedStyle?.(container);
  const numberOf = (value) => Number.parseFloat(value || "0") || 0;
  const verticalChrome = style
    ? numberOf(style.paddingTop) +
      numberOf(style.paddingBottom) +
      numberOf(style.borderTopWidth) +
      numberOf(style.borderBottomWidth)
    : 0;
  const measuredScrollbar = Math.max(
    0,
    (container.offsetHeight || 0) -
      (container.clientHeight || 0) -
      (style
        ? numberOf(style.borderTopWidth) + numberOf(style.borderBottomWidth)
        : 0),
  );
  // The horizontal track is reserved even when the table currently fits.
  // Include that space when clamping a manual height or restoring auto height.
  return Math.ceil(tableHeight + verticalChrome + measuredScrollbar);
};

const clampInstrumentTableHeight = (requestedHeight, contentHeight = null) => {
  const maximum =
    Number.isFinite(contentHeight) && contentHeight > 0
      ? contentHeight
      : 100000;
  const minimum = Math.min(180, maximum);
  return Math.max(
    minimum,
    Math.min(maximum, Math.round(requestedHeight)),
  );
};

export const getAutoGrownInstrumentTableHeight = ({
  currentHeight,
  contentHeight,
}) => {
  if (
    !Number.isFinite(contentHeight) ||
    contentHeight <= 0
  ) {
    return currentHeight;
  }
  const requiredHeight = clampInstrumentTableHeight(
    contentHeight,
    contentHeight,
  );
  return Number.isFinite(currentHeight) && currentHeight >= requiredHeight
    ? currentHeight
    : requiredHeight;
};

export const getDisplayedInstrumentTableHeight = ({
  preferredHeight,
  contentHeight,
}) => {
  const hasPreferred = Number.isFinite(preferredHeight) && preferredHeight > 0;
  const hasContent = Number.isFinite(contentHeight) && contentHeight > 0;
  // Auto height follows the full table as instruments and ranges are added.
  if (!hasPreferred) return null;
  if (!hasContent) return preferredHeight;
  return Math.min(preferredHeight, contentHeight);
};

const useInstrumentTableHeight = (view, kind, instrumentCount = 0) => {
  const storageKey = `uncertalytics:${view}:${kind}:instrument-table-height:v2`;
  const containerRef = useRef(null);
  const tableLayoutRef = useInstrumentTableLayout(containerRef);
  const [contentHeight, setContentHeight] = useState(null);
  const [resizing, setResizing] = useState(false);
  const beginSizeEdit = useTableSizeHistory(storageKey);
  const [height, setHeight] = useState(() => {
    try {
      const saved = Number(window.localStorage.getItem(storageKey));
      return Number.isFinite(saved) && saved > 0 ? saved : null;
    } catch {
      return null;
    }
  });

  const [resetVersion, setResetVersion] = useState(0);
  const resetHeight = useCallback(event => {
    if (event?.detail?.key && event.detail.key !== storageKey) return;
    const container = containerRef.current;
    if (container) {
      container.style.removeProperty("height");
      container.style.removeProperty("max-height");
      container.style.removeProperty("flex");
    }
    const savedHeight = Number(event?.detail?.sizes?.[storageKey]);
    setHeight(Number.isFinite(savedHeight) && savedHeight > 0 ? savedHeight : null);
    setResetVersion(version => version + 1);
    if (savedHeight > 0) return;
    try {
      window.localStorage.removeItem(storageKey);
    } catch {
      // Reset still applies to the current view when storage is blocked.
    }
  }, [storageKey]);

  useEffect(() => {
    window.addEventListener(INSTRUMENT_SIZE_RESET_EVENT, resetHeight);
    return () =>
      window.removeEventListener(INSTRUMENT_SIZE_RESET_EVENT, resetHeight);
  }, [resetHeight]);

  useLayoutEffect(() => {
    // Auto height belongs to CSS. Observing it and writing React state feeds
    // fractional layout/scrollbar changes back through both instrument tables.
    // Only a user-constrained height needs a measured content limit.
    if (height === null || resizing) return undefined;
    const container = containerRef.current;
    if (!container) return undefined;

    const syncToContent = () => {
      const measuredContentHeight = getInstrumentTableContentHeight(container);
      if (!measuredContentHeight) return;
      setContentHeight((current) =>
        current === measuredContentHeight ? current : measuredContentHeight,
      );
    };

    syncToContent();
    const table = container.querySelector(":scope > table");
    if (!table || typeof ResizeObserver === "undefined") return undefined;
    const observer = new ResizeObserver(syncToContent);
    observer.observe(table);
    return () => observer.disconnect();
  }, [instrumentCount, height, resizing]);

  const startResize = useCallback(
    (event) => {
      event.preventDefault();
      event.stopPropagation();
      const startY = event.clientY;
      const container = containerRef.current;
      if (!container || !Number.isFinite(startY)) return;
      const finish = beginSizeEdit();
      setResizing(true);
      const startHeight = container.getBoundingClientRect().height || height || 340;
      let nextHeight = startHeight;
      const previousCursor = document.body.style.cursor;
      const previousUserSelect = document.body.style.userSelect;
      document.body.style.cursor = "row-resize";
      document.body.style.userSelect = "none";
      event.currentTarget.setPointerCapture?.(event.pointerId);

      const handleMove = (moveEvent) => {
        if (!Number.isFinite(moveEvent.clientY)) return;
        nextHeight = clampInstrumentTableHeight(
          startHeight + moveEvent.clientY - startY,
          getInstrumentTableContentHeight(container),
        );
        // Update the actual scroller during the drag so Electron never has to
        // wait for a React render before showing the new table height.
        container.style.height = `${nextHeight}px`;
        container.style.maxHeight = "none";
        container.style.flex = "0 0 auto";
      };
      const handleUp = () => {
        window.removeEventListener("pointermove", handleMove);
        window.removeEventListener("pointerup", handleUp);
        window.removeEventListener("pointercancel", handleUp);
        document.body.style.cursor = previousCursor;
        document.body.style.userSelect = previousUserSelect;
        setResizing(false);
        const fullHeight = getInstrumentTableContentHeight(container);
        if (fullHeight && nextHeight >= fullHeight - 2) {
          container.style.removeProperty("height");
          container.style.removeProperty("max-height");
          container.style.removeProperty("flex");
          resetHeight();
          finish();
          return;
        }
        setHeight(nextHeight);
        try {
          window.localStorage.setItem(storageKey, String(nextHeight));
        } catch {
          // Resizing remains available for this view when storage is blocked.
        }
        finish();
      };
      window.addEventListener("pointermove", handleMove);
      window.addEventListener("pointerup", handleUp, { once: true });
      window.addEventListener("pointercancel", handleUp, { once: true });
    },
    [beginSizeEdit, height, storageKey, resetHeight],
  );

  const displayedHeight = getDisplayedInstrumentTableHeight({
    preferredHeight: height,
    contentHeight,
  });

  return {
    resetVersion,
    isAuto: height === null && !resizing,
    containerRef: tableLayoutRef,
    containerStyle: displayedHeight
      ? {
          height: `${displayedHeight}px`,
          maxHeight: "none",
          flex: "0 0 auto",
          overflowY: "auto",
        }
      : { height: "auto", maxHeight: "none", flex: "0 0 auto", overflowY: "hidden" },
    startResize,
    resetHeight: () => {
      const finish = beginSizeEdit();
      resetHeight();
      finish();
    },
  };
};

const InstrumentTableHeightHandle = ({ kind, sizing }) => (
  <button
    style={{ "--auto-height-animation": sizing.resetVersion % 2 ? "instrument-auto-height-pulse" : "instrument-auto-height-pulse-repeat" }}
    type="button"
    className={`instrument-table-height-resize-handle instrument-size-control${sizing.isAuto ? " is-auto-height" : ""}`}
    data-sizing-mode={sizing.isAuto ? "auto" : "manual"}
    title={`${sizing.isAuto ? "Auto height: grows with instruments. " : ""}Drag to resize ${kind.toUpperCase()} table height; double-click to restore auto height`}
    aria-label={`Resize ${kind.toUpperCase()} table height`}
    onPointerDown={sizing.startResize}
    onDoubleClick={sizing.resetHeight}
  />
);

const InstrumentOrderControls = ({ instruments, functionKey, onMoveUp, onMoveDown }) => (
  instruments.filter(item => !functionKey || instrumentHasMeasurementArea(item, functionKey)).length > 1 &&
  <span
    className="instrument-order-controls instrument-order-controls--gutter"
    aria-label="Instrument order"
  >
    <button
      type="button"
      title="Move instrument up"
      aria-label="Move instrument up"
      onClick={(event) => {
        event.stopPropagation();
        onMoveUp?.();
      }}
    >
      <FontAwesomeIcon icon={faArrowUp} />
    </button>
    <button
      type="button"
      title="Move instrument down"
      aria-label="Move instrument down"
      onClick={(event) => {
        event.stopPropagation();
        onMoveDown?.();
      }}
    >
      <FontAwesomeIcon icon={faArrowDown} />
    </button>
  </span>
);

const reorderInstrumentInSession = (
  sessionData,
  kind,
  itemId,
  functionKey,
  direction,
) => {
  const listKey = kind === "uut" ? "uuts" : "tmdes";
  const list = [...(sessionData[listKey] || [])];
  const candidates = list
    .map((item, index) =>
      !functionKey || instrumentHasMeasurementArea(item, functionKey) ? index : -1,
    )
    .filter((index) => index >= 0);
  const currentListIndex = list.findIndex(
    (item) => String(item.id) === String(itemId),
  );
  const position = candidates.indexOf(currentListIndex);
  const targetPosition = position + direction;
  if (position < 0 || targetPosition < 0 || targetPosition >= candidates.length) {
    return sessionData;
  }
  const targetListIndex = candidates[targetPosition];
  [list[currentListIndex], list[targetListIndex]] = [
    list[targetListIndex],
    list[currentListIndex],
  ];
  return { ...sessionData, [listKey]: list };
};

const INLINE_COLUMN_CONTROL_SELECTOR =
  'input:not([disabled]):not([type="hidden"]), textarea:not([disabled]), select:not([disabled]), button.inline-unit-combobox:not([disabled]), button.inline-menu-select-trigger:not([disabled])';

// Opening a previously unset range creates its first range record
// asynchronously. Waiting a single animation frame is therefore racy: the
// cell can be expanded while its first input still does not exist. Resolve the
// live cell on every frame and focus only after the control has actually
// mounted. The bounded retry also avoids leaving an observer/timer behind.
const focusFirstInlineColumnControl = ({
  table,
  rowIndex,
  cellIndex,
  fallbackCell,
  origin,
}) => {
  let attempts = 0;
  const maxAttempts = 90;
  const schedule =
    typeof window.requestAnimationFrame === "function"
      ? window.requestAnimationFrame.bind(window)
      : (callback) => window.setTimeout(callback, 16);

  const attemptFocus = () => {
    const activeElement = document.activeElement;
    if (
      activeElement &&
      activeElement !== document.body &&
      activeElement !== origin &&
      table &&
      !table.contains(activeElement)
    ) {
      return;
    }

    const liveCell =
      table?.rows?.[rowIndex]?.cells?.[cellIndex] ||
      (fallbackCell?.isConnected ? fallbackCell : null);
    if (activeElement !== origin && liveCell?.contains(activeElement) && activeElement?.matches(INLINE_COLUMN_CONTROL_SELECTOR)) return;
    const firstControl = liveCell?.querySelector?.(
      INLINE_COLUMN_CONTROL_SELECTOR,
    );
    if (firstControl) {
      firstControl.focus();
      return;
    }

    attempts += 1;
    if (attempts < maxAttempts) schedule(attemptFocus);
  };

  schedule(attemptFocus);
};

const moveToNextInlineTableColumn = (event) => {
  const cell = event.target?.closest?.("td");
  if (!cell) return false;

  let nextCell = cell.nextElementSibling;
  while (nextCell) {
    const openButton = nextCell.querySelector?.(
      "button.inline-tolerance-summary:not([disabled])",
    );
    const existingControl = nextCell.querySelector?.(
      INLINE_COLUMN_CONTROL_SELECTOR,
    );
    if (openButton || existingControl) {
      event.preventDefault();
      event.stopPropagation();
      const table = cell.closest?.("table");
      const rowIndex = cell.parentElement?.rowIndex;
      const cellIndex = nextCell.cellIndex;
      if (openButton) openButton.click();
      focusFirstInlineColumnControl({
        table,
        rowIndex,
        cellIndex,
        fallbackCell: nextCell,
        origin: event.target,
      });
      return true;
    }
    nextCell = nextCell.nextElementSibling;
  }
  return false;
};

// Clean read-view label for a resolution: "0.01 V" (with its distribution as a
// tooltip), or an empty string when no resolution has been entered yet.
const formatResolutionSummaryText = (value, unit, fallbackUnit) => {
  if (value === undefined || value === null || String(value).trim() === "") {
    return "";
  }
  const unitLabel = getUnitDisplayLabel(unit || fallbackUnit || "");
  const text = groupDigits(toPlainNumber(value));
  return unitLabel ? `${text} ${unitLabel}` : text;
};

// Inline-editable Resolution cell, mirroring the Range / Tolerance columns:
//   • Read view (default): the clean formatted resolution string, so the table
//     snaps to a simple view at rest.
//   • Edit view (on click): the resolution magnitude, its unit, and the
//     distribution used when it enters the uncertainty budget.
// Closing is focus-driven (focusout), with the same portaled-unit-menu wrinkle
// the RangeCell handles (UnitSelect's menu lives on document.body).
export const ResolutionCellInput = ({
  value = "",
  unit = "",
  fallbackUnit = "",
  distribution = "",
  editable = true,
  onCommit,
  onCommitUnit,
  onCommitDistribution,
  openRequested = false,
  onOpenRequest,
  onOpenRequestHandled,
}) => {
  const [isEditing, setIsEditing] = useState(false);
  const [v, setV] = useState(() => toPlainNumber(value));
  const containerRef = useRef(null);
  useEffect(() => {
    setV(toPlainNumber(value));
  }, [value]);

  useEffect(() => {
    if (!openRequested) return;
    setIsEditing(true);
    onOpenRequestHandled?.();
  }, [openRequested, onOpenRequestHandled]);

  // Focus the magnitude field on open so a click-away always produces a
  // focusout (committing the in-progress value before the editor closes).
  useEffect(() => {
    if (!isEditing || !containerRef.current) return;
    const firstInput = containerRef.current.querySelector("input");
    firstInput?.focus();
  }, [isEditing]);

  const dismissResolutionEditor = useCallback(() => setIsEditing(false), []);
  useInlineColumnDismiss({
    expanded: isEditing,
    rootRef: containerRef,
    onDismiss: dismissResolutionEditor,
  });

  const summary = formatResolutionSummaryText(value, unit, fallbackUnit);

  if (!editable) {
    const dist = errorDistributions.find(entry => String(entry.value) === String(distribution || RESOLUTION_DIST_DEFAULT));
    return <span className="inline-tolerance-readview"><span className={`inline-tolerance-summary${summary ? "" : " is-empty"}`}
      title={summary && dist ? dist.label : undefined}>{summary || "Not Set"}</span></span>;
  }

  if (!isEditing) {
    const openEditor = (e) => {
      e.stopPropagation();
      setIsEditing(true);
    };
    return (
      <span className="inline-tolerance-readview">
        <button
          type="button"
          className={`inline-tolerance-summary${summary ? "" : " is-empty"}`}
          title={summary ? "Edit resolution" : "Set resolution"}
          aria-label={summary ? undefined : "Set resolution"}
          onMouseDown={(event) => {
            event.stopPropagation();
            if (event.button !== 0) return;
            event.preventDefault();
            onOpenRequest?.();
            openEditor(event);
          }}
          onClick={openEditor}
        >
          {summary || "Not Set"}
        </button>
      </span>
    );
  }

  const handleBlur = (event) => {
    const next = event.relatedTarget;
    if (isInstrumentScrollTarget(next)) return;
    if (next instanceof Element) {
      if (containerRef.current?.contains(next)) return;
      if (next.closest(".inline-unit-menu, .custom-unit-dialog")) return;
    }
    setIsEditing(false);
  };

  const distValue = String(distribution || RESOLUTION_DIST_DEFAULT);

  return (
    <span
      ref={containerRef}
      className="inline-resolution-editor instrument-resolution-editor"
      title=""
      onMouseDown={(e) => e.stopPropagation()}
      onBlur={handleBlur}
      onKeyDownCapture={(event) => {
        if (event.key !== "Escape") return;
        event.preventDefault();
        event.stopPropagation();
        dismissResolutionEditor();
      }}
    >
      <GrowingNumericInput
        type="text"
        inputMode="decimal"
        value={v}
        title="Resolution: smallest increment the instrument displays"
        placeholder="—"
        onChange={(e) => setV(e.target.value)}
        onBlur={(e) => {
          if ((e.target.value || "") !== String(value ?? "")) onCommit(e.target.value);
        }}
        onKeyDown={(e) => {
          finishInstrumentFieldOnEnter(e);
        }}
        className="inline-tolerance-input inline-resolution-input"
        style={{ width: `${Math.max(8, String(v).length + 2)}ch`, minWidth: `${Math.max(8, String(v).length + 2)}ch` }}
      />
      <UnitSelect
        value={unit || fallbackUnit || ""}
        ariaLabel="Resolution unit"
        onChange={onCommitUnit}
      />
      {onCommitDistribution && (
        <InlineMenuSelect
          value={distValue}
          options={errorDistributions}
          title="Distribution used when this resolution enters the budget"
          ariaLabel="Resolution distribution"
          onChange={onCommitDistribution}
          width="210px"
          menuWidth={240}
          className="inline-resolution-dist inline-unit-like-selector inline-distribution-select"
          getDisplayLabel={resolutionDistributionDisplayLabel}
        />
      )}
    </span>
  );
};

// Two-view spec-band Distribution cell (TMDE tables): a clean label at rest, a
// distribution dropdown on click, snapping back on click-out — mirroring the
// Range / Tolerance / Resolution columns. Only interactive when the tolerance
// actually carries a spec band (a divisor); otherwise it renders a static "—".
export const InlineDistributionCell = ({ divisor, editable = true, onChange }) => {
  const [isEditing, setIsEditing] = useState(false);
  const [fieldGeometry, setFieldGeometry] = useState({});
  const containerRef = useRef(null);
  const isUnset =
    !divisor || String(divisor) === String(DISTRIBUTION_NOT_SET);

  useEffect(() => {
    if (!isEditing || !containerRef.current) return;
    containerRef.current.querySelector("button")?.focus();
  }, [isEditing]);

  const dismissDistributionEditor = useCallback(() => setIsEditing(false), []);
  useInlineColumnDismiss({
    expanded: isEditing,
    rootRef: containerRef,
    onDismiss: dismissDistributionEditor,
  });

  const label = !isUnset
    ? resolveErrorDistribution(divisor)?.label ||
      `k=${divisor}`
    : "Not Set";

  // Read-only surfaces keep a compact label; editable tables use the shared
  // empty-state styling even before a tolerance band makes this cell active.
  if (!editable) {
    return <span className="inline-tolerance-readview"><span className={`inline-tolerance-summary inline-distribution-summary${isUnset ? " is-empty" : ""}`}>{label}</span></span>;
  }
  if (!isEditing) {
    const open = (e) => {
      e.stopPropagation();
      // A label can wrap in an authored narrow column. Preserve its actual
      // CSS-pixel box and typography when replacing it with the menu trigger;
      // fixed 118x24 sizing otherwise shrinks/recenters the text on click.
      const style = getComputedStyle(e.currentTarget);
      setFieldGeometry({
        '--distribution-field-width': style.width,
        '--distribution-field-height': style.height,
        fontSize: style.fontSize, fontWeight: style.fontWeight, fontStyle: style.fontStyle,
        fontFamily: style.fontFamily, lineHeight: style.lineHeight,
      });
      setIsEditing(true);
    };
    return (
      <span className="inline-tolerance-readview">
        <button
          type="button"
          className={`inline-tolerance-summary inline-distribution-summary${isUnset ? " is-empty" : ""}`}
          title={
            isUnset ? "Set distribution" : "Edit distribution"
          }
          onMouseDown={(event) => {
            // Hand off before the previous editor's blur changes row layout
            // and removes the read-view button that would receive click.
            event.preventDefault();
            open(event);
          }}
          onClick={open}
        >
          {label}
        </button>
      </span>
    );
  }

  const handleBlur = (event) => {
    const next = event.relatedTarget;
    if (isInstrumentScrollTarget(next)) return;
    // InlineMenuSelect renders its option list in a portal attached to
    // document.body. Moving focus from the trigger into that list therefore
    // looks like a blur outside this editor even though the user is still
    // choosing a distribution. Keep the editor mounted through selection and
    // restored trigger focus; otherwise a browser click can close the menu
    // before committing, or leave subsequent Tab navigation without an anchor.
    if (
      next &&
      (containerRef.current?.contains(next) ||
        next.closest?.(".inline-unit-menu"))
    ) {
      return;
    }
    setIsEditing(false);
  };

  return (
    <span
      ref={containerRef}
      className="inline-distribution-editor"
      title=""
      style={fieldGeometry}
      onMouseDown={(e) => e.stopPropagation()}
      onBlur={handleBlur}
      onKeyDownCapture={(event) => {
        if (event.key !== "Escape") return;
        event.preventDefault();
        event.stopPropagation();
        dismissDistributionEditor();
      }}
    >
      <InlineMenuSelect
        autoOpen
        value={resolveErrorDistribution(divisor)?.value || String(divisor || DISTRIBUTION_NOT_SET)}
        options={errorDistributions.map(option=>option.label===resolveErrorDistribution(divisor)?.label
          ? resolveErrorDistribution(divisor) : option)}
        ariaLabel="Spec band distribution"
        getDisplayLabel={option => option?.label}
        title="Distribution used for this tolerance band"
        // Keep the field mounted after selection; InlineMenuSelect restores its
        // trigger focus. Blur/Tab dismisses it after focus reaches the next cell.
        onChange={onChange}
        onTab={moveToNextInlineTableColumn}
        width="118px"
        menuWidth={240}
        className="inline-distribution-select"
      />
    </span>
  );
};

// Inline range editor: editable min/max for the active range, with a compact
// switcher when an instrument has more than one range.
const TOLERANCE_TYPE_OPTIONS = [
  { key: "reading", label: "IV", title: "Indicated value" },
  { key: "range", label: "% FS", title: "Percent of full scale" },
  { key: "floor", label: "Floor", title: "Absolute floor value" },
  { key: "db", label: "dB", title: "Decibel value" },
  {
    key: "singleSided",
    label: "Single Sided",
    title: "One-sided acceptance limit",
  },
];

const getToleranceComponent = (tolerance = {}, typeKey) =>
  tolerance?.[typeKey] || null;
const hasToleranceComponentValue = (component) => {
  if (!component) return false;
  return (
    component.high !== undefined ||
    component.low !== undefined ||
    component.value !== undefined ||
    component.limit !== undefined
  );
};
const firstToleranceType = (tolerance = {}) =>
  TOLERANCE_TYPE_OPTIONS.find((opt) =>
    hasToleranceComponentValue(getToleranceComponent(tolerance, opt.key)),
  )?.key || "reading";
// True when a tolerance term carries an actual numeric magnitude (not just an
// empty shell). Used to decide which terms to keep vs. drop when the editable
// tolerance cell closes — blank terms are excluded so the clean summary stays
// tidy. For %FS the magnitude is the high/low percent, NOT the FS reference
// value, so a range term with only an FS value still counts as blank.
const toleranceComponentHasNumericEntry = (typeKey, component) => {
  if (!component) return false;
  const finite = (x) =>
    x !== undefined &&
    x !== null &&
    x !== "" &&
    Number.isFinite(parseFloat(x));
  if (typeKey === "singleSided") return finite(component.limit);
  if (typeKey === "reading") {
    return (
      finite(component.value) || finite(component.high) || finite(component.low)
    );
  }
  return finite(component.high) || finite(component.low);
};
const toleranceComponentHasNumericValue = (typeKey, component) => {
  if (!component) return false;
  const nonZero = (x) =>
    Number.isFinite(parseFloat(x)) && parseFloat(x) !== 0;
  if (typeKey === "singleSided") return nonZero(component.limit);
  if (typeKey === "reading") {
    return (
      nonZero(component.value) ||
      nonZero(component.high) ||
      nonZero(component.low)
    );
  }
  return nonZero(component.high) || nonZero(component.low);
};
// Does this tolerance have at least one term with a real value? Drives the
// "Set tolerance…" placeholder vs. the compact summary in the read view.
const toleranceHasAnyValue = (tolerance = {}) =>
  TOLERANCE_TYPE_OPTIONS.some((opt) =>
    toleranceComponentHasNumericValue(opt.key, getToleranceComponent(tolerance, opt.key)),
  );
// Drop any tolerance term that carries no numeric value, leaving non-term keys
// (distribution, etc.) untouched. Applied on every tolerance write so a blank
// term the user left empty (or cleared) is excluded — no separate cleanup pass,
// which keeps a single write per edit and avoids clobbering races.
const pruneBlankToleranceTerms = (tolerance = {}) => {
  const next = { ...tolerance };
  TOLERANCE_TYPE_OPTIONS.forEach(({ key }) => {
    if (
      Object.prototype.hasOwnProperty.call(next, key) &&
      !toleranceComponentHasNumericValue(key, next[key]) &&
      !(key === "range" && next.range?.fullScaleManual && !toleranceComponentHasNumericEntry(key, next.range)) &&
      (!next[key]?._unitExplicit ||
        toleranceComponentHasNumericEntry(key, next[key]))
    ) {
      delete next[key];
    }
  });
  // Fold the legacy `readings_iv` alias into `floor` so a spec never carries two
  // separate "Floor Value" terms (which downstream would double-count): promote
  // it when there's no floor yet, otherwise drop the stale duplicate.
  if (next.readings_iv) {
    if (!next.floor) next.floor = next.readings_iv;
    delete next.readings_iv;
  }
  return next;
};

// A workbook-style single-sided tolerance is an acceptance limit, rather than
// an accuracy term to be combined with IV/FS/Floor/dB. Once it has a limit, it
// is therefore the sole authored tolerance case for the range.
export const applyToleranceCaseChange = (tolerance, typeKey, component) => {
  if (typeKey === "__replace__") {
    return pruneBlankToleranceTerms(component || {});
  }
  const next = { ...tolerance, [typeKey]: component };
  if (!toleranceComponentHasNumericValue(typeKey, component)) {
    return pruneBlankToleranceTerms(next);
  }
  if (typeKey === "singleSided") {
    TOLERANCE_TYPE_OPTIONS.forEach(({ key }) => {
      if (key !== "singleSided") delete next[key];
    });
  } else {
    delete next.singleSided;
  }
  return pruneBlankToleranceTerms(next);
};

const DOUBLE_SIDED_TOLERANCE_KEYS = ["reading", "range", "floor", "db"];

export const inferToleranceEditorMode = (tolerance = {}) => {
  if (tolerance?._editorMode?.sidedness === "single") {
    return { shape: "asymmetric", sidedness: "single" };
  }
  if (tolerance?._editorMode?.shape) {
    return {
      shape: tolerance._editorMode.shape === "asymmetric" ? "asymmetric" : "symmetric",
      sidedness: "double",
    };
  }
  if (toleranceComponentHasNumericValue("singleSided", tolerance.singleSided)) {
    return { shape: "asymmetric", sidedness: "single" };
  }
  const hasAsymmetricTerm = DOUBLE_SIDED_TOLERANCE_KEYS.some(
    (key) =>
      toleranceComponentHasNumericValue(key, tolerance[key]) &&
      toleranceTermMode(tolerance[key], key) !== "symmetric",
  );
  return {
    shape: hasAsymmetricTerm ? "asymmetric" : "symmetric",
    sidedness: "double",
  };
};

export const getTmdeAccuracyReadiness = (range = {}) => {
  const tolerance = range?.tolerances || range?.tolerance || range || {};
  const definition = tolerance.tmdeUncertaintyDefinition;
  if (definition?.kind === "table" || definition?.kind === "equation") {
    const numeric = value => value !== "" && value != null && Number.isFinite(Number(value));
    const hasValue = definition.kind === "table"
      ? (definition.rows || []).some(row => numeric(row.point) && numeric(row.values?.[definition.columns?.[0]?.id]?.value) && Number(row.values[definition.columns[0].id].value) >= 0)
      : validateBudgetEquation(definition.equation || "").status === "ok";
    if (!hasValue) return { ready: false, reason: "tolerance" };
    if (definition.mode !== "standard" && !definition.distribution) {
      return { ready: false, reason: "distribution" };
    }
    return { ready: true, reason: null };
  }
  const enteredKeys = [
    "reading",
    "range",
    "floor",
    "readings_iv",
    "db",
    "singleSided",
  ].filter((key) => {
    const normalizedKey = key === "readings_iv" ? "floor" : key;
    return toleranceComponentHasNumericValue(normalizedKey, tolerance[key]);
  });
  if (enteredKeys.length === 0) {
    return { ready: false, reason: "tolerance" };
  }
  const missingDistribution = enteredKeys.some((key) => {
    const component = tolerance[key] || {};
    const raw = component.distribution ?? tolerance.bandDistribution;
    return !raw || String(raw) === String(DISTRIBUTION_NOT_SET);
  });
  return missingDistribution
    ? { ready: false, reason: "distribution" }
    : { ready: true, reason: null };
};

const reshapeDoubleSidedComponent = (typeKey, component, shape) => {
  if (!component || typeof component !== "object") return component;
  const magnitude = componentLimitMagnitude(component, "high", typeKey);
  const parsed = parseFloat(magnitude);
  const high = typeKey === "floor" ? floorMagnitudeText(magnitude) : Number.isFinite(parsed) ? String(Math.abs(parsed)) : "";
  if (shape === "symmetric") {
    return {
      ...component,
      high,
      low: typeKey === "floor" ? floorBoundText(high, true) : high ? String(-Math.abs(parsed)) : "",
      ...(typeKey === "reading" ? { value: high } : {}),
      symmetric: true,
      thresholdSide: undefined,
    };
  }
  const existingLow = componentLimitMagnitude(component, "low", typeKey);
  const lowMagnitude = existingLow || high;
  const lowParsed = parseFloat(lowMagnitude);
  return {
    ...component,
    high,
    low: typeKey === "floor" ? floorBoundText(lowMagnitude, true) : Number.isFinite(lowParsed) ? String(-Math.abs(lowParsed)) : "",
    ...(typeKey === "reading" ? { value: "" } : {}),
    symmetric: false,
    thresholdSide: undefined,
  };
};

export const applyToleranceEditorMode = (
  tolerance = {},
  { shape = "symmetric", sidedness = "double" } = {},
) => {
  const nextShape = shape === "asymmetric" ? "asymmetric" : "symmetric";
  const nextSidedness =
    nextShape === "asymmetric" && sidedness === "single" ? "single" : "double";
  const next = { ...(tolerance || {}) };

  if (nextSidedness === "single") {
    const saved = {};
    DOUBLE_SIDED_TOLERANCE_KEYS.forEach((key) => {
      if (next[key]) saved[key] = next[key];
      delete next[key];
    });
    if (Object.keys(saved).length > 0) next._doubleSidedTerms = saved;
  } else {
    delete next.singleSided;
    const restored = next._doubleSidedTerms || {};
    DOUBLE_SIDED_TOLERANCE_KEYS.forEach((key) => {
      const component = next[key] || restored[key];
      if (component) next[key] = reshapeDoubleSidedComponent(key, component, nextShape);
    });
    delete next._doubleSidedTerms;
  }

  next._editorMode = { shape: nextShape, sidedness: nextSidedness };
  return pruneBlankToleranceTerms(next);
};
const defaultToleranceComponent = (typeKey, activeRange = {}, tolerance = {}, useRangeFullScale = true) => {
  const distribution = getBandDistDivisor(tolerance) || DISTRIBUTION_NOT_SET;
  if (typeKey === "range") {
    return {
      value: useRangeFullScale ? "" : activeRange?.max ?? "",
      high: "",
      low: "",
      unit: "%",
      distribution,
      symmetric: true,
    };
  }
  if (typeKey === "floor") {
    return {
      high: "",
      low: "",
      unit: "",
      distribution,
      symmetric: true,
    };
  }
  if (typeKey === "db") {
    return {
      high: "",
      low: "",
      multiplier: 20,
      ref: 1,
      distribution,
      symmetric: true,
    };
  }
  if (typeKey === "singleSided") {
    return {
      direction: "high",
      measurement: "known",
      limit: "",
      unit: "",
    };
  }
  return {
    value: "",
    high: "",
    low: "",
    unit: "%",
    distribution,
    symmetric: true,
  };
};
const componentLimitMagnitude = (component = {}, side = "high", typeKey = "") => {
  if (typeKey === "floor") {
    const value = component[side];
    if (value != null && value !== "") return floorMagnitudeText(value);
    return floorMagnitudeText(side === "low" && component.high != null && component.high !== "" ? component.high : component.value);
  }
  if (
    typeKey === "reading" &&
    toleranceTermMode(component) === "symmetric" &&
    component?.value !== undefined &&
    component.value !== null &&
    component.value !== ""
  ) {
    return toPlainNumber(Math.abs(parseFloat(component.value)));
  }
  const raw = component?.[side];
  if (raw !== undefined && raw !== null && raw !== "") {
    return toPlainNumber(Math.abs(parseFloat(raw)));
  }
  if (side === "low" && component?.high !== undefined && component.high !== "") {
    return toPlainNumber(Math.abs(parseFloat(component.high)));
  }
  if (
    typeKey !== "range" &&
    component?.value !== undefined &&
    component.value !== null &&
    component.value !== ""
  ) {
    return toPlainNumber(Math.abs(parseFloat(component.value)));
  }
  return "";
};
// Classify a tolerance term so the editor can pick the right input layout:
//   "symmetric"  — ±n (one input). Blank, mirrored, or both-zero limits.
//   "single"     — unilateral: exactly one limit is 0 (e.g. +1/-0 or +0/-1).
//   "asymmetric" — two non-zero limits with different magnitudes (+a/-b).
export const toleranceTermMode = (component = {}, typeKey = "") => {
  // Explicit threshold marker (workbook single-sided, Types 3/4): one limit
  // only, the other side unbounded. Distinct from a blank side, which stays
  // symmetric (a bare "+1" mirrors to ±1).
  if (component?.thresholdSide === "high" || component?.thresholdSide === "low") {
    return "single";
  }
  const high = parseFloat(component?.high);
  const low = parseFloat(component?.low);
  if (!Number.isFinite(high) || !Number.isFinite(low)) return "symmetric";
  if (typeKey === "floor") return floorBoundsAreSymmetric(high, low) ? "symmetric" : "asymmetric";
  const hZero = Math.abs(high) < 1e-12;
  const lZero = Math.abs(low) < 1e-12;
  if (hZero && lZero) return "symmetric";
  // A zero bound remains a real asymmetric limit (+0/-n or +n/-0). Only the
  // explicit thresholdSide marker represents an unbounded side.
  if (hZero || lZero) return "asymmetric";
  return Math.abs(Math.abs(high) - Math.abs(low)) > 1e-9 ? "asymmetric" : "symmetric";
};

// The unbounded direction of a single-sided (threshold) term. Returns "high"
// (≤ upper, no lower bound) or "low" (≥ lower, no upper bound), or "" if the
// term is not single-sided. Reads the explicit marker first, then falls back to
// legacy "+n/-0" data (the zero side is the unbounded one).
export const thresholdUnbounded = (component = {}) => {
  if (component?.thresholdSide === "high") return "low"; // magnitude on high => lower side open
  if (component?.thresholdSide === "low") return "high";
  const high = parseFloat(component?.high);
  const low = parseFloat(component?.low);
  if (!Number.isFinite(high) || !Number.isFinite(low)) return "";
  const hZero = Math.abs(high) < 1e-12;
  const lZero = Math.abs(low) < 1e-12;
  if (hZero && lZero) return "";
  if (lZero) return "low"; // +n/-0 => open below
  if (hZero) return "high"; // +0/-n => open above
  return "";
};
// True when a term needs more than the single ± input (i.e. single-sided or
// asymmetric). Kept for callers/tests that just need the yes/no.
export const componentIsAsymmetric = (component = {}) =>
  toleranceTermMode(component) !== "symmetric";

const TOLERANCE_SHAPE_OPTIONS = [
  {
    key: "symmetric",
    symbol: "±",
    label: "Symmetric",
    detail: "Equal plus and minus limits",
  },
  {
    key: "single",
    symbol: "≤",
    label: "Single-sided (threshold)",
    detail: "One limit only; the other side is unbounded",
  },
  {
    key: "asymmetric",
    symbol: "+−",
    label: "Asymmetric",
    detail: "Independent plus and minus limits",
  },
];

// The workbook's four single-sided cases are represented by their own
// tolerance row. IV, Full Scale, Floor, and dB only author double-sided terms.
const STANDARD_TOLERANCE_SHAPE_OPTIONS = TOLERANCE_SHAPE_OPTIONS.filter(
  (option) => option.key !== "single",
);

const toleranceShapeOption = (mode) =>
  TOLERANCE_SHAPE_OPTIONS.find((option) => option.key === mode) ||
  TOLERANCE_SHAPE_OPTIONS[0];

const componentUnitLabel = (typeKey, component = {}, activeRange = {}) => {
  if (typeKey === "reading") return "IV";
  if (typeKey === "range") return "% FS";
  if (typeKey === "floor") {
    return getUnitDisplayLabel(component.unit || activeRange?.unit || "");
  }
  if (typeKey === "db") return "dB";
  return "";
};
const toleranceInputStyleFor = (value, { minCh = 5 } = {}) => {
  const length = String(value ?? "").trim().length || minCh;
  const ch = Math.max(length + 2, minCh);
  return {
    width: `${ch}ch`,
    flexBasis: `${ch}ch`,
  };
};

const activeToleranceTypeKeys = (tolerance = {}) =>
  TOLERANCE_TYPE_OPTIONS.filter((opt) =>
    Object.prototype.hasOwnProperty.call(tolerance || {}, opt.key),
  ).map((opt) => opt.key);

const TOLERANCE_TERM_HELP = {
  reading: "percent of the indicated value (IV)",
  range: "percent of full scale (FS)",
  floor: "fixed amount added to the other terms",
  db: "decibels",
};

const ToleranceTermEditor = ({
  tolerance = {},
  activeRange = {},
  typeKey,
  showHighSign = true,
  forcedMode = null,
  showShapeControl = true,
  useRangeFullScale,
  onCommit,
}) => {
  const defaults = defaultToleranceComponent(typeKey, activeRange, tolerance, useRangeFullScale);
  const component = getToleranceComponent(tolerance, typeKey) || defaults;
  const [highValue, setHighValue] = useState(() =>
    componentLimitMagnitude(component, "high", typeKey),
  );
  const [lowValue, setLowValue] = useState(() =>
    componentLimitMagnitude(component, "low", typeKey),
  );
  const [fullScaleDraft, setFullScaleDraft] = useState(null);
  const maximum = rangeMaximum(activeRange);
  const automaticFS = useRangeFullScale && isAutomaticFullScale(component, maximum);
  const fullScale = fullScaleDraft ?? toPlainNumber(automaticFS ? maximum : component.value ?? maximum);
  // Three-way per-term layout (non-reading): "symmetric" ± (one input),
  // "single" single-sided / unilateral (one input + a direction swap, the other
  // limit pinned to 0), or "asymmetric" (independent + / − inputs). reading is
  // always symmetric. The mode resyncs from the data on a term/range switch (not
  // on every keystroke) so it stays sticky while editing.
  const [mode, setMode] = useState(() => toleranceTermMode(component, typeKey));
  const [shapeMenuRect, setShapeMenuRect] = useState(null);
  const shapeButtonRef = useRef(null);
  // For single-sided: true when the magnitude is on the − side (high pinned 0).
  const [singleNeg, setSingleNeg] = useState(
    () =>
      typeKey !== "reading" &&
      toleranceTermMode(component, typeKey) === "single" &&
      component.thresholdSide === "low",
  );
  useEffect(() => {
    const m = toleranceTermMode(component, typeKey);
    setMode(m);
    setSingleNeg(
      m === "single" && component.thresholdSide === "low",
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [typeKey, rangeIdOf(activeRange)]);

  useEffect(() => {
    setHighValue(componentLimitMagnitude(component, "high", typeKey));
    setLowValue(componentLimitMagnitude(component, "low", typeKey));
  }, [typeKey, component.high, component.low, component.value]);
  useEffect(() => setFullScaleDraft(null), [typeKey, rangeIdOf(activeRange), maximum, component.value]);

  const termMode = forcedMode || mode;
  const currentShape = toleranceShapeOption(termMode);
  // The single-sided magnitude input binds to whichever side is non-zero.
  const singleValue = singleNeg ? lowValue : highValue;
  const setSingleValue = singleNeg ? setLowValue : setHighValue;

  const commit = (patch = {}) => {
    const next = {
      ...defaults,
      ...component,
      ...(typeKey === "floor" ? { unit: physicalToleranceUnit(component, activeRange.unit) } : {}),
      // Clear the single-sided marker by default; a threshold patch re-sets it
      // below. This keeps symmetric/asymmetric commits from carrying a stale
      // thresholdSide.
      thresholdSide: undefined,
      ...patch,
    };
    onCommit(typeKey, next);
  };
  const commitLimit = (side, raw) => {
    const trimmed = String(raw ?? "").trim();
    if (trimmed === String(componentLimitMagnitude(component, side, typeKey))) return;
    const parsed = parseFloat(trimmed);
    // Symmetric (reading, or any term in ± mode): one magnitude mirrored to
    // both limits. reading also mirrors into `value`; %FS keeps its FS reference.
    if (termMode === "symmetric") {
      const magnitude = typeKey === "floor" ? floorMagnitudeText(trimmed) : trimmed === "" || Number.isNaN(parsed) ? "" : String(Math.abs(parsed));
      const patch = {
        high: magnitude,
        low: typeKey === "floor" ? floorBoundText(magnitude, true) : magnitude === "" ? "" : String(-Math.abs(parsed)),
        symmetric: true,
      };
      if (typeKey === "reading") patch.value = magnitude;
      commit(patch);
      return;
    }
    const next = {
      high:
        component.high ??
        (highValue === "" ? "" : String(Math.abs(parseFloat(highValue)))),
      low:
        component.low ??
        (lowValue === "" ? "" : String(-Math.abs(parseFloat(lowValue)))),
    };
    if (side === "high") {
      next.high = typeKey === "floor" ? floorMagnitudeText(trimmed) : trimmed === "" || Number.isNaN(parsed) ? "" : String(Math.abs(parsed));
    } else {
      next.low = typeKey === "floor" ? floorBoundText(trimmed, true) : trimmed === "" || Number.isNaN(parsed) ? "" : String(-Math.abs(parsed));
    }
    // In double-sided asymmetric mode a blank side means zero deviation.
    // Persist both bounds so display/calculation never infer a mirrored limit.
    // Leave an entirely blank term empty so it can still be removed.
    if (next.high !== "" || next.low !== "") {
      if (next.high === "") next.high = "0";
      if (next.low === "") next.low = "0";
    }
    const high = parseFloat(next.high);
    const low = parseFloat(next.low);
    commit({
      ...next,
      ...(typeKey === "reading" ? { value: "" } : {}),
      symmetric:
        !Number.isNaN(high) &&
        !Number.isNaN(low) &&
        (typeKey === "floor" ? floorBoundsAreSymmetric(high, low) : Math.abs(high + low) < 1e-9),
    });
  };
  const commitFullScale = (raw) => {
    if (fullScaleDraft === null) return;
    const trimmed = String(raw ?? "").trim();
    setFullScaleDraft(null);
    commit({ value: trimmed, fullScaleManual: useRangeFullScale && trimmed !== "" ? true : undefined });
  };
  // Single-sided commit: magnitude on the chosen side, 0 on the other. A blank
  // value clears the term (so it prunes out like any other empty term).
  const commitSingleValue = (raw, neg = singleNeg) => {
    const trimmed = String(raw ?? "").trim();
    const parsed = parseFloat(trimmed);
    if (trimmed === "" || Number.isNaN(parsed)) {
      commit({ high: "", low: "", symmetric: false, thresholdSide: undefined });
      return;
    }
    const mag = typeKey === "floor" ? floorMagnitudeText(trimmed) : String(Math.abs(parsed));
    // Threshold: the magnitude sits on one limit; the other side stays blank
    // (unbounded). neg => a lower limit (≥), else an upper limit (≤).
    commit(
      neg
        ? { high: "", low: typeKey === "floor" ? floorBoundText(trimmed, true) : String(-Math.abs(parsed)), symmetric: false, thresholdSide: "low" }
        : { high: mag, low: "", symmetric: false, thresholdSide: "high" },
    );
  };
  // Switch a term's shape (symmetric / single-sided / asymmetric), carrying the
  // current magnitude across so the value isn't lost, and re-shaping the limits.
  const changeMode = (nextMode) => {
    setShapeMenuRect(null);
    if (nextMode === termMode) return;
    const curMag = termMode === "single" ? singleValue : highValue;
    const parsed = parseFloat(curMag);
    const mag = typeKey === "floor" ? floorMagnitudeText(curMag) : curMag === "" || Number.isNaN(parsed) ? "" : String(Math.abs(parsed));
    setMode(nextMode);
    setSingleNeg(false);
    if (nextMode === "symmetric") {
      setHighValue(mag);
      setLowValue(mag);
      commit({ high: mag, low: typeKey === "floor" ? floorBoundText(mag, true) : mag === "" ? "" : String(-Math.abs(parsed)), symmetric: true });
    } else if (nextMode === "single") {
      // Default a new threshold to the upper side (≤): magnitude on high, the
      // lower side unbounded (blank).
      setHighValue(mag);
      setLowValue("");
      if (mag !== "") commit({ high: mag, low: "", symmetric: false, thresholdSide: "high" });
    } else {
      // asymmetric: seed the low input from the current magnitude when empty.
      const seededLow =
        lowValue === "" || lowValue === "0"
          ? mag
          : typeKey === "floor" ? floorMagnitudeText(lowValue) : String(Math.abs(parseFloat(lowValue)));
      setHighValue(mag);
      setLowValue(seededLow);
      commit({
        high: mag,
        low: typeKey === "floor" ? floorBoundText(seededLow, true) : seededLow === "" ? "" : String(-Math.abs(parseFloat(seededLow))),
        ...(typeKey === "reading" ? { value: "" } : {}),
        symmetric: false,
      });
    }
  };
  const toggleShapeMenu = () => {
    if (shapeMenuRect) {
      setShapeMenuRect(null);
      return;
    }
    const rect = shapeButtonRef.current?.getBoundingClientRect();
    if (rect) setShapeMenuRect(rect);
  };
  const readingUnitOptions = [
    { value: "%", label: "%" },
    { value: "ppm", label: "ppm" },
    { value: "ppb", label: "ppb" },
  ];
  const activeComponentUnit = component.unit || "%";
  const commitUnit = (unit) => {
    if (unit === activeComponentUnit) return;
    commit({ unit, _unitExplicit: true });
  };
  // Flip a single-sided term between + (high) and − (low) direction, keeping the
  // magnitude and pinning the other limit to 0.
  const toggleSingleDir = () => {
    const mag = singleValue;
    const nextNeg = !singleNeg;
    setSingleNeg(nextNeg);
    if (nextNeg) {
      setLowValue(mag);
      setHighValue("");
    } else {
      setHighValue(mag);
      setLowValue("");
    }
    commitSingleValue(mag, nextNeg);
  };
  const typeLabel = componentUnitLabel(typeKey, component, activeRange);
  // Field-level help: without it the browser shows the whole cell's summary on
  // every control in the expanded editor.
  const limitName = name => `${name}: ${TOLERANCE_TERM_HELP[typeKey] || "tolerance value"}`;
  const typeOption = TOLERANCE_TYPE_OPTIONS.find((opt) => opt.key === typeKey);
  const shapeMenu =
    shapeMenuRect
      ? ReactDOM.createPortal(
          <>
            <div
              className="inline-tolerance-shape-backdrop"
              onMouseDown={() => setShapeMenuRect(null)}
            />
            <div
              className="inline-tolerance-shape-menu"
              style={{
                top: `${Math.min(shapeMenuRect.bottom + 6, window.innerHeight - 132)}px`,
                left: `${Math.max(
                  8,
                  Math.min(shapeMenuRect.right - 172, window.innerWidth - 180),
                )}px`,
              }}
              onMouseDown={(e) => e.preventDefault()}
              role="menu"
            >
              {STANDARD_TOLERANCE_SHAPE_OPTIONS.map((option) => (
                <button
                  key={option.key}
                  type="button"
                  className={`inline-tolerance-shape-option${
                    option.key === termMode ? " is-active" : ""
                  }`}
                  onClick={() => changeMode(option.key)}
                  role="menuitemradio"
                  aria-checked={option.key === termMode}
                >
                  <span className="inline-tolerance-shape-option-copy">
                    <span>{option.label}</span>
                    <small>{option.detail}</small>
                  </span>
                </button>
              ))}
            </div>
          </>,
          document.body,
        )
      : null;

  return (
    <span className="inline-tolerance-term">
      <span className="inline-tolerance-limits">
        {termMode === "symmetric" && (
          <>
            {showHighSign && <span className="inline-tolerance-symbol">±</span>}
            <GrowingNumericInput
              type="text"
              inputMode="decimal"
              title={limitName("Tolerance")}
              value={highValue}
              placeholder="0"
              onChange={(e) => setHighValue(e.target.value)}
              onBlur={(e) => commitLimit("high", e.target.value)}
              onKeyDown={finishInstrumentFieldOnEnter}
              className="inline-tolerance-input"
              style={toleranceInputStyleFor(highValue)}
            />
          </>
        )}
        {termMode === "single" && (
          <>
            {/* True single-sided threshold: one limit only, the other side
                unbounded. "≤ +n" = upper limit; "≥ −n" = lower limit. */}
            <span
              className="inline-tolerance-symbol"
              title={singleNeg ? "Single-sided lower limit (≥)" : "Single-sided upper limit (≤)"}
            >
              {singleNeg ? "≥" : "≤"}
            </span>
            {showHighSign && (
              <span className="inline-tolerance-symbol">{singleNeg ? "−" : "+"}</span>
            )}
            <GrowingNumericInput
              type="text"
              inputMode="decimal"
              title={limitName(singleNeg ? "Lower limit" : "Upper limit")}
              value={singleValue}
              placeholder="0"
              onChange={(e) => setSingleValue(e.target.value)}
              onBlur={(e) => {
                if (e.target.value.trim() !== String(componentLimitMagnitude(component, singleNeg ? "low" : "high", typeKey))) {
                  commitSingleValue(e.target.value);
                }
              }}
              onKeyDown={finishInstrumentFieldOnEnter}
              className="inline-tolerance-input"
              style={toleranceInputStyleFor(singleValue)}
            />
            <button
              type="button"
              className="inline-tolerance-dir-toggle"
              title="Swap which side the limit is on (the other side stays unbounded)"
              aria-label="Swap single-sided direction"
              onMouseDown={(e) => e.preventDefault()}
              onClick={toggleSingleDir}
            >
              ⇄
            </button>
          </>
        )}
        {termMode === "asymmetric" && (
          <>
            <span className="inline-tolerance-symbol">−</span>
            <GrowingNumericInput
              type="text"
              inputMode="decimal"
              title={limitName("Lower limit")}
              value={lowValue}
              placeholder="0"
              onChange={(e) => setLowValue(e.target.value)}
              onBlur={(e) => commitLimit("low", e.target.value)}
              onKeyDown={finishInstrumentFieldOnEnter}
              className="inline-tolerance-input"
              style={toleranceInputStyleFor(lowValue)}
            />
            {showHighSign && <span className="inline-tolerance-symbol">+</span>}
            <GrowingNumericInput
              type="text"
              inputMode="decimal"
              title={limitName("Upper limit")}
              value={highValue}
              placeholder="0"
              onChange={(e) => setHighValue(e.target.value)}
              onBlur={(e) => commitLimit("high", e.target.value)}
              onKeyDown={finishInstrumentFieldOnEnter}
              className="inline-tolerance-input"
              style={toleranceInputStyleFor(highValue)}
            />
          </>
        )}
        {showShapeControl && termMode !== "single" && (
          <>
            <button
              ref={shapeButtonRef}
              type="button"
              className={`inline-tolerance-shape-button${
                shapeMenuRect ? " is-open" : ""
              }`}
              title="Change tolerance shape"
              aria-haspopup="menu"
              aria-expanded={Boolean(shapeMenuRect)}
              onMouseDown={(e) => e.preventDefault()}
              onClick={toggleShapeMenu}
            >
              <span>{currentShape.symbol}</span>
              <FontAwesomeIcon icon={faChevronDown} size="xs" />
            </button>
            {shapeMenu}
          </>
        )}
      </span>
      {(typeLabel || typeKey === "floor") &&
        (typeKey === "reading" || typeKey === "range" ? (
          <InlineMenuSelect
            value={activeComponentUnit}
            options={readingUnitOptions}
            ariaLabel={`${typeKey === "reading" ? "IV" : "Range/FS"} tolerance unit`}
            title={`Change ${typeKey === "reading" ? "IV" : "range/FS"} unit`}
            onChange={commitUnit}
            width="82px"
            menuWidth={132}
            className="inline-tolerance-unit-select"
            showOptionMeta={false}
            getDisplayLabel={() =>
              typeKey === "reading"
                ? `${activeComponentUnit} IV`
                : `${activeComponentUnit} FS`
            }
          />
        ) : typeKey === "floor" ? (
          <UnitSelect
            value={physicalToleranceUnit(component, activeRange.unit)}
            ariaLabel="Tolerance unit"
            onChange={(unit) => commit({ unit, _unitExplicit: true })}
            width="82px"
          />
        ) : (
          <span
            className={`inline-tolerance-chip inline-tolerance-chip--in-cell${
              typeKey === "floor" || typeKey === "db" ? " inline-tolerance-chip--static" : ""
            }`}
            title={typeOption?.label || typeLabel}
          >
            {typeLabel}
          </span>
        ))}
      {typeKey === "range" && (
        <span className="inline-tolerance-fs">
          <span>(FS=</span>
          <GrowingNumericInput
            type="text"
            inputMode="decimal"
            value={fullScale}
            placeholder="max"
            aria-label="Full scale"
            title={useRangeFullScale
              ? automaticFS ? "Using the range maximum. Type a value to set a fixed full scale." : "Fixed full scale. Clear the value to use the range maximum."
              : "Full scale"}
            onInput={(e) => setFullScaleDraft(e.currentTarget.value)}
            onChange={(e) => setFullScaleDraft(e.target.value)}
            onBlur={(e) => commitFullScale(e.target.value)}
            onKeyDown={finishInstrumentFieldOnEnter}
            className="inline-tolerance-input inline-tolerance-input--fs"
            style={{ ...toleranceInputStyleFor(fullScale, { minCh: 6 }), fontStyle: automaticFS && fullScaleDraft === null ? "italic" : "normal" }}
          />
          <span>{getUnitDisplayLabel(activeRange?.unit || "")}</span>
          <span>)</span>
        </span>
      )}
    </span>
  );
};

// The workbook represents single-sided tolerance with one physical limit. A
// known measurement supplies the nominal (Types 3/4); an unknown measurement
// deliberately leaves the nominal blank (Types 5/6).
const hasBlankRange = (ranges) => ranges.some(range =>
  ![range.min, range.max].some(value => value !== null && value !== undefined && String(value).trim() !== ""));

const SingleSidedToleranceEditor = ({
  tolerance = {},
  activeRange = {},
  onCommit,
}) => {
  const stored = getToleranceComponent(tolerance, "singleSided");
  const component = stored || defaultToleranceComponent("singleSided", activeRange, tolerance);
  const [direction, setDirection] = useState(component.direction === "low" ? "low" : "high");
  const [measurement, setMeasurement] = useState(
    component.measurement === "unknown" ? "unknown" : "known",
  );
  const [limit, setLimit] = useState(() => toPlainNumber(component.limit));
  const [directionMenuRect, setDirectionMenuRect] = useState(null);
  const directionButtonRef = useRef(null);

  useEffect(() => {
    if (!stored) return;
    setDirection(stored.direction === "low" ? "low" : "high");
    setMeasurement(stored.measurement === "unknown" ? "unknown" : "known");
    setLimit(toPlainNumber(stored.limit));
  }, [rangeIdOf(activeRange), stored?.direction, stored?.measurement, stored?.limit]);

  const commit = (patch = {}) => {
    onCommit("singleSided", {
      ...defaultToleranceComponent("singleSided", activeRange, tolerance),
      ...component,
      direction,
      measurement,
      unit: physicalToleranceUnit(component, activeRange.unit),
      ...patch,
    });
  };
  const limitLabel = direction === "low" ? "Lower limit" : "Upper limit";
  const unit = physicalToleranceUnit(component, activeRange.unit);
  const measurementOptions = [
    { value: "known", label: "Known nominal" },
    { value: "unknown", label: "Unknown nominal" },
  ];

  const selectMeasurement = (next) => {
    setMeasurement(next);
    commit({ measurement: next });
  };
  const selectDirection = (next) => {
    setDirectionMenuRect(null);
    setDirection(next);
    commit({ direction: next });
  };
  const toggleDirectionMenu = () => {
    if (directionMenuRect) {
      setDirectionMenuRect(null);
      return;
    }
    const rect = directionButtonRef.current?.getBoundingClientRect();
    if (rect) setDirectionMenuRect(rect);
  };
  const directionMenu =
    directionMenuRect
      ? ReactDOM.createPortal(
          <>
            <div
              className="inline-tolerance-shape-backdrop"
              onMouseDown={() => setDirectionMenuRect(null)}
            />
            <div
              className="inline-tolerance-shape-menu"
              style={{
                top: `${Math.min(directionMenuRect.bottom + 6, window.innerHeight - 100)}px`,
                left: `${Math.max(8, Math.min(directionMenuRect.left, window.innerWidth - 140))}px`,
              }}
              onMouseDown={(event) => event.preventDefault()}
              role="menu"
            >
              {["low", "high"].map((option) => (
                <button
                  key={option}
                  type="button"
                  className={`inline-tolerance-shape-option${
                    option === direction ? " is-active" : ""
                  }`}
                  onClick={() => selectDirection(option)}
                  role="menuitemradio"
                  aria-checked={option === direction}
                  aria-label={option === "low" ? "Low" : "High"}
                >
                  <span className="inline-tolerance-shape-option-copy">
                    <span>{option === "low" ? "Low (≥ lower limit)" : "High (≤ upper limit)"}</span>
                  </span>
                </button>
              ))}
            </div>
          </>,
          document.body,
        )
      : null;

  return (
    <span className="inline-tolerance-term inline-tolerance-term--single-sided">
      <span className="inline-tolerance-single-sided-header">
        <button
          ref={directionButtonRef}
          type="button"
          className={`inline-tolerance-chip inline-tolerance-chip--in-cell inline-tolerance-chip--button${
            directionMenuRect ? " is-open" : ""
          }`}
          title="Single-sided direction"
          aria-label="Single-sided direction"
          aria-haspopup="menu"
          aria-expanded={Boolean(directionMenuRect)}
          onMouseDown={(event) => event.preventDefault()}
          onClick={toggleDirectionMenu}
        >
          {`Single Sided ${direction === "low" ? "Low" : "High"}`}
          <FontAwesomeIcon icon={faChevronDown} size="xs" />
        </button>
      </span>
      {directionMenu}
      {measurementOptions.map(({ value, label }) => {
        const isSelected = measurement === value;
        return (
          <span
            key={value}
            className={`inline-tolerance-single-sided-row${isSelected ? " is-selected" : ""}`}
          >
            <label className="inline-tolerance-single-sided-choice">
              <input
                type="radio"
                name={`single-sided-measurement-${rangeIdOf(activeRange) || "new"}`}
                checked={isSelected}
                onChange={() => selectMeasurement(value)}
              />
              <span>{label}</span>
            </label>
            <span className="inline-tolerance-limits">
        <span className="inline-tolerance-symbol" title={limitLabel}>
          {direction === "low" ? "≥" : "≤"}
        </span>
        <GrowingNumericInput
          type="text"
          inputMode="decimal"
          value={isSelected ? limit : ""}
          aria-label={`${label} ${limitLabel}`}
          title={`${limitLabel}, ${label.toLowerCase()}`}
          disabled={!isSelected}
          onChange={(event) => setLimit(event.target.value)}
          onBlur={(event) => {
            const next = event.target.value.trim();
            if (next !== toPlainNumber(component.limit)) commit({ limit: next });
          }}
          onKeyDown={finishInstrumentFieldOnEnter}
          className="inline-tolerance-input"
        />
      </span>
      <UnitSelect
        value={unit}
        ariaLabel="Single-sided tolerance unit"
        onChange={(nextUnit) => commit({ unit: nextUnit, _unitExplicit: true })}
        width="82px"
      />
          </span>
        );
      })}
    </span>
  );
};

// Two-view tolerance / error-limit cell.
//   • Read view (default): a compact, clean "±(n %IV + n %FS + n lb)" summary —
//     only terms that actually carry a value are shown, so the column stays
//     easy to scan when nobody is editing.
//   • Edit view (on click): EVERY tolerance type is shown with blank fields. The
//     user fills in only the terms that apply; blank terms are dropped by the
//     commit itself (see setRangeToleranceComponent) so they're excluded from
//     both the summary and the math.
//
// Closing is driven by a click outside the containing table. This keeps the
// editor open while users move among other table cells or tolerance controls.
// The close is deferred so a blurred input commits before the editor unmounts.
// Independent sources share the instrument description, but never participate
// in range calculations. Selection and deletion share the range-row controls.
export const InstrumentUncertaintyRow = ({ source, activeRange, referencePoint, style, onChange, onRemove, onAddSecondary, readOnly = false, sourceIndex = 0, sourceCount = 1, rowProps = {}, selected = false, showRowActions = false, qualifierEnabled = false, includeDistribution = true, renderCustomAfter = () => null }) => {
  const sourceRowRef = useRef(null);
  useLayoutEffect(() => {
    if (sourceIndex !== 0) return undefined;
    const row = sourceRowRef.current;
    if (!row) return undefined;
    const rows = [row];
    while (rows.length < sourceCount && rows.at(-1).nextElementSibling?.hasAttribute('data-uncertainty-source-id')) rows.push(rows.at(-1).nextElementSibling);
    const measure = () => {
      const first = row.querySelector('.cell-range'), last = rows.at(-1).querySelector('.cell-range');
      const scale = row.getBoundingClientRect().height / row.offsetHeight || 1;
      first.style.setProperty('--uncertainty-rail-height', `${(last.getBoundingClientRect().bottom - first.getBoundingClientRect().top) / scale}px`);
    };
    const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(measure) : null;
    rows.forEach(node => observer?.observe(node));
    window.addEventListener('resize', measure);
    measure();
    return () => { observer?.disconnect(); window.removeEventListener('resize', measure); };
  }, [sourceIndex, sourceCount]);
  const [editingName, setEditingName] = useState(false);
  const [openEditor, setOpenEditor] = useState(false);
  const [name, setName] = useState(source.name || "");
  useEffect(() => setName(source.name || ""), [source.name]);
  const kind = source.kind || "parametric";
  const tolerance = { ...(source.tolerance || {}),
    tmdeUncertaintyDefinition: kind === "parametric" ? null : source.dynamicDefinition };
  const isConfigured = kind === "parametric" ? toleranceHasAnyValue(tolerance)
    : source.dynamicDefinition && !isEmptyDefinition(source.dynamicDefinition);
  const summary = !isConfigured ? "Not Set" : !referencePoint && kind !== "parametric"
    ? (kind === "table" ? "Table" : "Equation")
    : getCollapsedSpecRows(tolerance, referencePoint, activeRange).join("; ") || "Not Set";
  const rangeCustomCells = renderCustomAfter("range");
  const qualifierCustomCells = Array.from({ length: Number(qualifierEnabled) }, (_, index) =>
    renderCustomAfter(index ? `qualifier${index + 1}` : "qualifier"));
  const splitQualifierCells = [rangeCustomCells, ...qualifierCustomCells.slice(0, -1)]
    .some(cells => React.Children.count(cells) > 0);
  const distributionControl = <InlineDistributionCell editable={!readOnly}
      divisor={getBandDistDivisor(tolerance)}
      onChange={distribution => onChange(kind === "parametric" ? { ...source, tolerance: {
        ...applyBandDistribution(source.tolerance || {}, distribution), bandDistribution: distribution,
        ...(source.tolerance?.db ? { db: { ...source.tolerance.db, distribution } } : {}),
      } } : { ...source, dynamicDefinition: { ...source.dynamicDefinition,
        mode: source.dynamicDefinition?.mode === "standard" ? "tolerance" : source.dynamicDefinition?.mode, distribution } })} />;
  const commitName = () => { if (name !== source.name) onChange({ ...source, name }); };
  return <tr {...rowProps} ref={sourceRowRef} className={`instrument-function-row inline-range-row instrument-uncertainty-row${selected ? " instrument-selected is-selected-range" : ""}`}
    data-range-id={uncertaintyRowId(source.id)} data-range-selected={selected}
    data-uncertainty-source-id={source.id} data-single-source={sourceCount === 1 || undefined} style={{ ...style, "--uncertainty-source-count": sourceCount }}>
    {renderCustomAfter("description")}
    <td className="cell-range instrument-uncertainty-name-cell" data-range-cell colSpan={splitQualifierCells ? 1 : 1 + qualifierCustomCells.length}>
      {sourceIndex === 0 && <span className="instrument-uncertainty-rail" aria-label="Additional uncertainty"><span>{sourceCount === 1 ? <>ADD’L<br />UNC.</> : "ADD’L UNCERTAINTY"}</span></span>}
      <div className="range-row-cell">
      <div className="instrument-source-row-name">
        {readOnly ? <span className={`inline-tolerance-summary${source.name ? "" : " is-empty"}`}>{source.name || "Uncertainty"}</span> : editingName ? <input className="instrument-custom-field-input instrument-source-name-input" aria-label="Uncertainty name" value={name} autoFocus
          placeholder="Name" onChange={event => setName(event.target.value)}
          onBlur={() => { commitName(); setEditingName(false); }}
          onKeyDown={event => {
            if (event.key === "Tab" && !event.shiftKey) { event.preventDefault(); commitName(); setEditingName(false); setOpenEditor(true); }
            if (event.key === "Enter") { event.preventDefault(); event.stopPropagation(); commitName(); setEditingName(false); }
          }} /> : <button type="button" className={`inline-tolerance-summary${source.name ? "" : " is-empty"}`} onClick={() => setEditingName(true)}>{source.name || "Uncertainty"}</button>}
      </div>
        {!readOnly && showRowActions && <SymbolButton type="button" className="range-row-delete" title="Delete uncertainty" aria-label={`Remove ${source.name || "uncertainty"}`}
          onMouseDown={event => event.stopPropagation()}
          onClick={event => { event.stopPropagation(); onRemove(); }} />}
      </div>
    </td>
    {rangeCustomCells}
    {qualifierCustomCells.map((custom, index) => <React.Fragment key={index}>{splitQualifierCells && <td />}{custom}</React.Fragment>)}
    <td className="cell-tolerance" onMouseDownCapture={event => {
      // Keep the name field mounted until the summary receives its click.
      // Blurring it on pointer-down can resize the row and move the target.
      if (editingName && event.button === 0 && event.target.closest(".inline-tolerance-summary")) event.preventDefault();
    }}><InlineToleranceCell tolerance={tolerance} activeRange={activeRange}
      referencePoint={referencePoint} biasRole="source" editable readOnly={readOnly} summaryOverride={summary} onAddSecondary={onAddSecondary}
      openRequested={openEditor} onOpenRequestHandled={() => setOpenEditor(false)}
      onCommit={(type, value) => {
        const updated = applyToleranceCaseChange(tolerance, type, value);
        const { tmdeUncertaintyDefinition, ...manual } = updated;
        onChange({ ...source, kind: tmdeUncertaintyDefinition?.kind || "parametric", tolerance: manual,
          ...(tmdeUncertaintyDefinition ? { dynamicDefinition: tmdeUncertaintyDefinition } : {}) });
      }} />
      {/* The UUT table has no Distribution column. */}
      {!includeDistribution && <div className="instrument-uncertainty-distribution">{distributionControl}</div>}
    </td>
    {renderCustomAfter("tolerance")}
    {includeDistribution && <><td className="cell-distribution">{distributionControl}</td>
    {renderCustomAfter("distribution")}</>}
    <td className="cell-resolution">N/A</td>
    {renderCustomAfter("resolution")}
  </tr>;
};

export const InlineToleranceCell = ({
  tolerance = {},
  activeRange = {},
  referencePoint,
  measurementPoint = referencePoint,
  useRangeFullScale = true,
  dynamicComponent,
  editable,
  readOnly = false,
  showMeasurementStatus = false,
  biasRole,
  onCommit,
  openRequested = false,
  onOpenRequest,
  onOpenRequestHandled,
  onEditingChange,
  onAddSecondary,
  onUncertaintyKindChange,
  summaryOverride,
}) => {
  const [isEditing, setIsEditing] = useState(openRequested);
  const [selectedSourceId, setSelectedSourceId] = useState(null);
  const secondarySources = biasRole === "tmde" && !onAddSecondary ? tolerance.tmdeSecondaryUncertainties || [] : [];
  const selectedSecondary = secondarySources.find(source => source.id === selectedSourceId);
  const selectedTolerance = selectedSecondary?.tolerance || tolerance;
  const selectedDefinition = selectedSecondary?.dynamicDefinition ||
    (!selectedSecondary && tolerance.tmdeUncertaintyDefinition);
  const selectedType = selectedSecondary?.kind ||
    (!selectedSecondary && selectedDefinition?.kind) || "parametric";
  const activeBiasRole = selectedSecondary || biasRole === "source" ? null : biasRole;
  const containerRef = useRef(null);
  const onEditingChangeRef = useRef(onEditingChange);
  const inferredMode = inferToleranceEditorMode(tolerance);
  const [shapeMode, setShapeMode] = useState(inferredMode.shape);
  const [sidedness, setSidedness] = useState(inferredMode.sidedness);
  // Reopening a configured range returns to its bias editor. Tolerance mode
  // remains independent, so toggling Bias never rewrites or clears limits.
  const [dynamicModebarTarget, setDynamicModebarTarget] = useState(null);
  const [showBias, setShowBias] = useState(() => Boolean(biasRole && tolerance.bias?.value != null && tolerance.bias.value !== ""));

  useLayoutEffect(() => {
    const next = inferToleranceEditorMode(selectedTolerance);
    setShapeMode(next.shape);
    setSidedness(next.sidedness);
  }, [selectedSourceId, rangeIdOf(activeRange), selectedTolerance?._editorMode?.shape, selectedTolerance?._editorMode?.sidedness]);
  useLayoutEffect(() => {
    setShowBias(Boolean(biasRole && tolerance.bias?.value != null && tolerance.bias.value !== ""));
    // Range navigation restores its configured bias; editing a number or mode
    // does not override an intentional local toggle back to tolerance.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rangeIdOf(activeRange), isEditing]);


  useLayoutEffect(() => {
    if (!openRequested) return;
    setIsEditing(true);
    onOpenRequestHandled?.();
  }, [openRequested, onOpenRequestHandled]);

  useLayoutEffect(() => {
    onEditingChangeRef.current = onEditingChange;
  }, [onEditingChange]);

  useLayoutEffect(() => {
    onEditingChangeRef.current?.(isEditing);
  }, [isEditing]);

  // Start at the saved magnitude, or the top magnitude for an empty source.
  // The full-scale reference is not a tolerance magnitude.
  useLayoutEffect(() => {
    if (readOnly || !isEditing || !containerRef.current) return;
    // A saved equation opens as KaTeX. Only focus a raw equation when an empty
    // or incomplete draft actually exposes an input; don't select a variable
    // merely because the formatted equation has no text field.
    const inputs = Array.from(containerRef.current.querySelectorAll(selectedType === "equation"
      ? '.dynamic-equation-entry input'
      : selectedType === "table" ? '.dynamic-budget-editor input:not([disabled])'
        : '.inline-tolerance-input:not(.inline-tolerance-input--fs):not([disabled])'));
    const firstControl = (selectedType === "parametric" && inputs.find(input => input.value.trim() !== "")) || inputs[0];
    firstControl?.focus({ preventScroll: true });
    firstControl?.select();
  }, [readOnly, isEditing, selectedType, selectedSourceId, dynamicModebarTarget]);

  const dismissToleranceEditor = useCallback(() => { setIsEditing(false); }, []);
  useInlineColumnDismiss({
    expanded: isEditing,
    rootRef: containerRef,
    onDismiss: dismissToleranceEditor,
  });

  const updateSelectedSource = patch => {
    if (readOnly) return;
    if (selectedSecondary) {
      onCommit("__replace__", { ...tolerance, tmdeSecondaryUncertainties: secondarySources.map(source =>
        source.id === selectedSecondary.id ? { ...source, ...patch } : source) });
    } else {
      onCommit("__replace__", { ...tolerance, ...patch });
    }
  };
  const commitSelectedTolerance = (typeKey, component) => {
    if (readOnly) return;
    if (!selectedSecondary) return onCommit(typeKey, component);
    updateSelectedSource({ tolerance: applyToleranceCaseChange(selectedTolerance, typeKey, component) });
  };
  const summary = summaryOverride ?? getCollapsedSpecRows({ ...activeRange, ...tolerance }, referencePoint, activeRange)[0] ?? "";

  // Read-only surfaces (no save handler) just render the clean summary.
  if (!editable) {
    return <StackedToleranceSummary text={summary || "Not Set"} />;
  }

  if (!isEditing) {
    const hasValue = summary !== "Not Set" && (Boolean(summaryOverride) || toleranceHasAnyValue(tolerance) || Boolean(tolerance.tmdeUncertaintyDefinition));
    const openEditor = (e) => {
      e.stopPropagation();
      setSelectedSourceId(null);
      setIsEditing(true);
    };
    return (
      <span className="inline-tolerance-readview">
        <button
          type="button"
          className={`inline-tolerance-summary${hasValue ? "" : " is-empty"}${tolerance.whicheverIsGreater ? " is-alternative" : ""}`}
          title={readOnly ? "Inspect tolerance" : hasValue ? (tolerance.whicheverIsGreater ? summary : "Edit tolerance") : "Set tolerance"}
          aria-label={hasValue ? undefined : readOnly ? "Inspect tolerance" : "Set tolerance"}
          onMouseDown={(event) => {
            event.stopPropagation();
            if (event.button !== 0) return;
            event.preventDefault();
            onOpenRequest?.();
            openEditor(event);
          }}
          onClick={openEditor}
        >
          <span className="inline-tolerance-spec-summary"><StackedToleranceSummary text={hasValue ? summary : "Not Set"} /></span>
          {biasRole && tolerance.bias?.value != null && tolerance.bias.value !== "" && <span className="instrument-bias-summary">
            {Number(tolerance.bias.value) >= 0 ? "+" : "−"}{groupDigits(Math.abs(Number(tolerance.bias.value)))}{tolerance.bias.kind === "percent" ? "%" : ` ${getUnitDisplayLabel(tolerance.bias.unit || activeRange.unit || referencePoint?.unit || "")}`} bias{tolerance.bias.corrected ? " (corrected)" : ""}
          </span>}
        </button>
        {secondarySources.length > 0 && <span className="instrument-secondary-pills">
          {secondarySources.map(source => <button type="button" key={source.id}
            className="instrument-secondary-pill" title={`${readOnly ? "Inspect" : "Edit"} ${source.name}`}
            onClick={event => { event.stopPropagation(); setSelectedSourceId(source.id); setIsEditing(true); }}>
            + {source.name}
          </button>)}
        </span>}
      </span>
    );
  }

  const commitEditorMode = (nextShape, nextSidedness) => {
    if (readOnly) return;
    const normalizedSidedness =
      nextShape === "asymmetric" && nextSidedness === "single"
        ? "single"
        : "double";
    setShapeMode(nextShape);
    setSidedness(normalizedSidedness);
    commitSelectedTolerance(
      "__replace__",
      applyToleranceEditorMode(selectedTolerance, {
        shape: nextShape,
        sidedness: normalizedSidedness,
      }),
    );
  };

  // A disabled fieldset preserves the existing specification layout and
  // native controls while keeping source navigation outside it interactive.
  const ManualControls = readOnly ? "fieldset" : React.Fragment;
  const manualControlProps = readOnly ? { disabled: true, style: { display: "contents" } } : {};
  return (
    <div
      ref={containerRef}
      className="inline-tolerance-editor inline-tolerance-editor--all"
      title=""
      onKeyDownCapture={(event) => {
        if (event.target.closest(".inline-unit-menu, .custom-unit-dialog")) return;
        if (event.key === "Enter" && event.defaultPrevented) {
          // A parent already handled this key; do not let a field-level Enter
          // handler commit it again after this capture handler yields.
          event.stopPropagation();
          return;
        }
        // Budget rows retain their commit-and-close Enter behavior. Instrument
        // fields finish locally while their expanded specification stays open.
        const finishBudgetField = !biasRole && event.key === "Enter" && !event.shiftKey && !event.ctrlKey && !event.metaKey && !event.altKey &&
          !event.nativeEvent?.isComposing && event.keyCode !== 229 && event.target.matches("input, textarea");
        if (event.key === "Escape" || finishBudgetField) {
          event.preventDefault();
          event.stopPropagation();
          event.target.blur?.();
          dismissToleranceEditor();
          return;
        }
        if (readOnly || event.key !== "Tab" || event.shiftKey) return;
        const controls = Array.from(
          containerRef.current?.querySelectorAll(
            "input:not([disabled]), select:not([disabled]), button:not([disabled])",
          ) || [],
        ).filter((control) => control.tabIndex !== -1);
        if (controls.length > 0 && event.target === controls[controls.length - 1]) {
          moveToNextInlineTableColumn(event);
        }
      }}
      onKeyDown={event => {
        if (event.target.closest(".inline-unit-menu, .custom-unit-dialog") || !event.target.matches("input, textarea")) return;
        // Field-specific handlers (including the equation's KaTeX transition)
        // run first. Enter commits just this field, keeping its editor open.
        finishInstrumentFieldOnEnter(event);
      }}
      onMouseDown={(event) => {
        event.stopPropagation();
        if (!event.target.closest?.("input, button, select, label")) {
          event.preventDefault();
        }
      }}
    >
      <div className="instrument-tolerance-toolbar">
      {selectedType !== "parametric" && <><span className="dynamic-symmetry-slot" ref={setDynamicModebarTarget} /></>}
      {selectedType === "parametric" && <>
      <div className="inline-tolerance-modebar" aria-label="Tolerance mode">
        <div className="inline-tolerance-mini-toggle" role="group" aria-label="Tolerance symmetry">
          <button
            type="button"
            className={shapeMode === "symmetric" ? "is-active" : ""}
            disabled={readOnly}
            aria-pressed={shapeMode === "symmetric"}
            title="Symmetric tolerance"
            onClick={() => commitEditorMode("symmetric", "double")}
          >
            ±
          </button>
          <button
            type="button"
            className={shapeMode === "asymmetric" ? "is-active" : ""}
            disabled={readOnly}
            aria-pressed={shapeMode === "asymmetric"}
            title="Asymmetric tolerance"
            onClick={() => commitEditorMode("asymmetric", sidedness)}
          >
            +/−
          </button>
        </div>
        <div className="inline-tolerance-mini-toggle" role="group" aria-label="Tolerance sidedness">
          <button
            type="button"
            className={sidedness === "double" ? "is-active" : ""}
            disabled={readOnly}
            aria-pressed={sidedness === "double"}
            title="Double-sided tolerance"
            onClick={() => commitEditorMode(shapeMode, "double")}
          >
            DS
          </button>
          <button
            type="button"
            className={sidedness === "single" ? "is-active" : ""}
            aria-pressed={sidedness === "single"}
            title={
              shapeMode === "asymmetric"
                ? "Single-sided tolerance"
                : "Single-sided tolerances are asymmetric"
            }
            disabled={readOnly || shapeMode !== "asymmetric"}
            onClick={() => commitEditorMode("asymmetric", "single")}
          >
            SS
          </button>
        </div>
        {activeBiasRole && <div className="inline-tolerance-mini-toggle" role="group" aria-label="Bias controls">
          <button type="button" className={showBias ? "is-active" : ""}
            aria-pressed={showBias} aria-expanded={showBias}
            title={readOnly ? "Inspect bias" : "Edit bias"} disabled={readOnly && selectedTolerance.bias?.value == null} onClick={() => {
              // Turning Bias off removes the offset, rather than merely hiding it.
              if (showBias && !readOnly) {
                const { bias: removedBias, ...withoutBias } = selectedTolerance;
                commitSelectedTolerance("__replace__", withoutBias);
              }
              setShowBias(value => !value);
            }}>Bias</button>
        </div>}
      </div>
      </>}
      {!readOnly && (biasRole === "tmde" || biasRole === "source" || onAddSecondary || onUncertaintyKindChange) && <div className="instrument-source-toolbar">
        <div className="instrument-source-actions">
          {/* A UUT's own tolerance sets its acceptance limits, so it stays a
              manual specification; only its additional uncertainties switch type. */}
          {biasRole !== "uut" && <UncertaintyTypeMenu value={selectedType} onChange={kind => {
            if (onUncertaintyKindChange) return onUncertaintyKindChange(kind);
            const definitions = { ...((selectedSecondary || tolerance).uncertaintyTypeDrafts || {}),
              ...(selectedDefinition ? { [selectedType]: selectedDefinition } : {}) };
            // Read the active type's distribution, not the inactive manual
            // snapshot or the destination type's cached distribution.
            const distribution = selectedDefinition
              ? selectedDefinition.mode === "standard" ? "1" : selectedDefinition.distribution
              : getBandDistDivisor(selectedTolerance);
            const cached = definitions[kind] || (kind !== "parametric"
              ? createDynamicDefinition(kind, referencePoint || activeRange) : null);
            const definition = cached && { ...cached, distribution: distribution || "",
              mode: selectedDefinition?.mode === "standard" ? "standard"
                : cached.mode === "standard" ? "tolerance" : cached.mode };
            const { tmdeUncertaintyDefinition: previousDefinition, ...manual } = selectedTolerance;
            const syncedManual = { ...applyBandDistribution(manual, distribution), bandDistribution: distribution,
              ...(manual.db ? { db: { ...manual.db, distribution } } : {}) };
            updateSelectedSource(selectedSecondary
              ? { kind, tolerance: syncedManual, uncertaintyTypeDrafts: definitions, dynamicDefinition: definition }
              : { ...syncedManual, uncertaintyTypeDrafts: definitions, tmdeUncertaintyDefinition: definition });
          }} />}
          {onAddSecondary && <SymbolButton add type="button" aria-label="Add a secondary uncertainty" title="Add a secondary uncertainty"
            onClick={() => { onAddSecondary("parametric"); setIsEditing(false); }} />}
        </div>
      </div>}
      </div>
      {selectedType === "parametric" ? <ManualControls {...manualControlProps}>
      {(sidedness === "single"
        ? TOLERANCE_TYPE_OPTIONS.filter((opt) => opt.key === "singleSided")
        : TOLERANCE_TYPE_OPTIONS.filter((opt) => opt.key !== "singleSided")
      ).map((opt) => (
        <span
          key={`${selectedSourceId || "primary"}:${opt.key}`}
          className="inline-tolerance-term-group"
        >
          {opt.key === "singleSided" ? (
            <SingleSidedToleranceEditor
              tolerance={selectedTolerance}
              activeRange={activeRange}
              onCommit={commitSelectedTolerance}
            />
          ) : (
            <ToleranceTermEditor
              tolerance={selectedTolerance}
              activeRange={activeRange}
              typeKey={opt.key}
              useRangeFullScale={useRangeFullScale}
              showHighSign={true}
              forcedMode={shapeMode}
              showShapeControl={false}
              onCommit={commitSelectedTolerance}
            />
          )}
        </span>
      ))}
      {/* Range-owned bias is stored beside, not inside, uncertainty terms. Only
          instrument editors supply biasRole; editing a budget error limit must
          not accidentally author a new shared instrument default. __replace__
          retains every tolerance field while atomically updating its bias. */}
      {selectedSecondary && <label className="instrument-secondary-distribution">Distribution
        <InlineMenuSelect value={selectedTolerance.bandDistribution || ["reading", "range", "floor", "db"].map(key => selectedTolerance[key]?.distribution).find(Boolean) || ""}
          ariaLabel="Secondary uncertainty distribution" width="170px" options={oldErrorDistributions} showOptionMeta={false}
          onChange={distribution => commitSelectedTolerance("__replace__", { ...applyBandDistribution(selectedTolerance, distribution),
            bandDistribution: distribution, ...(selectedTolerance.db ? { db: { ...selectedTolerance.db, distribution } } : {}),
          })} />
      </label>}
      {(sidedness !== "single" || (activeBiasRole && showBias)) && <div className="inline-tolerance-footer">
        {sidedness !== "single" && <label className="inline-tolerance-greater-toggle">
          <input type="checkbox" checked={Boolean(selectedTolerance.whicheverIsGreater)}
            onChange={event => commitSelectedTolerance("__replace__", { ...selectedTolerance, whicheverIsGreater: event.target.checked })} />
          <span>Whichever is greater</span>
        </label>}
      {activeBiasRole && showBias && <div className="instrument-bias-editor">
        <span className="instrument-bias-label">Bias:</span>
        <BiasValueEditor label={activeBiasRole === "uut" ? "Range UUT bias" : "Range source bias"}
          value={selectedTolerance.bias} unit={activeRange.unit || referencePoint?.unit}
          onChange={bias => commitSelectedTolerance("__replace__", { ...selectedTolerance, bias: { ...bias, corrected: false } })} />
        {selectedTolerance.bias?.corrected && <span className="instrument-bias-legacy-correction">{readOnly ? "Saved as corrected" : "Saved as corrected; editing the bias makes it active."}</span>}
      </div>}
      </div>}
      </ManualControls> : <>
        <DynamicUncertaintyFields definition={selectedDefinition || createDynamicDefinition(selectedType, referencePoint || activeRange)}
          readOnly={readOnly}
          component={dynamicComponent} measurementPoint={measurementPoint || referencePoint || activeRange}
          referencePoint={referencePoint || activeRange} UnitSelectComponent={UnitSelect} showPreview={false} modebarTarget={dynamicModebarTarget}
          onChange={patch => updateSelectedSource(selectedSecondary ? { dynamicDefinition: { ...selectedDefinition, ...patch } } : { tmdeUncertaintyDefinition: { ...selectedDefinition, ...patch } })} />
      </>}
      {secondarySources.length > 0 && <div className="instrument-secondary-pills">
        <button type="button" className={!selectedSecondary ? "instrument-secondary-pill is-active" : "instrument-secondary-pill"}
          onClick={() => { setSelectedSourceId(null); }}>TMDE uncertainty</button>
        {secondarySources.map(source => <button type="button" key={source.id}
          className={source.id === selectedSourceId ? "instrument-secondary-pill is-active" : "instrument-secondary-pill"}
          onClick={() => { setSelectedSourceId(source.id); }}>+ {source.name}</button>)}
      </div>}
    </div>
  );
};

// Clean read-view label for a range: "−100 to 100 V", "30 kg" (single value),
// or an empty result when the tolerance intentionally applies to all values.
const formatRangeSummary = (range = {}) => {
  if (range.isSingleValue) {
    const v = range.value ?? range.max ?? range.min ?? "";
    if (v === "") return "";
    const unitLabel = getUnitDisplayLabel(range.unit || "");
    return unitLabel ? `${groupDigits(v)} ${unitLabel}` : groupDigits(v);
  }
  const hasBounds =
    range.min !== undefined &&
    range.min !== null &&
    range.min !== "" &&
    range.max !== undefined &&
    range.max !== null &&
    range.max !== "";
  if (!hasBounds && !(typeof range.range === "string" && range.range.trim())) {
    return "";
  }
  return formatRangeLabel(range, { preferBounds: true });
};

// Two-view range cell, mirroring InlineToleranceCell:
//   • Read view (default): the clean formatted range string (plus the range
//     switcher when the instrument has several ranges) — no input boxes.
//   • Edit view (on click): the min/max/unit editor.
// Closing is focus-driven (focusout), with one extra wrinkle: UnitSelect's
// dropdown is PORTALED to document.body, so focus moving into it looks like
// focus leaving the cell. Both the focusout handler and a document-click
// fallback therefore treat .inline-unit-menu as "still inside the editor".
// The click fallback also covers the portal case where focus never returns to
// the cell (picking a unit unmounts the focused search box), which would
// otherwise leave the editor open with no focusout to close it.
export const normalizeRangeBounds = (min, max) => {
  const low = String(min ?? "").trim();
  const high = String(max ?? "").trim();
  const single = Boolean(low || high) && (!low || !high || (Number.isFinite(Number(low)) && Number(low) === Number(high)));
  const value = low || high;
  return { min: single ? value : low, max: single ? value : high, isSingleValue: single, value: single ? value : "" };
};

function RangeRowControls({ onQualify, onAdd, onRemove, canRemove }) {
  return <span className="range-row-controls" onMouseDown={event => event.stopPropagation()} onClick={event => event.stopPropagation()}>
    {onQualify && <button type="button" className="range-qualifier-add" aria-label="Add qualifier" title="Add qualifier range" onClick={onQualify}>+ Qual</button>}
    <SymbolButton add type="button" className="range-row-add" aria-label="Add range" title="Add range" onClick={onAdd} />
    <SymbolButton type="button" className="range-row-delete" aria-label="Delete range" title="Delete range" disabled={!canRemove} onClick={onRemove} />
  </span>;
}

export const RangeCell = ({
  ranges = [],
  activeIndex,
  activeRange = {},
  editable,
  readOnly = false,
  onSelect,
  onEditBound,
  onEditUnit,
  onPatchRange,
  onClearRange,
  onExpandAll,
  onEnsureInitialRange,
  onOpenTolerance,
  onAdvanceRange,
  openRequested = false,
  onOpenRequestHandled,
  onRequestEditAfterExpand,
  onEditingChange,
  actionsVisible = false,
  children,
  onAddRange,
  textMode = false,
  closeKey,
}) => {
  const [isEditing, setIsEditing] = useState(false);
  const containerRef = useRef(null);
  const onEditingChangeRef = useRef(onEditingChange);
  const openAfterInitialRangeRef = useRef(false);
  const showEditor = isEditing;
  useEffect(() => { setIsEditing(false); }, [closeKey]);

  useEffect(() => {
    onEditingChangeRef.current = onEditingChange;
  }, [onEditingChange]);

  useEffect(() => {
    onEditingChangeRef.current?.(showEditor);
  }, [showEditor]);

  // Creating the first real range updates the parent row. Wait for that stable
  // id before mounting the inputs; otherwise React replaces the min/max inputs
  // during the first Tab and the browser falls back to the min field.
  useEffect(() => {
    if (!openAfterInitialRangeRef.current || !rangeIdOf(activeRange)) return;
    openAfterInitialRangeRef.current = false;
    setIsEditing(true);
  }, [rangeIdOf(activeRange)]);

  useEffect(() => {
    if (!openRequested) return;
    setIsEditing(true);
    onOpenRequestHandled?.();
  }, [openRequested, onOpenRequestHandled]);

  // Focus the first field on open so a click-away always produces a focusout
  // (which commits the in-progress value before the editor closes).
  useEffect(() => {
    if (!isEditing || !containerRef.current) return;
    const firstInput = containerRef.current.querySelector("input, textarea");
    firstInput?.focus();
  }, [isEditing]);

  const dismissRangeEditor = useCallback(() => {
    setIsEditing(false);
  }, []);
  useInlineColumnDismiss({
    expanded: isEditing,
    rootRef: containerRef,
    onDismiss: dismissRangeEditor,
    isRelatedTarget: isRelatedRangeAction,
  });

  // The in-cell range-selector dropdown was removed: when an instrument has
  // several ranges the "edit / add" expander already lists them all (and lets
  // the user pick the active one), so a second switcher here was redundant. The
  // editable read/edit views now snap to the clean active-range string only.
  if (!editable) {
    return (
      <select
        className="session-selector"
        value={activeIndex}
        onChange={(e) => onSelect(parseInt(e.target.value, 10))}
      >
        {ranges.map((range, idx) => (
          <option key={idx} value={idx}>
            {formatRangeLabel(range, { preferBounds: true })}
          </option>
        ))}
      </select>
    );
  }

  // Keep read/edit DOM separate: a summary press can open the editor before
  // mouseup, and must never turn into a click on a newly mounted input.
  if (!showEditor || readOnly) {
    const rangeSummary = textMode ? groupDigits(formatQualifierValue(activeRange)) : formatRangeSummary(activeRange);
    // Use the same blank-cell affordance as an unentered range in the expanded
    // editor. `rangeSummary` remains the source of truth for expand-vs-edit.
    // An empty range is a valid all-values specification, not required data
    // that the user has omitted. Match the other unset instrument fields.
    const summary = rangeSummary || "Not Set";
    if (readOnly) return <div className="inline-range-editor"><div className="inline-range-main">
      <span className={`inline-tolerance-summary${rangeSummary ? "" : " is-empty"}`}>{summary}</span>
    </div></div>;
    const openEditor = (e) => {
      e.stopPropagation();
      // A blank initial range should open its own inputs immediately. Only an
      // established range opens the complete range list.
      if (onExpandAll && rangeSummary) {
        onRequestEditAfterExpand?.();
        onExpandAll();
        return;
      }
      // The initial blank row is synthetic: saving its first bound used to
      // replace it mid-Tab with a real row, which reset focus and made the next
      // tolerance click look like a click-away. Materialize one stable, real
      // range before editing so the first range follows the same path as every
      // later range.
      if (!rangeSummary && !rangeIdOf(activeRange)) {
        openAfterInitialRangeRef.current = true;
        onEnsureInitialRange?.();
        return;
      }
      setIsEditing(true);
    };
    return (
      <><div key="summary" className="inline-range-editor" onMouseDown={(e) => e.stopPropagation()}
        onKeyDownCapture={event => {
          if (event.key !== "Enter" || !(event.ctrlKey || event.metaKey) || !onAdvanceRange || event.nativeEvent.isComposing) return;
          event.preventDefault(); event.stopPropagation();
          if (!event.repeat) onAdvanceRange();
        }}>
        <div className="inline-range-main">
          <button
            type="button"
            className={`inline-tolerance-summary${rangeSummary ? "" : " is-empty"}`}
            title={rangeSummary ? (onExpandAll ? "Edit ranges" : "Edit range") : "Set range"}
            aria-label={onExpandAll && rangeSummary ? "Edit ranges" : undefined}
            onMouseDown={(event) => {
              event.stopPropagation();
              if (event.button !== 0) return;
              event.preventDefault();
              // A wrapped qualifier changes height when its input mounts.
              // Keep its pointer target stable through release before opening.
              if (!textMode) openEditor(event);
            }}
            onClick={openEditor}
          >
            {summary}
          </button>
          {actionsVisible && onAddRange && <SymbolButton add type="button" className="range-row-add" aria-label="Add range" title="Add range" onClick={event => { event.stopPropagation(); onAddRange(); }} />}
          {!children && actionsVisible && onClearRange && <SymbolButton type="button" className="range-row-delete" aria-label="Delete range" title="Delete range" onClick={event => { event.stopPropagation(); onClearRange(); }} />}
        </div>
      </div>{actionsVisible && children}</>
    );
  }

  // Close only when focus moves OUTSIDE the cell (and outside the portaled
  // unit menu). The blurred input's own onBlur commit fires first as part of
  // the same focus change, so the value is saved before the inputs unmount.
  const handleBlur = (event) => {
    const next = event.relatedTarget;
    if (isInstrumentScrollTarget(next)) return;
    if (next instanceof Element) {
      if (containerRef.current?.contains(next)) return;
      if (isRelatedRangeAction(next, containerRef.current)) return;
      if (next.closest(".inline-unit-menu, .custom-unit-dialog")) return;
    }
    dismissRangeEditor();
  };

  const unit = activeRange.unit || "";
  const commitBounds = (field, raw) => {
    const minimum = containerRef.current?.querySelector('[placeholder="min"]')?.value ?? activeRange.min ?? "";
    const maximum = containerRef.current?.querySelector('[placeholder="max"]')?.value ?? activeRange.max ?? "";
    if (minimum === "" && maximum === "" && rangeIsBlank(activeRange)) return;
    const patch = normalizeRangeBounds(minimum, maximum);
    if (["min", "max", "value", "isSingleValue"].every(key => String(patch[key] ?? "") === String(activeRange[key] ?? ""))) return;
    if (onPatchRange) onPatchRange(patch);
    else if (raw !== String(toPlainNumber(activeRange[field]))) onEditBound?.(field, raw);
  };
  const openToleranceFromUnit = (event) => {
    if (moveToNextInlineTableColumn(event)) {
      dismissRangeEditor();
      return;
    }
    if (!onOpenTolerance) return;
    dismissRangeEditor();
    onOpenTolerance();
  };
  return (
    <><div
      key="editor"
      ref={containerRef}
      className="inline-range-editor is-editing"
      onMouseDown={(e) => e.stopPropagation()}
      onBlur={handleBlur}
      onKeyDownCapture={(event) => {
        if (event.key === "Enter" && (event.ctrlKey || event.metaKey) && onAdvanceRange) {
          if (event.nativeEvent.isComposing) return;
          event.preventDefault();
          event.stopPropagation();
          if (event.repeat) return;
          event.target.blur?.();
          onAdvanceRange();
          return;
        }
        if (event.key !== "Escape") return;
        event.preventDefault();
        event.stopPropagation();
        dismissRangeEditor();
      }}
    >
      <div className="inline-range-main">
        {textMode ? <textarea key={`qualifier-${rangeIdOf(activeRange)}`} rows={1} aria-label="Qualifier value" placeholder="Qualifier" defaultValue={formatQualifierValue(activeRange)} className="inline-tolerance-input inline-qualifier-input"
          style={{ width: `${Math.max(8, ...formatQualifierValue(activeRange).split("\n").map(line => line.length + 2))}ch` }}
          onInput={event => { event.currentTarget.style.width = `${Math.max(8, ...event.currentTarget.value.split("\n").map(line => line.length + 2))}ch`; }}
          onBlur={event => {
            const text = event.target.value;
            if (text !== formatQualifierValue(activeRange)) onPatchRange?.({ text, min: "", max: "", value: "", unit: "", isSingleValue: false });
          }}
          onKeyDown={finishInstrumentFieldOnEnter} /> : <>

            <GrowingNumericInput
              key={`min-${rangeIdOf(activeRange) || "new"}`}
              type="text"
              inputMode="decimal"
              defaultValue={toPlainNumber(activeRange.min ?? (activeRange.isSingleValue ? activeRange.value : ""))}
              placeholder="min"
              onBlur={(e) => commitBounds("min", e.target.value)}
              onKeyDown={finishInstrumentFieldOnEnter}
              className="inline-tolerance-input inline-range-bound-input"
            />
            <span style={{ color: "var(--text-color-muted)" }}>–</span>
            <GrowingNumericInput
              key={`max-${rangeIdOf(activeRange) || "new"}`}
              type="text"
              inputMode="decimal"
              defaultValue={activeRange.isSingleValue || (activeRange.min !== "" && activeRange.min != null && activeRange.max !== "" && activeRange.max != null && Number(activeRange.min) === Number(activeRange.max)) ? "" : toPlainNumber(activeRange.max ?? "")}
              placeholder="max"
              onBlur={(e) => commitBounds("max", e.target.value)}
              onKeyDown={(e) => {
                finishInstrumentFieldOnEnter(e);
              }}
              className="inline-tolerance-input inline-range-bound-input"
            />
        <UnitSelect
          value={unit}
          ariaLabel="Range unit"
          onChange={(value) => onEditUnit(value)}
          onTab={openToleranceFromUnit}
          width="72px"
          compact
        />
        </>}
      </div>
    </div>{children}</>
  );
};

// The perpetual blank "add" row at the bottom of an expanded range list.
//
// It BUFFERS min/max/unit in local state (controlled inputs) and only creates a
// real range once — when focus leaves the row (blur to outside) or Enter is
// pressed. This is deliberate: an earlier version materialized on the first
// bound, which split the row you were typing in from the new (floated) range,
// duplicated the value, and broke Tab. Buffering keeps Tab flowing min→max in
// one stable row, creates exactly one range, and leaves the inputs clean for the
// next add. `onMaterialize({ min, max, unit })` does the actual insert.
export const GhostRangeRow = ({
  unit = "",
  includeDistribution = false,
  dataGroup,
  onMaterialize,
}) => {
  const [min, setMin] = useState("");
  const [max, setMax] = useState("");
  const [rangeUnit, setRangeUnit] = useState(unit);
  const rowRef = useRef(null);

  useEffect(() => {
    setRangeUnit(unit);
  }, [unit]);

  const commit = ({ openTolerance = false } = {}) => {
    if (min === "" && max === "") return; // nothing entered → stay a ghost
    const normalized = normalizeRangeBounds(min, max);
    const bounds = normalized.isSingleValue ? normalized : { min, max };
    // New ranges inherit the active range's unit by default, but the selector
    // is editable before materialization so another unit can be assigned
    // directly while the range is being created.
    if (openTolerance) {
      onMaterialize({ ...bounds, unit: rangeUnit }, { openTolerance: true });
    } else {
      onMaterialize({ ...bounds, unit: rangeUnit });
    }
    setMin("");
    setMax("");
  };
  const handleBlur = (event) => {
    // Only materialize when focus truly leaves the row (not on min→max tab, and
    // not when clicking the mode toggle inside the same row).
    const next = event.relatedTarget;
    if (next instanceof Element) {
      if (rowRef.current?.contains(next)) return;
      if (next.closest(".inline-unit-menu, .custom-unit-dialog")) return;
    }
    commit();
  };
  const openTolerance = (event) => {
    event.preventDefault();
    event.stopPropagation();
    commit({ openTolerance: true });
  };
  const advanceToNextRange = () => {
    const hasBufferedRange = min !== "" || max !== "";
    if (!hasBufferedRange) onMaterialize({ min: "", max: "", unit: rangeUnit });
    else commit();
    // The ghost row keeps a stable key while the materialized range is inserted
    // immediately above it. Return focus to its cleared inputs so several
    // ranges can be entered in one uninterrupted keyboard flow.
    window.setTimeout(() => {
      rowRef.current
        ?.querySelector(
          '[aria-label="New range minimum"], [aria-label="New single value"]',
        )
        ?.focus();
    }, 0);
  };

  return (
    <tr
      ref={rowRef}
      className="inline-range-row inline-range-row--ghost inline-range-row--last"
      data-range-group={dataGroup}
      onBlur={handleBlur}
      onKeyDownCapture={event => { if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) { event.preventDefault(); event.stopPropagation(); advanceToNextRange(); } }}
    >
      <td className="cell-value" data-range-cell="true">
        <div className="range-row-cell range-row-cell--ghost">
          <div className="inline-range-editor" onMouseDown={(e) => e.stopPropagation()}>
            <div className="inline-range-main">
                  <GrowingNumericInput
                    type="text"
                    inputMode="decimal"
                    value={min}
                    placeholder="+ min"
                    aria-label="New range minimum"
                    onChange={(e) => setMin(e.target.value)}
                    onKeyDown={finishInstrumentFieldOnEnter}
                    className="inline-tolerance-input inline-range-bound-input"
                  />
                  <span style={{ color: "var(--text-color-muted)" }}>–</span>
                  <GrowingNumericInput
                    type="text"
                    inputMode="decimal"
                    value={max}
                    placeholder="max"
                    aria-label="New range maximum"
                    onChange={(e) => setMax(e.target.value)}
                    onKeyDown={(e) => {
                      finishInstrumentFieldOnEnter(e);
                    }}
                    className="inline-tolerance-input inline-range-bound-input"
                  />
              <UnitSelect
                value={rangeUnit}
                ariaLabel="New range unit"
                onChange={setRangeUnit}
                onTab={() => commit({ openTolerance: true })}
                width="72px"
                compact
              />
            </div>
          </div>
        </div>
      </td>
      <td className="cell-tolerance">
        <button
          type="button"
          className="range-ghost-tolerance"
          aria-label="Set new range tolerance"
          title="Set tolerance"
          onMouseDown={openTolerance}
        >
        <span className="range-ghost-hint">Not Set</span>
        </button>
      </td>
      {includeDistribution && (
        <td className="cell-distribution">
          <span className="range-ghost-hint">Not Set</span>
        </td>
      )}
      <td className="cell-value">
        <span className="range-ghost-hint">Not Set</span>
      </td>
    </tr>
  );
};

export const getBudgetRangeChoices = (instrument) => {
  const ranges = getInstrumentRangeRows(instrument, {
    flattenTolerances: true,
  });
  return ranges.length > 0 ? ranges : [null];
};

// Incompatible units remain selectable. The budget resolver preserves these
// sources as pending rows with a unit warning instead of silently omitting them.
export const getUsableBudgetRangeChoices = (
  instrument,
  nominalPoint,
  { functionKey = null, requireFunctionMatch = false } = {},
) =>
  getBudgetRangeChoices(instrument).filter((range) => {
    if (!range) return false;
    if (requireFunctionMatch && functionKey) {
      const rangeFunctionName = range.functionName || "";
      const rangeFunctionUnit = range.functionUnit || range.unit || "";
      if (
        (rangeFunctionName || range.functionUnit) &&
        !functionPartsMatch(rangeFunctionName, rangeFunctionUnit, functionKey)
      ) {
        return false;
      }
    }
    // Incomplete ranges are selectable; the linked budget row explains what
    // must be supplied before a valid uncertainty/risk can be calculated.
    return true;
  });

export const getVisibleRangeRows = (ranges = [], activeIndex = 0, activeRange = {}, showAll = false) => {
  if (ranges.length > 0) {
    // Expanded "view all ranges" is an editing surface, so rows stay in STABLE
    // stored order — no sorting or floating. Reordering while the user edits (an
    // earlier version floated "incomplete" rows to the top) yanks the row out
    // from under them and remounts its uncontrolled inputs mid-edit. New ranges
    // are appended, so they naturally appear at the bottom next to the ghost row.
    return ranges.map((range, index) => ({
      range,
      index,
      key: range?.id || `${index}`,
    }));
  }
  return [
    {
      range: activeRange || ranges[activeIndex] || {},
      index: activeIndex || 0,
      key: activeRange?.id || `${activeIndex || 0}`,
    },
  ];
};

const EquationSymbolButton = ({ symbol, title, onSymbolClick }) => (
  <button
    type="button"
    className="add-point-symbol-button"
    title={title || `Insert ${symbol}`}
    onClick={() => onSymbolClick(symbol)}
  >
    {symbol.replace("()", "( )")}
  </button>
);

export const isEditingInstrumentText = target => Boolean(target?.closest?.('input, textarea, select, [contenteditable]:not([contenteditable="false"]), [role="textbox"]'));

const isInlineRowControlTarget = (target) =>
  target.closest(
    "input, select, textarea, button, .inline-desc-search, .react-select__control, .react-select__menu",
  );

const isModifiedInstrumentSelection = event =>
  (event.ctrlKey || event.metaKey || event.shiftKey) && event.target?.closest?.("td") && !isEditingInstrumentText(event.target);

const handleRowSelection = (
  e,
  id,
  setSelected,
  orderedIds = [],
  selectionAnchorRef = null,
  forceSelection = false,
) => {
  // Let inline editors handle their own clicks; only bare row areas toggle
  // selection (so the user can still select an instrument to copy/cut/delete).
  if (!forceSelection && isInlineRowControlTarget(e.target) && !isModifiedInstrumentSelection(e)) {
    return;
  }
  const anchorId = selectionAnchorRef?.current;
  const anchorIndex = orderedIds.findIndex((candidate) => sameId(candidate, anchorId));
  const targetIndex = orderedIds.findIndex((candidate) => sameId(candidate, id));
  if (e.shiftKey && anchorIndex >= 0 && targetIndex >= 0) {
    const range = orderedIds.slice(
      Math.min(anchorIndex, targetIndex),
      Math.max(anchorIndex, targetIndex) + 1,
    );
    setSelected((previous) =>
      e.ctrlKey || e.metaKey
        ? Array.from(new Set([...previous, ...range]))
        : range,
    );
    return;
  }
  setSelected((prev) =>
    getNextInstrumentSelection(prev, id, e.ctrlKey || e.metaKey),
  );
  if (selectionAnchorRef) selectionAnchorRef.current = id;
};

// --- HELPER: Decompose Tolerance into a compact single-line spec ---
// A multi-component spec is ONE ± uncertainty made of several terms, so it is
// rendered on a single line as e.g. "±(2% IV + 0.1% FS + 0.5 V)" rather than
// stacked rows (which waste vertical space and imply the terms are separate or
// apply to different ranges). "IV" = indicated value, "FS" = full scale; the
// absolute Floor term carries just its unit. EVERY present component is always
// shown — an asymmetric term keeps its own "+high/low" signs inline so it can
// share the one line instead of being split off (and dropped) into extra rows.
// Returns a single-element array of lines; callers render line [0]. (A spec that
// stores explicit sub-tolerances still expands to one line per sub-tolerance.)
export const getSpecRows = (tolerance, rangeUnit = tolerance?.unit || "") => {
  if (!tolerance) return ["-"];
  const definition = tolerance.tmdeUncertaintyDefinition || tolerance.tolerances?.tmdeUncertaintyDefinition || tolerance.tolerance?.tmdeUncertaintyDefinition;
  if (definition) return [`${definition.kind === "table" ? "Tabular" : "Algebraic"} TMDE uncertainty`];

  // Explicit sub-components (recursion): one combined line per sub-tolerance.
  if (Array.isArray(tolerance.tolerances) && tolerance.tolerances.length > 0) {
    const rows = [];
    tolerance.tolerances.forEach((t) => rows.push(...getSpecRows(t, t?.unit || rangeUnit)));
    return rows;
  }

  const singleSided = tolerance.singleSided;
  if (Number.isFinite(parseFloat(singleSided?.limit))) {
    const isLow = singleSided.direction === "low";
    const unit = getUnitDisplayLabel(physicalToleranceUnit(singleSided, rangeUnit));
    const measurement =
      singleSided.measurement === "unknown"
        ? "Unknown nominal"
        : "Known nominal";
    return [
      `${isLow ? "≥" : "≤"} ${groupDigits(singleSided.limit)}${unit ? ` ${unit}` : ""} (${measurement})`,
    ];
  }

  // Components in display order, each with its abbreviation tag. Floor carries
  // no tag (it's a bare absolute value); dB's unit is shown inline.
  // `readings_iv` is a legacy alias of `floor` (the same absolute Floor Value),
  // never authored separately by the UI. It's read as a fallback for `floor`
  // below — NOT listed as its own term — so a spec carrying both isn't shown (or
  // summed) as two floor values.
  const componentConfig = [
    { key: "reading", tag: "IV", defaultUnit: "%" },
    { key: "range", tag: "FS", defaultUnit: "%" },
    { key: "floor", tag: "" },
    { key: "offset", tag: "offset" },
    { key: "linearity", tag: "lin" },
    { key: "db", tag: "", unit: "dB" },
  ];

  const parseComp = (part, unitOverride, preserveNotation = false) => {
    if (!part) return null;
    const hasHL =
      !isNaN(parseFloat(part.high)) || !isNaN(parseFloat(part.low));
    const hasVal = !isNaN(parseFloat(part.value));
    if (!hasHL && !hasVal) return null;

    const unit = unitOverride || part.unit || "";
    // Legacy "± value" shape (no high/low).
    if (part.high === undefined && hasVal) {
      return { mag: preserveNotation ? floorMagnitudeText(part.value) : Math.abs(parseFloat(part.value)), symmetric: true, unit };
    }
    // Single-sided threshold: one bounded limit, the other side unbounded.
    // unbounded "low" => bounded above ("≤ +n"); "high" => bounded below ("≥ −n").
    if (toleranceTermMode(part, preserveNotation ? "floor" : "") === "single") {
      const openSide = thresholdUnbounded(part);
      const upper = openSide === "low";
      const bounded = upper ? part.high : part.low;
      const mag = Math.abs(parseFloat(bounded));
      if (Number.isFinite(mag)) {
        return { threshold: true, upper, mag: preserveNotation ? floorMagnitudeText(bounded) : mag, unit };
      }
    }
    const high = parseFloat(part.high || 0);
    const low = parseFloat(part.low != null && part.low !== "" ? part.low : -high);
    return {
      mag: preserveNotation ? floorMagnitudeText(part.high ?? part.value ?? high) : Math.abs(high),
      symmetric: preserveNotation ? floorBoundsAreSymmetric(high, low) : Math.abs(high + low) < 1e-9,
      high: preserveNotation ? floorBoundText(part.high ?? high, high < 0) : high,
      low: preserveNotation ? floorBoundText(part.low != null && part.low !== "" ? part.low : part.high ?? low, low < 0) : low,
      unit,
    };
  };

  // unit + tag suffix shared by every term (e.g. "% IV", " V", " dB").
  const tagSuffix = (comp, tag) => {
    const unitLabel = getUnitDisplayLabel(comp.unit || "");
    // No space before "%"; a space before any worded/physical unit.
    const join = unitLabel === "%" || unitLabel === "" ? "" : " ";
    const unitPart = `${join}${unitLabel}`;
    return tag ? `${unitPart} ${tag}` : unitPart;
  };
  // A single term's body. Symmetric terms drop the sign when the whole spec is
  // symmetric (a leading ± is added once); otherwise they show their own ±, and
  // asymmetric terms show "+high/low".
  const termText = (comp, tag, { withSign }) => {
    const suffix = tagSuffix(comp, tag);
    if (comp.threshold) {
      // "≤ +n" (upper limit, open below) or "≥ −n" (lower limit, open above).
      const body = comp.upper ? `≤ +${groupDigits(comp.mag)}` : `≥ −${groupDigits(comp.mag)}`;
      return `${body}${suffix}`.trim();
    }
    if (comp.symmetric) {
      const sign = withSign ? "±" : "";
      return `${sign}${groupDigits(comp.mag)}${suffix}`.trim();
    }
    // Asymmetric term: keep both signs. Parenthesize when sharing a line with
    // other signed terms so the "+high/low" reads cleanly (no stray "+ +").
    const highText = Number(comp.high) < 0 ? String(comp.high) : `+${comp.high}`;
    const lowText = Number(comp.low) > 0 ? `+${comp.low}` : String(comp.low);
    const body = groupDigits(`${highText}/${lowText}`);
    return `${withSign ? `(${body})` : body}${suffix}`.trim();
  };

  const present = [];
  let anyAsymmetric = false;
  for (const cfg of componentConfig) {
    // Floor folds in its legacy readings_iv alias (value-aware, so a blank floor
    // doesn't hide a real readings_iv).
    const source =
      cfg.key === "floor" ? effectiveFloorTerm(tolerance) : tolerance[cfg.key];
    if (cfg.key === "range" && !toleranceComponentHasNumericEntry("range", source)) continue;
    const unit = cfg.key === "floor" ? physicalToleranceUnit(source, rangeUnit) : cfg.unit || source?.unit || cfg.defaultUnit;
    const comp = parseComp(source, unit, cfg.key === "floor");
    if (!comp) continue;
    present.push({ comp, cfg });
    if (!comp.symmetric) anyAsymmetric = true;
  }

  if (present.length === 0) return [getToleranceSummary(tolerance)];

  if (tolerance.whicheverIsGreater) return [present.map(p => termText(p.comp, p.cfg.tag, { withSign: true })).join(", or ") + ", whichever is greater"];

  // All symmetric: factor the ± out front — "± 2% IV" or "±(2% IV + 1% FS)".
  if (!anyAsymmetric) {
    if (present.length === 1) {
      return [`±${termText(present[0].comp, present[0].cfg.tag, { withSign: false })}`];
    }
    const inner = present
      .map((p) => termText(p.comp, p.cfg.tag, { withSign: false }))
      .join(" + ");
    return [`±(${inner})`];
  }

  // Mixed/asymmetric: every term already carries its own operator. Separating
  // signed terms with whitespace avoids invalid-looking combinations such as
  // "+ ±5 °F" while retaining every authored component on one line.
  const inner = present
    .map((p) => termText(p.comp, p.cfg.tag, { withSign: true }))
    .join(" ");
  return [inner];
};

// Known/unknown is meaningful display context only for the explicit
// single-sided workbook cases. getSpecRows already appends that state to those
// rows, so ordinary symmetric/asymmetric UUT tolerances stay compact.
export const getUutSpecRows = getSpecRows;

export const getCollapsedSpecRows = (tolerance = {}, referencePoint, range = tolerance) => {
  // Describe the authored specification. Selecting the largest term belongs
  // to the point calculation, never to the instrument's read-view summary.
  const spec = { ...tolerance, ...(tolerance.tolerance || tolerance.tolerances || {}) };
  const definition = spec.tmdeUncertaintyDefinition;
  if (definition && referencePoint?.value !== "" && referencePoint?.value != null) {
    const resolution = matchingResolution(range, definition.outputUnit || referencePoint.unit);
    const formatValue = value => {
      const number = Number(value);
      if (resolution > 0) {
        const formatted = formatPointLimit(number, resolution);
        if (number === 0 || /[1-9]/.test(formatted)) return formatted;
      }
      return groupDigits(Number(number.toPrecision(4)));
    };
    const resolved = resolveDynamicComponent({ dynamicOutputId: definition.columns?.[0]?.id }, definition, referencePoint, referencePoint, formatValue);
    if (resolved.dynamicSummary) return [`${resolved.dynamicSummary} (${definition.kind === "table" ? "Table" : "Eq."})`];
    return [definition.kind === "table" && /^No table entry/.test(resolved.pendingReason || "") ? "Tabular – No matching points" : "Not Set"];
  }
  return getSpecRows(spec, range?.unit || spec.unit || "");
};

const formatResolutionLabel = (range = {}) => {
  const resolution = range?.resolution ?? range?.measuringResolution;
  if (resolution === undefined || resolution === null || resolution === "") {
    return "Not Set";
  }

  const unit =
    range?.resolutionUnit || range?.measuringResolutionUnit || range?.unit || "";
  const unitLabel = getUnitDisplayLabel(unit);
  return `${groupDigits(toPlainNumber(resolution))}${unitLabel ? ` ${unitLabel}` : ""}`;
};

// The measuring-resolution detail for a point's UUT tolerance, used to offer
// "UUT Resolution" in the budget add menu (the resolution is included in the
// budget by adding it there, not via a per-spec checkbox). Mirrors how
// getUutResolutionComponent reads the resolution value/unit. Returns null when
// the UUT has no usable resolution.
const getPointResolutionDetail = (uutTolerance = {}) => {
  let tol = uutTolerance;
  if (Array.isArray(tol)) tol = tol[0];
  if (!tol || typeof tol !== "object") return null;
  const nested =
    tol.tolerances && typeof tol.tolerances === "object" ? tol.tolerances : {};
  const resVal = parseFloat(
    tol.measuringResolution ?? tol.resolution ?? nested.measuringResolution,
  );
  if (!Number.isFinite(resVal) || resVal <= 0) return null;
  const unit =
    tol.measuringResolutionUnit ||
    tol.resolutionUnit ||
    nested.measuringResolutionUnit ||
    tol.unit ||
    "";
  const included = !!(
    tol.includeResolutionInBudget ?? nested.includeResolutionInBudget
  );
  return { value: resVal, unit, included };
};

const enableResolutionBudgetSource = (source) => {
  const enableOne = (value) => ({
    ...value,
    includeResolutionInBudget: true,
    ...(value?.tolerances && typeof value.tolerances === "object"
      ? {
          tolerances: {
            ...value.tolerances,
            includeResolutionInBudget: true,
          },
        }
      : {}),
  });
  return Array.isArray(source)
    ? source.map((value, index) => (index === 0 ? enableOne(value) : value))
    : enableOne(source || {});
};

// The measuring-resolution detail for a TMDE INSTANCE on a point, so its
// resolution can be offered in the budget add menu the same way the UUT's is.
// A TMDE instance carries its range specs at the top level plus a `.tolerance`
// snapshot (see handleAssignTmdeToInput), so read both. Returns null when the
// TMDE has no usable resolution. `included` reflects whether it has already been
// opted into this point's budget.
const getTmdeResolutionDetail = (tmde = {}) => {
  if (!tmde || typeof tmde !== "object") return null;
  const nested =
    tmde.tolerance && typeof tmde.tolerance === "object" ? tmde.tolerance : tmde.tolerances || {};
  const resVal = [tmde.measuringResolution, tmde.resolution, nested.measuringResolution, nested.resolution]
    .map(value => parseFloat(value)).find(value => Number.isFinite(value) && value > 0);
  if (!Number.isFinite(resVal) || resVal <= 0) return null;
  const unit =
    tmde.measuringResolutionUnit ||
    tmde.resolutionUnit ||
    nested.measuringResolutionUnit ||
    nested.resolutionUnit ||
    tmde.unit ||
    nested.unit ||
    "";
  const included = !!(
    tmde.includeResolutionInBudget ?? nested.includeResolutionInBudget
  );
  return { value: resVal, unit, included };
};

// Offer every compatible resolution range, including ranges without accuracy terms.
export const getBudgetTmdeResolutionOptions = (tmdes, nominal) => (tmdes || []).flatMap(tmde => {
  const ranges = getInstrumentRangeRows(tmde);
  return (ranges.length ? ranges : [tmde]).flatMap((resolutionSource, index) => {
    const detail = getTmdeResolutionDetail(resolutionSource);
    if (!detail) return [];
    if (nominal?.unit) {
      // Bounds belong to the instrument range, not the resolution's display
      // prefix: a 0–10 m range with 1 mm resolution still covers a 5 m point.
      const resolutionQuantity = unitSystem.getQuantity(detail.unit);
      const pointQuantity = unitSystem.getQuantity(nominal.unit);
      if (!resolutionQuantity || resolutionQuantity !== pointQuantity) return [];
      if (!assessRangeCompatibility({ ...resolutionSource, unit: resolutionSource.unit || detail.unit }, nominal, "TMDE resolution").compatible) return [];
    }
    return [{ tmde, resolutionSource, ...detail, rangeKey: `${resolutionSource.functionId || ""}:${resolutionSource.rangeId || resolutionSource.id || index}` }];
  });
});

// --- SHARED HELPER: Resolve UUT Range ---
export const resolveUutRangeHelper = (
  uut,
  activeRangeIndices,
  savedTolerance,
  uutNominal,
  functionKey = null,
) => {
  // 1. Normalize Ranges
  let allRanges = getInstrumentRangeRows(uut, { flattenTolerances: true }).map(
    (r, i) => ({ ...r, _index: r._index ?? i }),
  );

  // Scope a multi-function instrument to the current subsection. A destination
  // function created by drag-and-drop may intentionally have no specifications;
  // in that case an empty result is authoritative and must not fall back to a
  // different function's ranges/tolerances.
  if (functionKey) {
    const declaredFunctions = instrumentFunctions(uut);
    const selectedFunction = declaredFunctions.find(
      (fn) => makeFunctionKey(fn.key || fn.name) === makeFunctionKey(functionKey),
    );
    const scoped = allRanges.filter(
      (r) => functionPartsMatch(r.functionName, r.functionUnit || r.unit, functionKey),
    );
    if (scoped.length > 0) {
      allRanges = scoped;
    } else if (selectedFunction && declaredFunctions.length > 1) {
      // Legacy single-function instance ranges can be unlabelled, so retain
      // the old fallback for a single declared function. Once the instrument
      // is explicitly multi-function, leaking another function's rows is less
      // safe than showing the intended blank specification.
      allRanges = [];
    }
  }

  // 2. Determine Active Index in the complete range list.
  let activeIndex = -1;

  // Priority A: Manual Selection (UI State)
  if (activeRangeIndices && activeRangeIndices[uut.id] !== undefined) {
    const uiIndex = activeRangeIndices[uut.id];
    if (allRanges[uiIndex]) {
      activeIndex = uiIndex;
    }
  }

  // Priority B: Saved Tolerance (Robust Match)
  if (activeIndex === -1 && savedTolerance) {
    const isCompatible = range => !range.qualifier || !uutNominal ||
      assessRangeCompatibility(range, uutNominal, "UUT range").compatible;
    // Search all identities before considering descriptive fallbacks. Two
    // distinct leaves can share bounds and qualifiers but carry different specs.
    if (savedTolerance.rangeId != null || savedTolerance.id != null) {
      activeIndex = allRanges.findIndex(range => isCompatible(range) && samePointRange(range, savedTolerance));
    }
    if (activeIndex === -1) activeIndex = allRanges.findIndex((r) => {
      if (!isCompatible(r)) return false;

      // Legacy Name Match
      if (savedTolerance.range && r.range && savedTolerance.range === r.range) {
        return savedTolerance.functionName
          ? savedTolerance.functionName === r.functionName
          : true;
      }

      // Props Match (Fallback)
      const minMatch = r.min == savedTolerance.min;
      const maxMatch = r.max == savedTolerance.max;
      const unitMatch = (r.unit || "") === (savedTolerance.unit || "");
      const functionIdMatch =
        savedTolerance.functionId && r.functionId
          ? String(savedTolerance.functionId) === String(r.functionId)
          : true;
      const funcMatch = r.functionName === savedTolerance.functionName; // strict function name

      // Looser function match if one is missing? No, stay strict.
      return (
        minMatch &&
        maxMatch &&
        unitMatch &&
        functionIdMatch &&
        (!r.functionName || funcMatch)
      );
    });
  }

  // Priority C: First compatible range for the current point.
  if (activeIndex === -1 && uutNominal?.unit) {
    activeIndex = allRanges.findIndex(
      (range) =>
        !isDraftInstrumentRange(range) &&
        assessRangeCompatibility(range, uutNominal, "UUT range").compatible,
    );
  }

  // Priority D: Default (First Item)
  if (activeIndex === -1) {
    activeIndex = 0;
  }

  return {
    ranges: allRanges,
    activeIndex: activeIndex,
    activeRange: allRanges[activeIndex] || {},
  };
};

// Browse a compact instrument's specifications without expanding the editor or
// changing a point's budget assignments. Reuse the budget's menu and formatter;
// only format the complete list while open (large readers have hundreds of rows).
const instrumentRangeMenuKey = (range, index) => `${range.functionId || range.functionName || ""}:${range.rangeId ?? range.id ?? index}`;
const InstrumentRangeMenu = React.memo(function InstrumentRangeMenu({ item, functionKey, referencePoint, savedTolerance, qualifierNames, contextKey, closeOnAncestorScroll }) {
  const [open, setOpen] = useState(false);
  const [selection, setSelection] = useState(null);
  const { ranges, activeIndex } = useMemo(() => resolveUutRangeHelper(item, null, savedTolerance, referencePoint, functionKey),
    [item, savedTolerance, referencePoint, functionKey]);
  const chosenIndex = selection?.contextKey === contextKey ? ranges.findIndex((range, index) => instrumentRangeMenuKey(range, index) === selection.key) : -1;
  const index = chosenIndex >= 0 ? chosenIndex : activeIndex;
  const names = item.instrument?.qualifierColumnNames || qualifierNames;
  const options = useMemo(() => {
    const optionFor = (range, rangeIndex) => ({ value: instrumentRangeMenuKey(range, rangeIndex),
      rangeLabel: [formatRangeLabel(range, { preferBounds: true }), formatQualifierPath(range, names)].filter(Boolean).join(" | "),
      label: formatRangeToleranceDetail(range, referencePoint, names),
    });
    return open ? ranges.map(optionFor) : ranges[index] ? [optionFor(ranges[index], index)] : [];
  }, [open, ranges, index, names, referencePoint]);
  if (!ranges.length) return <span className="budget-range-selector instrument-range-menu">Range: Not Set</span>;
  return <InlineMenuSelect className="budget-range-selector instrument-range-menu"
    ariaLabel={`Ranges and specifications for ${formatInstrumentIdentity(item, "Untitled instrument")}`}
    width="max-content" menuWidth={440} showOptionMeta={false} blurOnPointerClose closeOnAncestorScroll={closeOnAncestorScroll}
    value={instrumentRangeMenuKey(ranges[index], index)} options={options}
    getDisplayLabel={option => <RangeSummaryLabel value={option?.label} />}
    onOpenChange={setOpen} onChange={key => setSelection({ contextKey, key })} />;
});

// Group instrument rows by FUNCTION subsection — shared by the Session Overview
// and the Detailed (point) view so both tables read identically. `groupedItems`
// are `{ type:"item", item, index }`; returns a flat list of `{type:"function"}`
// headers interleaved with item rows carrying `functionKey` + `rowKey` (the bare
// id for single-function instruments, `${functionKey}::${id}` for multi-function
// ones so each subsection's range state is independent). Empty subsections are
// emitted for user-added functions (session.measurementAreaGroups) with no instrument.
const budgetRangeSnapshot = (range = {}) => {
  const singleValue =
    range.value !== undefined && range.value !== null && range.value !== ""
      ? range.value
      : undefined;
  return {
    rangeId: range.rangeId ?? range.id ?? "",
    ...(range.qualifier ? { qualifier: range.qualifier, qualifierGroupId: range.qualifierGroupId } : {}),
    functionId: range.functionId ?? "",
    functionName: range.functionName ?? "",
    min: range.min ?? singleValue ?? "",
    max: range.max ?? singleValue ?? "",
    unit: range.unit || range.functionUnit || "",
  };
};

export const buildFunctionGroupedRows = (
  groupedItems,
  sessionData,
  kind = null,
  { includeEmptyGroups = true, onlyFunctionKey = null, fallbackItemIds = [] } = {},
) => {
  const sessionFunctions = resolveSessionMeasurementAreas(sessionData, { kind });
  const fnByKey = new Map(sessionFunctions.map((fn) => [fn.key, fn]));
  const fnOrder = new Map(sessionFunctions.map((fn, index) => [fn.key, index]));
  const groups = new Map();
  const fallbackSet = new Set((fallbackItemIds || []).map(String));

  groupedItems.forEach((row) => {
    const declared = instrumentMeasurementAreas(row.item);
    const seenFnKeys = new Set();
    let fnList = (
      declared.length
        ? declared
        : [{ key: makeFunctionKey("Measurement", ""), name: "Measurement", unit: "" }]
    ).filter((fn) => {
      if (seenFnKeys.has(fn.key)) return false;
      seenFnKeys.add(fn.key);
      return true;
    });
    if (onlyFunctionKey) {
      const matchingKey = onlyFunctionKey;
      fnList = fnList.filter((fn) => fn.key === matchingKey || fn.key === onlyFunctionKey);
      if (fnList.length === 0 && fallbackSet.has(String(row.item?.id))) {
        const resolved = fnByKey.get(onlyFunctionKey);
        fnList = [
          resolved || {
            key: onlyFunctionKey,
            name: functionNamePart(onlyFunctionKey) || "Measurement",
            unit: functionUnitPart(onlyFunctionKey),
            ranges: [],
          },
        ];
      }
    }
    if (fnList.length === 0) return;
    const multi = fnList.length > 1;

    fnList.forEach((primary) => {
      const fn = fnByKey.get(primary.key) || {
        key: primary.key,
        name: primary.name,
        unit: primary.unit,
        color: null,
      };
      const activeUnits = Array.from(
        new Set(
          [...(primary.units || []), primary.unit]
            .map((unit) => String(unit || "").trim())
            .filter(Boolean),
        ),
      );
      const tableFn = kind
        ? { ...fn, kind, activeUnits }
        : { ...fn, activeUnits };
      if (!groups.has(fn.key)) {
        groups.set(fn.key, {
          type: "function",
          fn: tableFn,
          order: fnOrder.has(fn.key) ? fnOrder.get(fn.key) : Number.MAX_SAFE_INTEGER,
          items: [],
        });
      } else {
        const group = groups.get(fn.key);
        group.fn = {
          ...group.fn,
          activeUnits: Array.from(
            new Set([...(group.fn.activeUnits || []), ...activeUnits]),
          ),
        };
      }
      groups.get(fn.key).items.push({
        ...row,
        functionKey: fn.key,
        rowKey: multi ? `${fn.key}::${row.item.id}` : row.item.id,
      });
    });
  });

  if (includeEmptyGroups) {
    (sessionData.measurementAreaGroups || [])
      .forEach((fg) => {
        const key = makeFunctionKey(fg.name, fg.unit);
        if (!groups.has(key)) {
          const resolvedFn = fnByKey.get(key) || { key, name: fg.name, unit: fg.unit, color: null };
          const fn = {
            ...resolvedFn,
            activeUnits: [],
            ...(fg.kind ? { kind: fg.kind } : kind ? { kind } : {}),
          };
          groups.set(key, {
            type: "function",
            fn,
            order: fnOrder.has(key) ? fnOrder.get(key) : Number.MAX_SAFE_INTEGER,
            items: [],
          });
        }
      });
  }

  return Array.from(groups.values())
    .sort((a, b) => {
      if (a.order !== b.order) return a.order - b.order;
      return a.fn.name.localeCompare(b.fn.name);
    })
    .flatMap((group) => [
      { ...group, fn: { ...group.fn, instrumentCount: group.items.length } },
      // Preserve session array order so newly-added instruments append at the
      // bottom and drag/drop reordering remains visible.
      ...group.items,
    ]);
};

const functionCollapseStateKey = (kind, fn) =>
  `${kind || fn?.kind || "instrument"}::${fn?.key || ""}`;

const isFunctionGroupCollapsed = (collapsedKeys, kind, fn) =>
  collapsedKeys.has(functionCollapseStateKey(kind, fn));

const filterCollapsedFunctionRows = (rows, collapsedKeys, kind) => {
  let hideCurrentFunctionItems = false;
  return (rows || []).filter((row) => {
    if (row.type === "function") {
      hideCurrentFunctionItems = isFunctionGroupCollapsed(
        collapsedKeys,
        kind,
        row.fn,
      );
      return true;
    }
    return !hideCurrentFunctionItems;
  });
};

const filterFunctionRows = (rows, predicate) => {
  let includeCurrentFunction = true;
  return (rows || []).filter((row) => {
    if (row.type === "function") {
      includeCurrentFunction = predicate(row.fn);
      return includeCurrentFunction;
    }
    return includeCurrentFunction;
  });
};

const functionNamePart = (functionKey = "") =>
  String(functionKey || "").split("|")[0] || "";

const functionUnitPart = (functionKey = "") =>
  String(functionKey || "").split("|")[1] || "";

const functionUnitsMatch = (selectedUnit, candidateUnit) => {
  if (!selectedUnit) return true;
  if (!candidateUnit) return true;
  return normalizeUnitToken(selectedUnit) === normalizeUnitToken(candidateUnit);
};

const functionPartsMatch = (candidateName, candidateUnit, functionKey = null) => {
  if (!functionKey) return true;
  const selectedName = functionNamePart(functionKey);
  const selectedUnit = functionUnitPart(functionKey);
  const candidateKey = makeFunctionKey(candidateName, candidateUnit);
  if (candidateKey === functionKey) return true;
  if (!selectedName || functionNamePart(candidateKey) !== selectedName) return false;
  return functionUnitsMatch(selectedUnit, functionUnitPart(candidateKey));
};

const stableSpecString = (value) => {
  const normalize = (input) => {
    if (input === undefined) return null;
    if (input === null || typeof input !== "object") return input;
    if (Array.isArray(input)) return input.map(normalize);
    return Object.keys(input)
      .sort()
      .reduce((acc, key) => {
        if (key === "_index") return acc;
        acc[key] = normalize(input[key]);
        return acc;
      }, {});
  };
  return JSON.stringify(normalize(value || {}));
};

const specsDiffer = (a, b) => stableSpecString(a) !== stableSpecString(b);

const pointUsesUut = (point = {}, uutId) =>
  String(point.activeUutId || "") === String(uutId) ||
  (point.associatedUutIds || []).some((id) => String(id) === String(uutId));

const localInstrumentIdentityKeys = (item = {}) => {
  const definition = item?.instrument || {};
  if (definition.scope === "validated") return new Set();
  return new Set(
    [
      definition.libraryInstrumentId,
      item.libraryInstrumentId,
      definition.id,
    ]
      .filter((id) => id !== undefined && id !== null && String(id) !== "")
      .map(String),
  );
};

const replaceSessionDefinitionIdentity = (item, definition) => {
  const aliases = new Set([item.instrument?.id, item.libraryInstrumentId, item.instrument?.libraryInstrumentId].filter(Boolean).map(String));
  const next = { ...item, libraryInstrumentId: definition.id, instrument: definition };
  for (const key of ["definitionId", "instrumentId", "sourceInstrumentId"]) {
    if (aliases.has(String(item[key]))) next[key] = definition.id;
  }
  if (aliases.has(String(item.sourceInstrument?.id))) next.sourceInstrument = { ...item.sourceInstrument, id: definition.id };
  return next;
};

// Inline table edits must never attempt to mutate the canonical shared record.
// Session edits fork a session-only definition. Editing in the library creates
// a private Local copy. Both retain the shared origin for a later submission.
export const localizeSharedInstrumentEdit = (item = {}, library = [], { libraryMode = false } = {}) => {
  const definition = item?.instrument || {};
  if (definition.scope === "session") return item;
  if (!definition.scope && !isValidatedLinked(definition) && !item.libraryInstrumentId && !definition.libraryInstrumentId &&
    !library.some(candidate => sameId(candidate.id, definition.id))) return {
    ...item, instrument: { ...definition, id: definition.id || uuidv4(), scope: "session" },
  };
  if (definition.scope === "pending") {
    const pending = library.find(candidate => candidate.scope === "pending" && sameId(candidate.id, definition.id));
    if (pending) {
      const edited = { ...definition, description: item.name || item.description || definition.description,
        ranges: item.ranges || definition.ranges };
      const fieldsChanged = diffFromSnapshot({ ...edited, validatedSnapshot: buildValidatedSnapshot(pending) }).length;
      const metadataChanged = ["customFields", "rangeCustomFields", "acShuntIdentity"].some(key =>
        specsDiffer(item[key] ?? definition[key], pending[key]));
      if (!fieldsChanged && !metadataChanged) return item;
    }
  }
  if (!["validated", "shared"].includes(definition.scope)) return definition.id && definition.scope === "local" ? item : {
    ...item, instrument: { ...definition, id: definition.id || item.libraryInstrumentId || item.id || uuidv4(), scope: "local" },
  };

  const sourceId =
    definition.sourceId ||
    definition.libraryInstrumentId ||
    item.libraryInstrumentId ||
    definition.id;
  const sharedDefinition = (library || []).find(
    (candidate) =>
      ["validated", "shared"].includes(candidate?.scope) && sameId(candidate.id, sourceId),
  );
  const localDefinitionId = uuidv4();

  return replaceSessionDefinitionIdentity(item, {
      ...definition,
      id: localDefinitionId,
      libraryInstrumentId: localDefinitionId,
      scope: libraryMode ? "local" : "session",
      ...(!libraryMode && { owner: "" }),
      sourceId,
      validatedSnapshot:
        definition.validatedSnapshot ||
        buildValidatedSnapshot(sharedDefinition || definition),
      localOverride: true,
  });
};

// Editing a session instance never changes another row. Older sessions can
// contain several rows pointing at one local definition: detach the edited row
// once, then retain that id on subsequent edits.
export const synchronizeLocalInstrumentDefinitions = (session = {}, updatedItem = {}, updatedKind = "") => {
  const definition = updatedItem.instrument || {};
  const sourceKeys = localInstrumentIdentityKeys(updatedItem);
  const sharedWithAnotherRow = ["uut", "tmde"].some(kind =>
    (session[kind === "uut" ? "uuts" : "tmdes"] || []).some(item =>
      !(kind === updatedKind && sameId(item.id, updatedItem.id)) &&
      [...localInstrumentIdentityKeys(item)].some(key => sourceKeys.has(key))));
  let nextItem = updatedItem;
  if (definition.scope !== "validated" && sharedWithAnotherRow) {
    const id = uuidv4();
    nextItem = replaceSessionDefinitionIdentity(updatedItem, { ...definition, id, libraryInstrumentId: id, scope: definition.scope === "session" ? "session" : "local" });
  }
  return Object.fromEntries(["uut", "tmde"].map(kind => {
    const list = kind === "uut" ? "uuts" : "tmdes";
    return [list, (session[list] || []).map(item => kind === updatedKind && sameId(item.id, updatedItem.id) ? nextItem : item)];
  }));
};

export const countTmdeBudgetUses = (components = [], tmde = {}) => {
  const ids = new Set(
    [
      tmde?.id,
      tmde?.sourceId,
      tmde?.definitionId,
      tmde?.libraryInstrumentId,
      tmde?.instrument?.id,
      tmde?.instrument?.libraryInstrumentId,
      tmde?.instrument?.sourceId,
    ]
      .filter((id) => id !== undefined && id !== null && String(id) !== "")
      .map(String),
  );
  if (ids.size === 0) return 0;
  return (components || []).reduce((count, component) => {
    const componentIds = [
      component?.sourceTmdeId,
      component?.tmdeBudgetSourceId,
      component?.typeBSourceTmdeId,
      component?.sourceInstrumentId,
    ];
    return componentIds.some((id) => ids.has(String(id ?? "")))
      ? count + 1
      : count;
  }, 0);
};

export const findUpdatedUutToleranceForPoint = (previousUut, updatedUut, point) => {
  if (!point?.uutTolerance || point.uutTolerance.rangeSelection === "required" || isManualPointTolerance(point.uutTolerance)) return null;
  const updatedRanges = resolveUutRangeHelper(updatedUut, {}, null, null).ranges;
  if (point.uutTolerance.rangeSelection === "explicit") {
    const selected = updatedRanges.find(range => samePointRange(range, point.uutTolerance));
    return selected ? choosePointRange(selected, point.uutTolerance) : null;
  }
  const previousResolution = resolveUutRangeHelper(
    previousUut,
    {},
    point.uutTolerance,
    point.testPointInfo?.parameter || null,
  );
  const previousRange = previousResolution.activeRange || point.uutTolerance;
  const updatedRange =
    updatedRanges.find(
      (range) =>
        previousRange.rangeId &&
        range.rangeId &&
        String(range.rangeId) === String(previousRange.rangeId) &&
        (!previousRange.functionId ||
          !range.functionId ||
          String(range.functionId) === String(previousRange.functionId)),
    ) ||
    updatedRanges.find(
      (range) => previousRange.id && range.id && String(range.id) === String(previousRange.id),
    ) ||
    updatedRanges.find(
      (range) =>
        previousRange.range &&
        range.range === previousRange.range &&
        (!previousRange.functionName || range.functionName === previousRange.functionName),
    ) ||
    updatedRanges.find((range) => range._index === previousRange._index);

  return updatedRange ? { ...updatedRange,
    // This is a point budget choice, never inherited from a master edit.
    includeResolutionInBudget: point.uutTolerance.includeResolutionInBudget ?? false,
  } : null;
};

// --- SHARED HELPER: Calculate Tolerance & Limits (Core Logic) ---
const calculateToleranceMetrics = (activeTolerance, nominalObj) => {
  const nominalVal = parseFloat(nominalObj?.value);

  if (!activeTolerance || Object.keys(activeTolerance).length === 0) {
    return {
      numericTolerance: null,
      limits: { low: "-", high: "-" },
      display: "No Range / Spec",
    };
  }

  if (isNaN(nominalVal)) {
    return {
      numericTolerance: null,
      limits: { low: "-", high: "-" },
      display: "No Value",
    };
  }

  // 1. Try Meticulous Calculation (Complex Objects: Reading + Floor)
  const getComponentValue = (comp) => {
    if (comp === undefined || comp === null) return 0;
    if (typeof comp === "object") {
      const valStr = comp.high || comp.value || comp.tolerance;
      const parsed = parseFloat(valStr);
      return isNaN(parsed) ? 0 : parsed;
    }
    const parsed = parseFloat(comp);
    return isNaN(parsed) ? 0 : parsed;
  };

  let total = 0;
  let found = false;

  // Reading
  const readingComp =
    activeTolerance.reading || activeTolerance.tolerances?.reading;
  if (readingComp) {
    const readingPcn = getComponentValue(readingComp);
    if (readingPcn !== 0) {
      total += Math.abs(nominalVal * (readingPcn / 100));
      found = true;
    }
  }

  // Floor
  const floorComp = activeTolerance.floor || activeTolerance.tolerances?.floor;
  if (floorComp) {
    const floorVal = getComponentValue(floorComp);
    if (floorVal !== 0) {
      total += Math.abs(floorVal);
      found = true;
    }
  }

  // Generic (Single Value)
  if (!found && (activeTolerance.tolerance || activeTolerance.value)) {
    const tolVal = getComponentValue(activeTolerance);
    if (tolVal !== 0) {
      total += Math.abs(tolVal);
      found = true;
    }
  }

  // Range (% of Full Scale) - FIX
  const rangeComp =
    activeTolerance.tolerances?.range ||
    (typeof activeTolerance.range === "object" ? activeTolerance.range : null);
  if (rangeComp) {
    const rangePcn = parseFloat(rangeComp.high) || Math.abs(parseFloat(rangeComp.low)) || 0;

    const fs = fullScaleInUnit({ ...activeTolerance, range: rangeComp }, nominalObj.unit);

    if (rangePcn !== 0 && !isNaN(fs)) {
      // Basic % of Range calculation
      total += Math.abs(fs * (rangePcn / 100));
      found = true;
    }
  }

  let numericTolerance = null;

  if (found) {
    numericTolerance = total;
  } else {
    // 2. Fallback: Parse Standard Utility String
    const utilResult = getToleranceErrorSummary(activeTolerance, nominalObj);
    if (
      utilResult &&
      utilResult !== "Not Calculated" &&
      !/^±\s*-/.test(utilResult) &&
      !utilResult.includes("NaN")
    ) {
      const match = utilResult.match(/±\s*([\d.]+)/);
      if (match && match[1]) {
        numericTolerance = parseFloat(match[1]);
      }
    }
  }

  // Format Results
  if (numericTolerance !== null) {
    const low = nominalVal - numericTolerance;
    const high = nominalVal + numericTolerance;
    return {
      numericTolerance,
      limits: { low: low.toPrecision(6), high: high.toPrecision(6) },
      display: `±${groupDigits(Number(numericTolerance.toPrecision(4)))} ${nominalObj?.unit || ""}`,
    };
  }

  return {
    numericTolerance: null,
    limits: { low: "-", high: "-" },
    display: "No Range / Spec",
  };
};

// --- HELPERS FOR EQUATION EDITOR ---

// ---  Inline Quick Add Row Component ---
const QuickAddRow = ({
  selectedUuts,
  localRangeIndices,
  resolveRangeHelper,
  onSave,
  showAreaColumn,
  sessionData,
  // NEW PROPS
  viewMode,
  rangeData,
  contextId, // usually the UUT ID in range view
  hoveredCell,
  setHoveredCell,
}) => {
  // Local state for the inputs
  const [val, setVal] = useState("");
  const [unit, setUnit] = useState("");
  const [section, setSection] = useState("");

  // Determine effective selection based on View Mode
  const effectiveSelectedUuts = useMemo(() => {
    if (viewMode === "range" && contextId) {
      const uut = sessionData.uuts.find((u) => u.id === contextId);
      return uut ? [uut] : [];
    }
    return selectedUuts;
  }, [viewMode, contextId, selectedUuts, sessionData.uuts]);

  const isDisabled = effectiveSelectedUuts.length === 0;

  // Auto-detect unit from selected UUT when selection changes
  useEffect(() => {
    if (effectiveSelectedUuts.length > 0) {
      const primaryUut = effectiveSelectedUuts[0];

      // If in Range View, use the specific range passed down
      if (viewMode === "range" && rangeData?.unit) {
        if (!unit) setTimeout(() => setUnit(rangeData.unit), 0);
      }
      // Otherwise resolve normally
      else {
        const { activeRange } = resolveRangeHelper(
          primaryUut,
          localRangeIndices,
          null,
          null,
        );
        if (activeRange?.unit && !unit) {
          setTimeout(() => setUnit(activeRange.unit), 0);
        }
      }
    }
  }, [
    effectiveSelectedUuts,
    localRangeIndices,
    resolveRangeHelper,
    unit,
    viewMode,
    rangeData,
  ]);

  // Real-time Preview Calculation
  const previewMetrics = useMemo(() => {
    if (!val) return { display: "-", limits: { low: "-", high: "-" } };

    let activeTolerance = {};

    // If in Range View, FORCE the specific range
    if (viewMode === "range" && rangeData) {
      activeTolerance = rangeData;
    }
    // Otherwise use selection logic
    else if (effectiveSelectedUuts.length > 0) {
      const primaryUut = effectiveSelectedUuts[0];
      const nominalObj = { value: val, unit: unit };
      const { activeRange } = resolveRangeHelper(
        primaryUut,
        localRangeIndices,
        null,
        nominalObj,
      );
      activeTolerance = activeRange || {};
    }

    // Calculate limits
    return calculateToleranceMetrics(activeTolerance, {
      value: val,
      unit: unit,
    });
  }, [
    val,
    unit,
    effectiveSelectedUuts,
    localRangeIndices,
    resolveRangeHelper,
    viewMode,
    rangeData,
  ]);

  const handleSave = () => {
    if (!val || !unit) return;

    // Determine Measurement Area ID (Robust Lookup)
    let areaId = null;
    if (effectiveSelectedUuts.length > 0) {
      const primaryUut = effectiveSelectedUuts[0];
      if (primaryUut.measurementAreaId) {
        areaId = primaryUut.measurementAreaId;
      } else if (primaryUut.measurementArea && sessionData?.measurementAreas) {
        const matchedArea = sessionData.measurementAreas.find(
          (a) => a.name === primaryUut.measurementArea,
        );
        if (matchedArea) areaId = matchedArea.id;
      }
    }

    // Construct payload
    const newPoint = {
      section: section,
      measurementType: "direct",
      testPointInfo: {
        parameter: { name: "Measurement", value: val, unit: unit },
      },
      associatedUutIds: effectiveSelectedUuts.map((u) => u.id),
      measurementAreaId: areaId,
    };

    // CRITICAL FIX: If in Range View, inject the specific tolerance
    if (viewMode === "range" && rangeData) {
      newPoint.uutTolerance = rangeData;
    }

    onSave(newPoint);
    setVal("");
  };

  const handleKeyDown = (e) => {
    if (e.key === "Enter") handleSave();
  };

  return (
    <tr
      style={{
        borderBottom: "1px solid var(--border-color)",
        backgroundColor: "var(--background-secondary)",
        transition: "background-color 0.2s ease",
      }}
    >
      <td
        className={`cell-section ${hoveredCell?.tableId === "points" && hoveredCell?.colIndex === 0 ? "col-hovered" : ""}`}
        onMouseEnter={() =>
          setHoveredCell && setHoveredCell({ tableId: "points", colIndex: 0 })
        }
        style={{ padding: "4px 8px" }}
      >
        <input
          type="text"
          placeholder="Section"
          value={section}
          onChange={(e) => setSection(e.target.value)}
          onKeyDown={handleKeyDown}
          disabled={isDisabled}
          className="quick-add-input organic-input"
          style={{
            width: "100%",
            background: "transparent",
            border: "none",
            padding: "6px 0",
            fontSize: "0.9rem",
            color: "var(--text-color)",
            outline: "none",
            borderBottom: "1px solid transparent",
            transition: "border-color 0.2s",
          }}
          onFocus={(e) =>
            (e.target.style.borderBottom = "1px solid var(--primary-color)")
          }
          onBlur={(e) =>
            (e.target.style.borderBottom = "1px solid transparent")
          }
        />
      </td>
      <td
        className={`cell-value ${hoveredCell?.tableId === "points" && hoveredCell?.colIndex === 1 ? "col-hovered" : ""}`}
        onMouseEnter={() =>
          setHoveredCell && setHoveredCell({ tableId: "points", colIndex: 1 })
        }
        style={{ padding: "4px 8px" }}
      >
        <input
          type="text"
          placeholder={isDisabled ? "Select UUT..." : "Value..."}
          value={val}
          onChange={(e) => setVal(e.target.value)}
          onKeyDown={handleKeyDown}
          disabled={isDisabled}
          className="quick-add-input organic-input"
          style={{
            width: "100%",
            background: "transparent",
            border: "none",
            padding: "6px 0",
            fontSize: "0.9rem",
            fontWeight: 600,
            color: "var(--primary-color)",
            outline: "none",
            borderBottom: "1px solid transparent",
            transition: "border-color 0.2s",
          }}
          onFocus={(e) =>
            (e.target.style.borderBottom = "1px solid var(--primary-color)")
          }
          onBlur={(e) =>
            (e.target.style.borderBottom = "1px solid transparent")
          }
        />
      </td>
      <td
        className={`cell-unit ${hoveredCell?.tableId === "points" && hoveredCell?.colIndex === 2 ? "col-hovered" : ""}`}
        onMouseEnter={() =>
          setHoveredCell && setHoveredCell({ tableId: "points", colIndex: 2 })
        }
        style={{ padding: "4px 8px" }}
      >
        <input
          type="text"
          placeholder="Unit"
          value={unit}
          onChange={(e) => setUnit(e.target.value)}
          onKeyDown={handleKeyDown}
          disabled={isDisabled}
          className="quick-add-input organic-input"
          style={{
            width: "100%",
            background: "transparent",
            border: "none",
            padding: "6px 0",
            fontSize: "0.9rem",
            color: "var(--text-color-muted)",
            outline: "none",
            borderBottom: "1px solid transparent",
            transition: "border-color 0.2s",
          }}
          onFocus={(e) =>
            (e.target.style.borderBottom = "1px solid var(--primary-color)")
          }
          onBlur={(e) =>
            (e.target.style.borderBottom = "1px solid transparent")
          }
        />
      </td>
      {/* Live Preview Columns */}
      <td
        className={`cell-tolerance ${hoveredCell?.tableId === "points" && hoveredCell?.colIndex === 3 ? "col-hovered" : ""}`}
        onMouseEnter={() =>
          setHoveredCell && setHoveredCell({ tableId: "points", colIndex: 3 })
        }
        style={{
          padding: "4px 8px",
          verticalAlign: "middle",
          fontSize: "0.85rem",
          fontStyle: "italic",
          color: "var(--text-color-muted)",
        }}
      >
        {previewMetrics.display}
      </td>
      <td
        className={`cell-limit ${hoveredCell?.tableId === "points" && hoveredCell?.colIndex === 4 ? "col-hovered" : ""}`}
        onMouseEnter={() =>
          setHoveredCell && setHoveredCell({ tableId: "points", colIndex: 4 })
        }
        style={{
          padding: "4px 8px",
          verticalAlign: "middle",
          fontSize: "0.85rem",
          color: "var(--text-color-muted)",
          position: "relative",
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
          }}
        >
          <span>
            {previewMetrics.limits.low !== "-" ? (
              <>
                <span style={{ opacity: 0.7 }}>
                  {previewMetrics.limits.low}
                </span>
                <span style={{ margin: "0 4px", fontSize: "0.75rem" }}>→</span>
                <span style={{ opacity: 0.7 }}>
                  {previewMetrics.limits.high}
                </span>
              </>
            ) : (
              "-"
            )}
          </span>
          {!showAreaColumn && !isDisabled && val && (
            <button
              onClick={handleSave}
              className="btn-icon-only"
              style={{
                color: "var(--primary-color)",
                background: "transparent",
                border: "none",
                cursor: "pointer",
                marginLeft: "8px",
              }}
            >
              <FontAwesomeIcon icon={faArrowRight} />
            </button>
          )}
        </div>
      </td>
      {showAreaColumn && (
        <td className="cell-area">
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
            }}
          >
            <span></span>
            {!isDisabled && val && (
              <button
                onClick={handleSave}
                className="btn-icon-only"
                style={{
                  color: "var(--primary-color)",
                  background: "transparent",
                  border: "none",
                  cursor: "pointer",
                }}
              >
                <FontAwesomeIcon icon={faArrowRight} />
              </button>
            )}
          </div>
        </td>
      )}
    </tr>
  );
};

const cancelReviewDrag = event => {
  event.preventDefault();
  event.stopPropagation();
};

// --- UPDATED: SUMMARY DASHBOARD ---
const SummaryDashboard = ({
  canDemoteSharedInstruments = false,
  libraryMode = false,
  libraryReviewMode = false,
  libraryRenderColumnHeader,
  libraryRenderNotes,
  libraryEmptyMessage,
  libraryToolbar,
  onReviewSubmission,
  libraryRenderSpecifications,
  libraryVisibleIds,
  libraryExpandedIds = [],
  libraryActiveId = null,
  onLibraryExpand,
  onLibraryDragStart,
  viewMode,
  contextId,
  sessionData,
  onDeleteTestPoint,
  rangeData,
  uutId,
  onSaveTestPoint,
  onEditSession,
  selectedPointIds,
  setSelectedPointIds,
  onSelectUut,
  onSelectTestPoint,
  // NEW PROPS PASSED DOWN FROM APP/ANALYSIS
  onDeleteUut,
  onDeleteTmdeDefinition,
  onSessionSave,
  // Global UUT Selection (synced with sidebar Quick Add)
  currentUutSelection = [],
  setCurrentUutSelection,
  currentTmdeSelection,
  setCurrentTmdeSelection,
  instruments = [],
  onSaveInstrument,
  onDeleteLibraryInstrument,
  onInstrumentSynced,
  setNotification,
  showToast,
  collapsedFunctionKeys,
  setCollapsedFunctionKeys,
  keyboardShortcutsEnabled = true,
  onInstrumentSelection: onWorkspaceInstrumentSelection = () => {},
}) => {
  const onInstrumentSelection = () => {
    if (!libraryReviewMode) claimWorkspaceSelection(libraryMode ? "library" : "instruments");
    onWorkspaceInstrumentSelection();
  };
  sessionData = useMemo(() => migrateMeasurementAreas(sessionData), [sessionData]);
  const getRangeView = useMemo(() => createInstrumentRangeViewCache(), [sessionData.uuts, sessionData.tmdes]);
  const latestSessionDataRef = useRef(sessionData);
  latestSessionDataRef.current = sessionData;
  const [localLibraryChoices, setLocalLibraryChoices] = useState({});
  const [uutView, changeUutView] = useInstrumentTableView(sessionData, "uut", "overview");
  const [tmdeView, changeTmdeView] = useInstrumentTableView(sessionData, "tmde", "overview");
  const simplifiedUut = !libraryMode && uutView.simplified;
  const simplifiedTmde = !libraryMode && tmdeView.simplified;
  const [expandedSpecifications, setExpandedSpecifications] = useState(() => new Set());
  const specificationsExpanded = (kind, item) => expandedSpecifications.has(itemStateKey(kind, item.id));
  const uutNamesOnly = simplifiedUut && !(sessionData.uuts || []).some(item => specificationsExpanded("uut", item));
  const tmdeNamesOnly = simplifiedTmde && !(sessionData.tmdes || []).some(item => specificationsExpanded("tmde", item));
  const hasExpandedSpecifications = (simplifiedUut && !uutNamesOnly) || (simplifiedTmde && !tmdeNamesOnly);
  const rememberBlankInstrument = useBlankInstrumentEscape(sessionData, onSessionSave, keyboardShortcutsEnabled && !libraryMode);
  const summaryWorkspaceRef = useInstrumentSpecificationsEscape(hasExpandedSpecifications && keyboardShortcutsEnabled, setExpandedSpecifications);
  useEffect(() => {
    setExpandedSpecifications(current => current.size ? new Set() : current);
  }, [sessionData.id, viewMode, contextId]);
  const [editingCustomColumnKey, setEditingCustomColumnKey] = useState(null);
  const summaryFunctionColorByKey = useMemo(
    () =>
      new Map(
        resolveSessionMeasurementAreas(sessionData).map((fn) => [fn.key, fn.color]),
      ),
    [sessionData],
  );
  const functionRowStyle = useCallback(
    (functionKey, extra = {}) => ({
      ...extra,
      "--instrument-function-color":
        measurementAreaAccent(summaryFunctionColorByKey.get(functionKey)) || "var(--primary-color)",
    }),
    [summaryFunctionColorByKey],
  );
  const { syncToShared, withdrawToLocal, getDiff } = useInstrumentSync(onInstrumentSynced);
  const renderTmdeSyncBadge = item => <SyncBadge canDemoteSharedInstruments={canDemoteSharedInstruments} item={item} onReview={onReviewSubmission}
    allowSessionDemotion={!libraryMode} onSync={libraryReviewMode ? undefined : () => handleSyncItem("tmde", item)}
    onDemote={libraryReviewMode ? undefined : () => handleDemoteItem("tmde", item)} />;
  const renderLibraryNotesCell = (item, rowSpan = 1) => libraryMode ? <td className="cell-library-notes" data-instrument-column="notes" rowSpan={rowSpan}>{libraryRenderNotes?.(item.id)}</td> : null;
  const libraryColumnItems = libraryMode ? sessionData.tmdes.filter(item => libraryExpandedIds.includes(item.id))
    .sort((a, b) => (libraryVisibleIds || libraryExpandedIds).indexOf(a.id) - (libraryVisibleIds || libraryExpandedIds).indexOf(b.id)) : sessionData.tmdes;
  const libraryHeaderItem = libraryMode ? libraryColumnItems.find(item => item.id === (libraryActiveId ?? currentTmdeSelection?.at(-1)))
    || libraryColumnItems.find(item => item.id === libraryExpandedIds.at(-1)) : null;
  const customColumnsFor = (kind) => {
    const columns = sessionData.instrumentCustomColumns?.[kind] || [];
    if (!libraryMode || kind !== "tmde") return columns;
    return [...new Map(libraryColumnItems.flatMap(item => item.instrument?.customColumns || []).map(column => [column.key, column])).values()];
  };
  const libraryColumnOwner = key => libraryHeaderItem?.instrument?.customColumns?.some(column => column.key === key)
    ? libraryHeaderItem : libraryColumnItems.find(item => item.instrument?.customColumns?.some(column => column.key === key));
  const saveLibraryColumns = (item, changes) => {
    if (item) persistInlineItem("tmde", { ...item, instrument: { ...item.instrument, ...changes } });
  };
  const libraryQualifierOwner = index => instrumentQualifierDepth([libraryHeaderItem].filter(Boolean)) > index
    ? libraryHeaderItem : libraryColumnItems.find(item => instrumentQualifierDepth([item]) > index);
  const renameLibraryQualifier = (index, name) => {
    const item = libraryQualifierOwner(index);
    if (!item) return;
    const names = [...(item.instrument.qualifierColumnNames || [])]; names[index] = name;
    saveLibraryColumns(item, { qualifierColumnNames: names });
  };
  const uutFullColumns = useInstrumentColumnWidths(
    "uut",
    customColumnsFor("uut"),
    instrumentQualifierDepth(sessionData.uuts),
  );
  const tmdeFullColumns = useInstrumentColumnWidths(
    "tmde",
    customColumnsFor("tmde"),
    instrumentQualifierDepth(libraryColumnItems),
    libraryMode ? "library" : "workspace",
  );
  const uutSimpleColumns = useInstrumentColumnWidths("uut", [], false, "simplified");
  const tmdeSimpleColumns = useInstrumentColumnWidths("tmde", [], false, "simplified");
  const uutTableColumns = uutNamesOnly ? uutSimpleColumns : uutFullColumns;
  const tmdeTableColumns = tmdeNamesOnly ? tmdeSimpleColumns : tmdeFullColumns;
  const uutTableHeight = useInstrumentTableHeight(
    "overview",
    "uut",
    (sessionData.uuts || []).length,
  );
  const tmdeTableHeight = useInstrumentTableHeight(
    "overview",
    "tmde",
    (sessionData.tmdes || []).length,
  );
  const requestCustomColumn = (kind, insertAfter = "resolution") => {
    const key = `field-${uuidv4().slice(0, 8)}`;
    if (libraryMode && kind === "tmde") {
      if (!libraryHeaderItem) return;
      saveLibraryColumns(libraryHeaderItem, { customColumns: [...(libraryHeaderItem.instrument.customColumns || []), { key, label: "Name", insertAfter }] });
      setEditingCustomColumnKey(key); return;
    }
    const current = sessionData.instrumentCustomColumns || {};
    onSessionSave?.({
      ...sessionData,
      instrumentCustomColumns: {
        ...current,
        [kind]: [
          ...(current[kind] || []),
          { key, label: "Name", insertAfter, ...(libraryMode ? { libraryInstrumentIds: libraryExpandedIds } : {}) },
        ],
      },
    });
    setEditingCustomColumnKey(key);
  };
  const updateCustomColumnLabel = (kind, key, label) => {
    if (libraryMode && kind === "tmde") {
      const item = libraryColumnOwner(key);
      saveLibraryColumns(item, { customColumns: item?.instrument.customColumns.map(column => column.key === key ? { ...column, label } : column) });
      setEditingCustomColumnKey(null); return;
    }
    const current = sessionData.instrumentCustomColumns || {};
    onSessionSave?.({
      ...sessionData,
      instrumentCustomColumns: {
        ...current,
        [kind]: (current[kind] || []).map((column) =>
          column.key === key ? { ...column, label } : column,
        ),
      },
    });
    setEditingCustomColumnKey(null);
  };
  const requestDeleteCustomColumn = (kind, column) => {
    if (libraryMode && kind === "tmde") {
      const item = libraryColumnOwner(column.key);
      if (!item) return;
      const cleaned = removeInstrumentCustomColumn({ tmdes: [item] }, kind, column.key).tmdes[0];
      persistInlineItem(kind, { ...cleaned, instrument: { ...item.instrument, customColumns: item.instrument.customColumns.filter(entry => entry.key !== column.key) } });
      setEditingCustomColumnKey(null); return;
    }
    const nextSession = removeInstrumentCustomColumn(latestSessionDataRef.current, kind, column.key);
    latestSessionDataRef.current = nextSession;
    onSessionSave?.(nextSession);
    setEditingCustomColumnKey(null);
  };
  const renderCustomColumnHeader = (kind, column) => (
    <EditableCustomColumnHeader readOnly={libraryReviewMode}
      column={column}
      editing={editingCustomColumnKey === column.key}
      onEdit={setEditingCustomColumnKey}
      onCommit={(label) => updateCustomColumnLabel(kind, column.key, label)}
      onDelete={() => requestDeleteCustomColumn(kind, column)}
    />
  );
  const updateCustomField = (kind, itemId, key, value, rangeIds = []) => {
    const listKey = kind === "uut" ? "uuts" : "tmdes";
    onSessionSave({
      ...sessionData,
      [listKey]: (sessionData[listKey] || []).map((item) =>
        String(item.id) === String(itemId)
          ? {
              ...item,
              ...(rangeIds.length ? {
                rangeCustomFields: {
                  ...item.rangeCustomFields,
                  ...Object.fromEntries(rangeIds.map(id => [id, { ...item.rangeCustomFields?.[id], [key]: value }])),
                },
              } : { customFields: { ...(item.customFields || {}), [key]: value } }),
            }
          : item,
      ),
    });
  };
  const renderCustomCellsAfter = (kind, item, anchorKey, rowSpan = 1, rows = null, index = 0) =>
    customColumnsAfter(kind, customColumnsFor(kind), anchorKey, (kind === "uut" ? uutTableColumns : tmdeTableColumns).qualifierEnabled).map((column) => {
      const group = instrumentCustomFieldGroup(item, column.key, rows, index);
      if (!group) return null;
      return <td key={column.key} data-custom-column={`custom:${column.key}`} rowSpan={rows ? group.rangeIds.length : rowSpan} className="instrument-custom-field-cell">
        <EditableCustomFieldCell value={group.value} readOnly={libraryReviewMode}
          onCommit={(value) => updateCustomField(kind, item.id, column.key, value, group.rangeIds)} />
      </td>;
    });

  // Inline make/model/name edits from the Description cell. `name` is the
  // session label (uut.description / tmde.name); make+model live on the nested
  // instrument definition. Persisted through the whole-session save.
  const applyDescriptionPatch = (item, field, value) => {
    if (field === "name") {
      // Caller maps "name" to the right label key per role.
      return value;
    }
    const key = field === "make" ? "manufacturer" : "model";
    return { ...(item.instrument || {}), [key]: value };
  };

  const rowLabel = (kind, item) =>
    kind === "uut" ? getUutDescription(item) : item?.name || "";

  const itemInstrumentForLibrary = (kind, item) => {
    const inst = item?.instrument || {};
    const areaName =
      kind === "uut"
        ? item?.measurementArea || inst.measurementArea || ""
        : inst.measurementArea || item?.measurementArea || "";
    const areaColor =
      kind === "uut"
        ? item?.measurementAreaColor || inst.measurementAreaColor || ""
        : inst.measurementAreaColor || "";
    return {
      ...inst,
      id: inst.id || item?.libraryInstrumentId || item?.id || uuidv4(),
      manufacturer: inst.manufacturer || "",
      model: inst.model || "",
      description: rowLabel(kind, item) || inst.description || "",
      functions: inst.functions || [],
      measurementArea: areaName,
      measurementAreaColor: areaColor,
      scope: inst.scope || "session",
    };
  };

  const replaceSyncedItem = (kind, item, syncedInstrument) => {
    syncedInstrument = instrumentForRole(syncedInstrument, kind);
    if (!onSessionSave || !syncedInstrument) return;
    const listKey = kind === "uut" ? "uuts" : "tmdes";
    const latest = latestSessionDataRef.current;
    const row = latest[listKey]?.find(existing => existing.id === item.id);
    if (!row || !sameId(row.instrument?.id, item.instrument?.id)) return;
    if (row.instrument !== item.instrument &&
        diffFromSnapshot({ ...row.instrument, validatedSnapshot: buildValidatedSnapshot(item.instrument) }).length) return;
    const updatedItem = {
      ...row,
      libraryInstrumentId: syncedInstrument.id,
      instrument: {
        ...syncedInstrument,
        measurementArea:
          item.instrument?.measurementArea || syncedInstrument.measurementArea || "",
        measurementAreaColor:
          item.instrument?.measurementAreaColor ||
          syncedInstrument.measurementAreaColor ||
          "",
      },
    };
    onSessionSave({
      ...latest,
      [listKey]: (latest[listKey] || []).map((existing) =>
        existing.id === item.id ? updatedItem : existing,
      ),
    });
  };

  const syncScopeChanges = useRef(new Set());
  const changeItemSyncScope = async (kind, item, scope) => {
    if (libraryMode && scope === "session") return;
    const key = `${kind}:${item.id}`;
    if (syncScopeChanges.current.has(key)) return;
    syncScopeChanges.current.add(key);
    try {
      const current = (latestSessionDataRef.current[kind === "uut" ? "uuts" : "tmdes"] || []).find(row => sameId(row.id, item.id));
      if (!current) return;
      const definition = itemInstrumentForLibrary(kind, current);
      if (scope === "local" && ["shared", "validated"].includes(definition.scope) && !canDemoteSharedInstruments) {
        throw new Error("SME access is required to make a Local copy of a shared instrument.");
      }
      if (item.instrument?.scope === "pending" && definition.scope !== "pending") throw new Error("This instrument is no longer awaiting validation. Refresh the library to see its current Status.");
      // Demotion removes the local library entry before detaching this session.
      // Other sessions retain their embedded specifications.
      let id = scope === "session" || ["shared", "validated"].includes(definition.scope) ? uuidv4() : definition.id;
      const nextDefinition = { ...definition, id, libraryInstrumentId: id, scope, localOverride: true,
        sourceId: definition.sourceId || (["shared", "validated"].includes(definition.scope) ? definition.id : undefined),
        validatedSnapshot: definition.validatedSnapshot || (["shared", "validated"].includes(definition.scope) ? buildValidatedSnapshot(definition) : null) };
      if (scope === "local") {
        if (definition.scope === "pending") {
          const result = await withdrawToLocal(definition);
          if (!result.ok) throw new Error(result.message);
          Object.assign(nextDefinition, { reviewVersion: undefined }, result.instrument);
          id = result.instrument.id;
        } else {
          if (!onSaveInstrument) throw new Error("Saving to the local instrument library is unavailable in this view.");
          const payload = ["shared", "validated"].includes(definition.scope)
            ? { ...nextDefinition, action: "demote-shared" } : nextDefinition;
          const saved = await onSaveInstrument(payload, { requireSaved: true });
          id = saved?.id || id;
        }
      }
      if (scope === "session" && definition.scope === "local") {
        if (!onDeleteLibraryInstrument) throw new Error("Library removal is unavailable");
        await onDeleteLibraryInstrument(definition.id);
      }
      const latest = (latestSessionDataRef.current[kind === "uut" ? "uuts" : "tmdes"] || []).find(row => sameId(row.id, item.id));
      if (!latest) return;
      persistInlineItem(kind, replaceSessionDefinitionIdentity(latest, { ...latest.instrument,
        id, libraryInstrumentId: id, scope, localOverride: true,
        ...(definition.scope === "pending" ? { reviewVersion: nextDefinition.reviewVersion } : {}),
        sourceId: nextDefinition.sourceId, validatedSnapshot: nextDefinition.validatedSnapshot }), { skipLibrarySave: true });
      setLocalLibraryChoices(previous => ({ ...previous, [key]: scope }));
    } catch (error) {
      setNotification?.({
        title: item.instrument?.scope === "pending" ? "Could not withdraw instrument" : scope === "local" ? "Could not save instrument to Local" : "Could not return instrument to Session",
        message: formatInstrumentSyncError(error),
        copyable: true,
      });
    } finally {
      syncScopeChanges.current.delete(key);
    }
  };
  const handleDemoteItem = (kind, item) => {
    const state = computeSyncState(item.instrument || {});
    if (state !== "red") changeItemSyncScope(kind, item, state === "green" || state === "yellow" ? "local" : "session");
  };

  const handleSyncItem = (kind, item) => {
    if (!setNotification || !item) return;
    const instrument = itemInstrumentForLibrary(kind, item);
    const state = computeSyncState(instrument);
    const label = libraryLabel(instrument);

    if (state === "red") { changeItemSyncScope(kind, item, "local"); return; }
    if (state === "green" || state === "yellow") return;

    setNotification({
      title: "Submit instrument for validation",
      message: `Submit ${label}? ${syncDiffSummary(getDiff(instrument))}`,
      confirmText: "Submit",
      onConfirm: async () => {
        const result = await syncToShared(instrument);
        if (result.ok && result.instrument) {
          replaceSyncedItem(kind, item, result.instrument);
          setLocalLibraryChoices((prev) => ({
            ...prev,
            [`${kind}:${item.id}`]: "local",
          }));
          setNotification({
            title: "Submitted for validation",
            message: `${label} is available in your library while an SME reviews it.`,
          });
          return;
        }
        setNotification({
          title: "Could not submit instrument for validation",
          message: result.message,
          copyable: true,
        });
      },
    });
  };

  const saveItemInstrumentToLocalLibrary = (kind, item) => {
    if (!onSaveInstrument || !item || ["session", "pending"].includes(item.instrument?.scope)) return;
    const instrument = itemInstrumentForLibrary(kind, item);
    // Never demote an in-sync shared instrument back to a local copy. If the
    // row is linked to the shared library and still matches its validated
    // snapshot (green link icon), then editing a session-only field (quantity,
    // asset id, distribution) must NOT rewrite the library record as
    // scope:"local" — doing so flipped a just-synced instrument back to Local
    // while the link stayed green (the "synced but shows Local" staleness).
    // Only persist a local copy once the definition has actually diverged.
    const linkedToShared =
      instrument.scope === "validated" || Boolean(instrument.sourceId);
    if (linkedToShared && computeSyncState(instrument) === "green") return;
    onSaveInstrument({
      ...instrument,
      scope: "local",
      sourceId:
        instrument.sourceId ||
        (instrument.scope === "validated" ? instrument.id : undefined),
      validatedSnapshot:
        instrument.validatedSnapshot ||
        (instrument.scope === "validated" ? buildValidatedSnapshot(instrument) : null),
    });
  };

  // New inline instruments are always saved to the local library automatically
  // (they stay local / out-of-sync until the user explicitly syncs them to the
  // shared library). The old "Save Local vs Session Only" prompt was removed.
  const promptLocalLibrarySave = (kind, item) => {
    if (!onSaveInstrument || !item?.instrument || item.instrument.scope === "session") return;
    const key = `${kind}:${item.id}`;
    setLocalLibraryChoices((prev) =>
      prev[key] === "local" ? prev : { ...prev, [key]: "local" },
    );
    saveItemInstrumentToLocalLibrary(kind, item);
  };

  const refreshSessionPointsForUut = (
    previousItem,
    updatedItem,
    points = sessionData.testPoints || [],
  ) => {
    if (!previousItem || !updatedItem) return points;
    return points.map((point) => {
      if (!pointUsesUut(point, updatedItem.id)) return point;
      const nextTolerance = findUpdatedUutToleranceForPoint(
        previousItem,
        updatedItem,
        point,
      );
      if (!nextTolerance || !specsDiffer(point.uutTolerance, nextTolerance)) {
        return point;
      }
      return { ...point, uutTolerance: nextTolerance };
    });
  };

  // Re-sync every point's per-point TMDE instances with an edited master so a
  // change made in the Session Overview (e.g. ticking "use resolution", editing
  // a tolerance/range) flows straight into each point's budget — instead of
  // waiting for the instance to be rebuilt in the Detailed View. The instance's
  // per-point config (range index, quantity, asset id, variable, reading) is
  // preserved; only the spec carried from the master is refreshed.
  const refreshSessionPointsForTmde = (
    previousItem,
    updatedItem,
    points = sessionData.testPoints || [],
    previousMasters = sessionData.tmdes || [],
  ) => {
    if (!updatedItem) return points;
    return points.map((point) => {
      const instances = point.tmdeTolerances;
      if (!Array.isArray(instances) || instances.length === 0) return point;
      const rebound = rebindTmdeInstancesToMaster(instances, previousItem, updatedItem, previousMasters);
      const refreshed = refreshTmdeInstancesFromMasters(rebound, [updatedItem]);
      const nextInstances = refreshed.map((instance, index) => {
        const previous = instances[index];
        if (!previous || instance === previous) return instance;
        // The refresh utility rebuilds the tolerance/range snapshot from the
        // live master while preserving point-level selections. Keep the
        // remaining point-only metadata that is not part of the instrument
        // definition (asset id is the important one for derived budgets).
        const measurementPoint = instance.measurementPoint || previous.measurementPoint;
        const fallbackUnit =
          measurementPoint?.unit || instance.unit || instance.functionUnit || "";
        return {
          ...instance,
          assetId: previous.assetId ?? instance.assetId ?? "",
          measurementPoint:
            measurementPoint && !measurementPoint.unit && fallbackUnit
              ? { ...measurementPoint, unit: fallbackUnit }
              : measurementPoint,
        };
      });
      const touched = rebound.some(
        (instance) => instance && tmdeInstanceMatchesMaster(instance, updatedItem),
      );
      return touched ? { ...point, tmdeTolerances: nextInstances } : point;
    });
  };

  const persistInlineItem = (kind, updatedItem, { maybePromptLocal = false, skipLibrarySave = false } = {}) => {
    const currentSession = latestSessionDataRef.current;
    const localizedItem = localizeSharedInstrumentEdit(updatedItem, instruments, { libraryMode });
    const synchronized = synchronizeLocalInstrumentDefinitions(
      currentSession,
      localizedItem,
      kind,
    );
    let nextTestPoints = currentSession.testPoints || [];
    synchronized.uuts.forEach((nextItem) => {
      const previousItem = (currentSession.uuts || []).find(
        (item) => String(item.id) === String(nextItem.id),
      );
      if (previousItem && previousItem !== nextItem) {
        nextTestPoints = refreshSessionPointsForUut(
          previousItem,
          nextItem,
          nextTestPoints,
        );
      }
    });
    synchronized.tmdes.forEach((nextItem) => {
      const previousItem = (currentSession.tmdes || []).find(
        (item) => String(item.id) === String(nextItem.id),
      );
      if (previousItem && previousItem !== nextItem) {
        nextTestPoints = refreshSessionPointsForTmde(previousItem, nextItem, nextTestPoints, currentSession.tmdes);
      }
    });
    if (kind === "tmde") {
      nextTestPoints = applyTmdeIdentityToPoints(nextTestPoints, localizedItem);
    }
    const nextSession = {
      ...currentSession,
      uuts: synchronized.uuts,
      tmdes: synchronized.tmdes,
      testPoints: nextTestPoints,
    };
    const synchronizedItem = (
      kind === "uut" ? synchronized.uuts : synchronized.tmdes
    ).find((item) => String(item.id) === String(localizedItem.id)) || localizedItem;
    latestSessionDataRef.current = nextSession;
    if (libraryMode && skipLibrarySave) onSessionSave(nextSession, { skipLibrarySave: true });
    else onSessionSave(nextSession);
    if (libraryMode) return;
    if (
      !skipLibrarySave && onSaveInstrument && synchronizedItem.instrument?.scope !== "session" &&
      (synchronizedItem.instrument?.sourceId ||
        synchronizedItem.instrument?.scope === "local" ||
        localLibraryChoices[`${kind}:${localizedItem.id}`] === "local")
    ) {
      saveItemInstrumentToLocalLibrary(kind, synchronizedItem);
    } else if (maybePromptLocal && !skipLibrarySave && synchronizedItem.instrument?.scope !== "session") {
      promptLocalLibrarySave(kind, synchronizedItem);
    }
  };

  const handleUutDescriptionEdit = (uutId, field, value) => {
    if (!onSessionSave) return;
    if (field === "nickname") {
      const currentSession = latestSessionDataRef.current;
      const nextItems = (currentSession.uuts || []).map((item) =>
        sameId(item.id, uutId) ? { ...item, nickname: value } : item,
      );
      const nextSession = { ...currentSession, uuts: nextItems };
      latestSessionDataRef.current = nextSession;
      onSessionSave(nextSession);
      return;
    }
    let updatedItem = null;
    (latestSessionDataRef.current.uuts || []).forEach((u) => {
      if (u.id !== uutId) return;
      updatedItem =
        field === "name"
          ? {
              ...u,
              description: value,
              // Mirror the name onto the instrument's description so it's part of
              // the SHARED spec: renaming now diverges from the validated library
              // (sync badge goes red), and once synced the new name re-imports
              // when the instrument is added again — instead of the old name.
              instrument: { ...(u.instrument || {}), description: value },
            }
          : { ...u, instrument: applyDescriptionPatch(u, field, value) };
    });
    if (updatedItem) {
      persistInlineItem("uut", updatedItem, { maybePromptLocal: true });
    }
  };

  const handleTmdeDescriptionEdit = (tmdeId, field, value) => {
    if (!onSessionSave) return;
    if (field === "nickname") {
      const currentSession = latestSessionDataRef.current;
      let updatedItem = null;
      const nextItems = (currentSession.tmdes || []).map((item) => {
        if (!sameId(item.id, tmdeId)) return item;
        updatedItem = { ...item, nickname: value };
        return updatedItem;
      });
      if (!updatedItem) return;
      const nextSession = {
        ...currentSession,
        tmdes: nextItems,
        testPoints: applyTmdeIdentityToPoints(
          currentSession.testPoints || [],
          updatedItem,
        ),
      };
      latestSessionDataRef.current = nextSession;
      onSessionSave(nextSession);
      return;
    }
    let updatedItem = null;
    (latestSessionDataRef.current.tmdes || []).forEach((t) => {
      if (t.id !== tmdeId) return;
      updatedItem =
        field === "name"
          ? {
              ...t,
              name: value,
              // Mirror onto the instrument's description so the name is part of
              // the SHARED spec (sync diverges, re-import uses the new name).
              instrument: { ...(t.instrument || {}), description: value },
            }
          : { ...t, instrument: applyDescriptionPatch(t, field, value) };
    });
    // Propagate the master edit into every point's TMDE instance snapshot (parity
    // with handleDetailTmdeDescEdit / persistInlineItem), so an assigned TMDE's
    // name/spec updates wherever it's used — including the measurement-equation
    // variable field — instead of showing the stale pre-rename value.
    if (updatedItem) {
      persistInlineItem("tmde", updatedItem, { maybePromptLocal: true });
    }
  };

  // --- Picking an existing library instrument from the description dropdown ---
  // Populate the row from the library instrument; if the instrument carries a
  // measurement area the session doesn't have yet, create it on the fly so the
  // row drops into a (new) area subsection automatically.
  const ensureAreaForInstrument = (areas, inst, { hiddenFromSidebar = false } = {}) => {
    const areaName = (inst.measurementArea || "").trim();
    if (!areaName) return { areas, area: null };
    const existing = (areas || []).find(
      (a) => (a.name || "").toLowerCase() === areaName.toLowerCase(),
    );
    if (existing) return { areas, area: existing };
    const color =
      typeof inst.measurementAreaColor === "string" &&
      inst.measurementAreaColor.startsWith("#")
        ? inst.measurementAreaColor
        : newMeasurementAreaColor({ ...sessionData, measurementAreas: areas });
    const area = { id: uuidv4(), name: areaName, color, hiddenFromSidebar };
    return { areas: [...(areas || []), area], area };
  };

  const instrumentDefFromLibrary = (existing, inst, { track = false, localCopy = false } = {}) => {
    const pickedLocalId = ["local", "pending"].includes(inst.scope) ? inst.id : null;
    const sourceId = inst.sourceId || (inst.scope === "validated" ? inst.id : undefined);
    const shouldTrack = inst.scope !== "session" && (track || inst.scope === "pending" || Boolean(sourceId));
    return {
      ...inst,
      id: pickedLocalId || existing?.id || uuidv4(),
      manufacturer: inst.manufacturer || "",
      model: inst.model || "",
      description: inst.description || "",
      functions: inst.functions || [],
      libraryInstrumentId: shouldTrack ? inst.id : pickedLocalId || undefined,
      scope: shouldTrack ? (localCopy ? "local" : inst.scope) : inst.scope === "session" ? "session" : "local",
      sourceId: shouldTrack ? sourceId : undefined,
      validatedSnapshot:
        shouldTrack && (inst.scope === "validated" || localCopy)
          ? buildValidatedSnapshot(inst)
          : shouldTrack
            ? existing?.validatedSnapshot || inst.validatedSnapshot || null
            : null,
    };
  };

  const libraryLabel = (inst) =>
    inst.description ||
    `${inst.manufacturer || ""} ${inst.model || ""}`.trim() ||
    "Instrument";

  const applyPickedLibraryUut = (uutId, inst, options = {}) => {
    inst = instrumentForRole(inst, "uut");
    if (!onSessionSave) return;
    let updatedItem = null;
    const uuts = (sessionData.uuts || []).map(item => item.id === uutId
      ? (updatedItem = {
          ...item,
          description: inst.description || "",
          ranges: undefined,
          libraryInstrumentId: options.track ? (inst.scope === "pending" ? inst.id : inst.sourceId || inst.id) : undefined,
          instrument: instrumentDefFromLibrary(item.instrument, inst, options),
        })
      : item);
    onSessionSave({ ...sessionData, uuts });
    if (updatedItem && (!options.track || options.saveLocal))
      saveItemInstrumentToLocalLibrary("uut", updatedItem);
  };

  const applyPickedLibraryTmde = (tmdeId, inst, options = {}) => {
    if (!onSessionSave) return;
    let updatedItem = null;
    const tmdes = (sessionData.tmdes || []).map(item => item.id === tmdeId
      ? (updatedItem = {
          ...item,
          name: inst.description || "", isInstrumentBased: true,
          ranges: undefined,
          libraryInstrumentId: options.track ? (inst.scope === "pending" ? inst.id : inst.sourceId || inst.id) : undefined,
          instrument: instrumentDefFromLibrary(item.instrument, inst, options),
        })
      : item);
    onSessionSave({ ...sessionData, tmdes });
    if (updatedItem && (!options.track || options.saveLocal))
      saveItemInstrumentToLocalLibrary("tmde", updatedItem);
  };

  const promptLibraryPick = (kind, itemId, inst) => {
    // Load exactly the entry the user picked — never silently substitute a
    // diverged local copy for the shared one (or vice-versa). Picking the
    // shared (validated) entry gives the in-sync version; picking a local entry
    // gives that local version. Tracking stays available via the Sync badge.
    const isShared = inst.scope === "validated";
    const options = isShared
      ? { track: true, localCopy: false }
      : { track: inst.scope === "pending" || Boolean(inst.sourceId) };
    if (kind === "uut") applyPickedLibraryUut(itemId, inst, options);
    else applyPickedLibraryTmde(itemId, inst, options);
  };

  // --- Drag a UUT/TMDE row between table groupings ---
  // Dragging transfers the selected memberships and keeps full definitions.
  const [draggingInstrumentId, setDraggingInstrumentId] = useState(null);
  const [dragOverFunctionTarget, setDragOverFunctionTarget] = useState(null);
  const handleInstrumentDragStart = (kind, item, sourceFunctionKey = null) => (event) => {
    if (isEditingInstrumentText(event.target) || isEditingInstrumentText(document.activeElement)) { event.preventDefault(); return; }
    if (libraryMode) { onLibraryDragStart?.(event, item.id); return; }
    event.stopPropagation();
    const items = instrumentDragSelectionRef.current || selectedInstrumentEntries(latestSessionDataRef.current,
      selectedUutIds, selectedTmdeIds, kind, item, sourceFunctionKey, selectedInstrumentAreasRef.current);
    setInstrumentDragPreview(event, item.description || item.name, items.length);
    event.dataTransfer.effectAllowed = "move";
    event.dataTransfer.setData("application/x-workbench-instruments", JSON.stringify({ items, mode: "cut" }));
    event.dataTransfer.setData("text/plain", JSON.stringify({ items, mode: "cut" }));
    setDraggingInstrumentId(item.id);
  };

  const handleInstrumentDragEnd = () => {
    instrumentDragSelectionRef.current = null;
    setDraggingInstrumentId(null);
    setDragOverFunctionTarget(null);
  };
  useEffect(() => {
    const clear = () => handleInstrumentDragEnd();
    const key = event => { if (event.key === "Escape") clear(); };
    window.addEventListener("dragend", clear); window.addEventListener("drop", clear);
    window.addEventListener("blur", clear); window.addEventListener("pointerdown", clear, true);
    window.addEventListener("keydown", key);
    return () => {
      window.removeEventListener("dragend", clear); window.removeEventListener("drop", clear);
      window.removeEventListener("blur", clear); window.removeEventListener("pointerdown", clear, true);
      window.removeEventListener("keydown", key);
    };
  }, []);

  const allowInstrumentDrop = (e) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = "move";
  };
  const resolveItemAreaId = (kind, item) => {
    if (!item) return "";
    if (kind === "uut") return item.measurementAreaId || "";
    if (item.measurementAreaId) return item.measurementAreaId;
    const name = item.instrument?.measurementArea || item.measurementArea || "";
    const area = (sessionData.measurementAreas || []).find(
      (a) => name && a.name === name,
    );
    return area ? area.id : "";
  };
  const handleInstrumentDropOnArea = (kind, areaKey) => (event) => {
    const area = resolveSessionMeasurementAreas(sessionData, { kind }).find(a => a.key === areaKey);
    if (area) handleInstrumentDropOnFunction(kind, area)(event);
  };

  const handleInstrumentDragOverFunction = (kind, fn) => (event) => {
    allowInstrumentDrop(event);
    setDragOverFunctionTarget(`${kind}:${fn.key}`);
  };

  const handleInstrumentDropOnFunction = (kind, targetFunction, targetId = null) => (event) => {
    if (event.dataTransfer.types?.includes(BUDGET_COMPONENT_MIME)) {
      event.preventDefault(); event.stopPropagation();
      if (targetId == null) return;
      let component;
      try { component = JSON.parse(event.dataTransfer.getData(BUDGET_COMPONENT_MIME)); } catch { return; }
      if (!component || component.type !== "B" || (!component.isInlineManual && !component.dynamicDefinitionId)) return;
      const item = (latestSessionDataRef.current[kind === "uut" ? "uuts" : "tmdes"] || []).find(item => String(item.id) === String(targetId));
      if (!item) return;
      confirmViaNotification(setNotification, {
        title: "Associate Type B component",
        message: `Associate ${component.name || "this component"} with ${item.name || item.instrument?.model || "this instrument"}? It will be available from that instrument in other budgets.`,
        onConfirm: () => {
          const next = associateBudgetComponent(latestSessionDataRef.current, kind, targetId, component);
          persistInlineItem(kind, next[kind === "uut" ? "uuts" : "tmdes"].find(item => String(item.id) === String(targetId)));
        },
      });
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    let payload;
    try { payload = JSON.parse(event.dataTransfer.getData("application/x-workbench-instruments") || event.dataTransfer.getData("text/plain")); } catch { return; }
    setDraggingInstrumentId(null);
    setDragOverFunctionTarget(null);
    instrumentDragSelectionRef.current = null;
    if (!onSessionSave || !Array.isArray(payload?.items) || !payload.items.every(entry => entry.item?.id != null && ["uut", "tmde"].includes(entry.kind))) return;
    // Same-area drops reorder the original objects. Cutting/pasting here would
    // split multi-area memberships and could create new IDs for existing rows.
    if (payload.items.every(entry => entry.kind === kind && makeFunctionKey(entry.sourceFunctionKey) === targetFunction.key)) {
      const current = latestSessionDataRef.current;
      const next = reorderInstrumentRows(current, kind, targetFunction.key,
        payload.items.map(entry => entry.item.id), targetId, targetId == null ? 'after' : instrumentDropPosition(event));
      if (next !== current) onSessionSave(next);
      return;
    }
    const items = payload.items.filter(entry => entry.kind !== kind || makeFunctionKey(entry.sourceFunctionKey) !== targetFunction.key);
    if (!items.length) return;
    const { session: next, rows } = pasteInstrumentIntoSession(latestSessionDataRef.current, { items, mode: "cut" }, kind, targetFunction.key);
    setCollapsedFunctionKeys(previous => { const updated = new Set(previous); updated.delete(functionCollapseStateKey(kind, targetFunction)); return updated; });
    setSelectedUutIds(kind === "uut" ? rows.map(row => row.id) : []);
    setSelectedTmdeIds(kind === "tmde" ? rows.map(row => row.id) : []);
    onSessionSave(next);
  };

  const setRangeToleranceComponent = (kind, item, activeRange, typeKey, component) => {
    if (!onSessionSave) return;
    const rangeKey = rangeIdOf(activeRange);
    const cur = getItemRangeTolerance(item, rangeKey) || {};
    // Prune blank terms in the same write so an empty (or just-cleared) term is
    // excluded without a second, racy cleanup pass.
    const next = applyToleranceCaseChange(cur, typeKey, component);
    const updatedItem = applyItemRangeTolerance(item, rangeKey, next);
    persistInlineItem(kind, updatedItem);
  };

  // --- Add Measurement Area workflow ---
  // Register a function as a subsection (even before any instrument uses it) by
  // recording it in session.measurementAreaGroups. getGroupedInstrumentRows then renders
  // an empty subsection whose (+) lets the user add an instrument for it.
  const handleAddFunction = ({ name, unit }) => {
    if (!onSessionSave) return;
    const clean = String(name || "").trim();
    if (!clean) return;
    const kind = null;
    const key = makeFunctionKey(clean, unit);
    const existing = Array.isArray(sessionData.measurementAreaGroups)
      ? sessionData.measurementAreaGroups
      : [];
    if (
      existing.some(
        (fg) =>
          makeFunctionKey(fg.name, fg.unit) === key &&
          (!kind || !fg.kind || fg.kind === kind),
      )
    ) {
      return; // already present
    }
    onSessionSave({
      ...sessionData,
      measurementAreaGroups: [
        ...existing,
        { name: clean, unit: String(unit || "").trim(), color: newMeasurementAreaColor(sessionData), ...(kind ? { kind } : {}) },
      ],
    });
  };

  // Start a blank row in the chosen area. Its eventual instrument functions
  // are independent of this session-only assignment.
  const handleAddInstrumentToFunction = (kind, fn) => {
    if (!onSessionSave) return;
    const item = {
      id: uuidv4(), name: "", description: "", measurementAreaNames: [fn.name],
      ...(kind === "tmde" ? { quantity: 1, assetId: "", isInstrumentBased: false } : {}),
      instrument: { id: uuidv4(), scope: "session", manufacturer: "", model: "", description: "",
        functions: [{ name: "", unit: "", ranges: [{ id: uuidv4(), min: "", max: "", unit: "", resolution: "", tolerances: {} }] }] },
    };
    const key = kind === "uut" ? "uuts" : "tmdes";
    rememberBlankInstrument(key, item);
    const next = { ...sessionData, [key]: [...(sessionData[key] || []), item] };
    if (libraryMode) onSessionSave(next, { newLibraryRowId: item.id });
    else onSessionSave(next);
    if (libraryMode) { setSelectedTmdeIds([item.id]); onLibraryExpand?.(item.id); setLastSelectionTarget("tmde"); }
    else if (kind === "uut" ? simplifiedUut : simplifiedTmde) {
      setExpandedSpecifications(current => new Set([...current, itemStateKey(kind, item.id)]));
    }
  };

  // Remove this area and its scoped rows/points. Instruments assigned to
  // other areas retain their complete definitions.
  const handleDeleteFunction = (fn) => {
    if (!onSessionSave) return;
    const dependencies = getMeasurementAreaDependencies(sessionData, fn);
    confirmViaNotification(setNotification, {
      title: `Delete ${fn.name || "Function"}`,
      message: getMeasurementAreaDeletionConfirmationMessage(dependencies, fn),
      confirmText: "Delete",
      onConfirm: () => onSessionSave(deleteMeasurementArea(sessionData, fn)),
    });
  };

  // Inline edit of the range's measuring resolution (the Resolution column).
  const setRangeResolution = (kind, item, rangeId, value) => {
    if (!onSessionSave) return;
    const updatedItem = applyItemRangePatch(item, rangeId, { resolution: value });
    persistInlineItem(kind, updatedItem);
  };
  const setRangeResolutionUnit = (kind, item, rangeId, value) => {
    if (!onSessionSave) return;
    const updatedItem = applyItemRangePatch(item, rangeId, { resolutionUnit: value });
    persistInlineItem(kind, updatedItem);
  };
  // The distribution used when this resolution enters the uncertainty budget.
  // Stored on the range as resolutionDistribution and mirrored to
  // measuringResolutionDistribution so the budget component picks it up.
  const setRangeResolutionDistribution = (kind, item, rangeId, value) => {
    if (!onSessionSave) return;
    const updatedItem = applyItemRangePatch(item, rangeId, {
      resolutionDistribution: value,
      measuringResolutionDistribution: value,
    });
    persistInlineItem(kind, updatedItem);
  };
  const setRangeUnit = (kind, item, rangeId, value) => {
    if (!onSessionSave) return;
    const updatedItem = applyRangeUnitChange(item, rangeId, value);
    persistInlineItem(kind, updatedItem);
  };
  // --- Inline range editing: edit bounds, add, remove ---
  const persistItem = (kind, updatedItem) => {
    persistInlineItem(kind, updatedItem);
  };
  // Editing a range bound mirrors the tolerance cell's confirm-free model.
  // Clearing bounds preserves the row and its specifications; deletion is explicit.
  const handleEditRangeBound = (kind, item, rangeId, field, value) => {
    if (!onSessionSave) return;
    persistItem(kind, applyItemRangePatch(item, rangeId, { [field]: value }));
  };
  const patchRange = (kind, item, rangeId, patch) => {
    if (!onSessionSave) return;
    persistItem(kind, applyItemRangePatch(item, rangeId, patch));
  };
  const ensureInitialRange = (kind, item) => {
    if (!onSessionSave) return;
    const { item: withRange, newRangeId } = addRangeToItem(item, null);
    persistItem(kind, withRange);
    const setIdx = kind === "uut" ? setLocalRangeIndices : setTmdeRangeIndices;
    const ranges = resolveUutRangeHelper(withRange, {}, null, null).ranges || [];
    const index = ranges.findIndex((range) => sameId(range.id, newRangeId));
    setIdx((prev) => ({ ...prev, [item.id]: index >= 0 ? index : 0 }));
  };
  // Create a range from the ghost add-row once the user has entered bounds and
  // left the row (the ghost buffers until then — see GhostRangeRow). Seeds the
  // tolerance structure from the active range, writes the entered bounds/unit in
  // one transform, and makes it the active range.
  const materializeGhostRange = (
    kind,
    item,
    activeRangeId,
    { min, max, unit, isSingleValue, value },
    { openTolerance = false } = {},
  ) => {
    if (!onSessionSave) return;
    if (isSingleValue ? value === "" : min === "" && max === "") return;
    const { item: withRange, newRangeId } = addRangeToItem(item, activeRangeId);
    const patch = isSingleValue
      ? { isSingleValue: true, value, min: value, max: value, unit }
      : { min, max, unit };
    const updated = applyItemRangePatch(withRange, newRangeId, patch);
    persistItem(kind, updated);
    if (openTolerance) {
      handoffMaterializedRangeToTolerance({
        kind,
        itemId: item.id,
        newRangeId,
        setPendingToleranceRangeKey,
        setExpandedRangeKeys,
      });
    }
    const setIdx = kind === "uut" ? setLocalRangeIndices : setTmdeRangeIndices;
    const resolved = resolveUutRangeHelper(updated, {}, null, null).ranges || [];
    const newIdx = newRangeId ? resolved.findIndex((r) => sameId(r.id, newRangeId)) : -1;
    setIdx((prev) => ({ ...prev, [item.id]: newIdx >= 0 ? newIdx : 0 }));
  };
  const handleRemoveRange = (kind, item, rangeId) => {
    if (!onSessionSave) return;
    const updated = removeParentRangeFromItem(item, rangeId);
    persistItem(kind, updated);
    const setIdx = kind === "uut" ? setLocalRangeIndices : setTmdeRangeIndices;
    setIdx((prev) => {
      const next = { ...prev };
      delete next[item.id];
      return next;
    });
  };
  const handleAddBlankRange = (
    kind,
    item,
    activeRangeId,
    { focusNew = false } = {},
  ) => {
    if (!onSessionSave) return;
    const currentSession = latestSessionDataRef.current;
    const listKey = kind === "uut" ? "uuts" : "tmdes";
    const currentItem = (currentSession[listKey] || []).find(
      (candidate) => String(candidate.id) === String(item.id),
    ) || item;
    const { item: updated, newRangeId } = addRangeToItem(
      currentItem,
      activeRangeId,
    );
    persistItem(kind, updated);
    if (focusNew && newRangeId) {
      setExpandedRangeKeys(previous => new Set(previous).add(itemStateKey(kind, item.id)));
      setPendingRangeEditKey(`${itemStateKey(kind, item.id)}:${newRangeId}`);
    }
  };
  const handleDeleteSelectedRanges = (selection = selectedRangeIds, qualifierDepth = 0) => {
    if (!onSessionSave) return;
    const next = { ...latestSessionDataRef.current };
    for (const kind of ["uut", "tmde"]) {
      const list = kind === "uut" ? "uuts" : "tmdes";
      next[list] = (next[list] || []).map(item => {
        const ids = selection[itemStateKey(kind, item.id)];
        return ids?.length ? (qualifierDepth ? cutQualifierRows(item, ids, qualifierDepth) : removeSelectedRangesFromItem(item, ids)) : item;
      });
    }
    latestSessionDataRef.current = next;
    onSessionSave(next);
    setSelectedRangeIds({});
  };

  // Inline edit of the spec-band distribution from the Distribution column —
  // writes back to the same instrument range spec the tolerance popover edits.
  const sortAndPersistRangeGroup = (key) => {
    if (!onSessionSave || !key) return;
    const [kind, itemId] = String(key).split(":");
    const listKey = kind === "uut" ? "uuts" : "tmdes";
    const item = (sessionData[listKey] || []).find(
      (candidate) => String(candidate.id) === String(itemId),
    );
    if (!item) return;
    const sorted = sortRangesInItem(item);
    if (sorted !== item) persistItem(kind, sorted);
  };

  const toggleShowAllRanges = (kind, stateId, itemId = stateId) => {
    const key = itemStateKey(kind, stateId);
    const isExpanded = expandedRangeKeys.has(key);
    if (isExpanded) {
      sortAndPersistRangeGroup(itemStateKey(kind, itemId));
    }
    setRangeEditingKeys((previous) => {
      const next = new Set(previous);
      if (isExpanded) next.delete(key);
      else next.add(key);
      return next;
    });
    setExpandedRangeKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const isShowingAllRanges = (kind, itemId) =>
    expandedRangeKeys.has(itemStateKey(kind, itemId));

  const setRangeBandDistribution = (kind, item, rangeId, value) => {
    if (!onSessionSave) return;
    const cur = getItemRangeTolerance(item, rangeId) || {};
    const next = applyBandDistribution(cur, value);
    const updatedItem = applyItemRangeTolerance(item, rangeId, next);
    persistInlineItem(kind, updatedItem);
  };

  // ----- Function subsections (the table's grouping axis) -----
  // A function's color/name live in session.measurementAreaGroups, the same source the
  // sidebar reads, so a recolor/rename here is reflected in the sidebar tree.
  const upsertFunctionGroup = (fnKey, patch) => {
    const existing = Array.isArray(sessionData.measurementAreaGroups)
      ? sessionData.measurementAreaGroups
      : [];
    const patchKind = patch.kind || null;
    let found = false;
    const next = existing.map((fg) => {
      if (
        makeFunctionKey(fg.name, fg.unit) === fnKey &&
        (!patchKind || !fg.kind || fg.kind === patchKind)
      ) {
        found = true;
        return { ...fg, ...patch };
      }
      return fg;
    });
    if (!found) next.push(patch);
    return next;
  };

  const handleFunctionColorChange = (fn, color) => {
    if (onSessionSave) onSessionSave(setMeasurementAreaColor(latestSessionDataRef.current, fn, color));
  };

  // Rename organization across tables and sidebar without changing specifications.
  const handleFunctionRename = (fn, rawName) => {
    const name = String(rawName || "").trim();
    if (onSessionSave && name && name !== fn.name)
      onSessionSave(renameMeasurementArea(sessionData, fn, name));
  };

  const renderFunctionColorSwatch = (fn) => {
    const color =
      typeof fn.color === "string" && fn.color.startsWith("#")
        ? fn.color
        : "#888888";
    const dotStyle = {
      display: "inline-block",
      width: "12px",
      height: "12px",
      borderRadius: "3px",
      marginRight: "8px",
      verticalAlign: "middle",
      backgroundColor: measurementAreaAccent(fn.color) || "#888888",
    };
    if (!onSessionSave) return <span style={dotStyle} />;
    return (
      <label
        title="Change measurement area color"
        onClick={(e) => e.stopPropagation()}
        style={{
          ...dotStyle,
          position: "relative",
          cursor: "pointer",
          border: "1px solid rgba(127,127,127,0.5)",
          overflow: "hidden",
          pointerEvents: "auto",
        }}
      >
        <input
          type="color"
          value={color}
          aria-label={`Color for ${fn.name} measurement area`}
          onInput={(e) => handleFunctionColorChange(fn, e.target.value)}
          onChange={(e) => handleFunctionColorChange(fn, e.target.value)}
          style={{
            position: "absolute",
            top: 0,
            left: 0,
            width: "100%",
            height: "100%",
            opacity: 0,
            cursor: "pointer",
            padding: 0,
            border: "none",
          }}
        />
      </label>
    );
  };

  const renderFunctionNameEditor = (fn) => {
    if (!onSessionSave) {
      return <span style={{ color: measurementAreaAccent(fn.color) }}>{fn.name}</span>;
    }
    return (
      <span
        className="inline-area-header-input function-header-name"
        contentEditable
        suppressContentEditableWarning
        tabIndex={0}
        onMouseDown={(e) => e.stopPropagation()}
        onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            e.currentTarget.blur();
          }
          if (e.key === "Escape") {
            e.currentTarget.textContent = fn.name;
            e.currentTarget.blur();
          }
        }}
        onBlur={(e) => handleFunctionRename(fn, e.currentTarget.textContent)}
        title="Edit measurement area name"
        aria-label="Measurement area subsection name"
        role="textbox"
        style={{ color: measurementAreaAccent(fn.color) }}
      >
        {fn.name}
      </span>
    );
  };

  const renderFunctionUnitChip = (fn) => {
    const unitLabels = getUniqueUnitDisplayLabels(fn.activeUnits || []);
    return unitLabels.length > 0 ? (
      <span className="function-header-unit-chip">
        {unitLabels.join(", ")}
      </span>
    ) : null;
  };

  // Per-area (+) starts a blank row with an explicit area assignment.
  // Styled to match the column-header range add/delete controls for a cohesive,
  // tidy look across every table.
  const renderFunctionAddButton = (kind, fn) => {
    if (!onSessionSave) return null;
    return (
      <button
        type="button"
        className="btn-add-item btn-add-column function-header-action-btn"
        data-tour={`${kind}-add-instrument`}
        title={`Add ${kind === "uut" ? "UUT" : "TMDE"} to this measurement area`}
        aria-label={`Add ${kind === "uut" ? "UUT" : "TMDE"} to this measurement area`}
        onClick={(e) => {
          e.stopPropagation();
          handleAddInstrumentToFunction(kind, fn);
        }}
      >
        <FontAwesomeIcon icon={faPlus} />
        <FontAwesomeIcon icon={faTools} />
      </button>
    );
  };

  const renderInstrumentDeleteButton = (kind, item, measurementArea, inline = false) => {
    if (!onSessionSave || (libraryMode && !inline)) return null;
    if (libraryMode && !canDemoteSharedInstruments && ["shared", "validated"].includes(item.instrument?.scope)) return null;
    const label = "Delete Instrument";
    const button = (
      <SymbolButton
        type="button"
        className="range-header-action-btn range-header-action-btn--delete instrument-row-delete"
        title={label}
        aria-label={label}
        onClick={(event) => {
          event.stopPropagation();
          if (kind === "uut") onDeleteUut?.([item.id]);
          else onDeleteTmdeDefinition?.([item.id]);
        }}
       />
    );
    return inline ? button : <InstrumentDeleteAction instrumentId={item.id} measurementArea={measurementArea}>{button}</InstrumentDeleteAction>;
  };

  // Per-subsection delete (only acts on an unused function).
  const renderFunctionDeleteButton = (fn) => {
    if (!onSessionSave) return null;
    return (
      <SymbolButton
        type="button"
        className="range-header-action-btn range-header-action-btn--delete function-header-action-btn"
        title="Delete Measurement Area"
        aria-label="Delete Measurement Area"
        onClick={(e) => {
          e.stopPropagation();
          handleDeleteFunction(fn);
        }}
       />
    );
  };

  const toggleFunctionCollapse = (kind, fn) => {
    setCollapsedFunctionKeys((prev) => {
      const next = new Set(prev);
      const key = functionCollapseStateKey(kind, fn);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const renderFunctionCollapseButton = (kind, fn) => {
    if (!fn.instrumentCount) return null;
    const collapsed = isFunctionGroupCollapsed(collapsedFunctionKeys, kind, fn);
    return (
      <button
        type="button"
        className="function-header-collapse-btn"
        title={collapsed ? "Expand measurement area instruments" : "Collapse measurement area instruments"}
        aria-label={collapsed ? "Expand measurement area instruments" : "Collapse measurement area instruments"}
        aria-expanded={!collapsed}
        onClick={(e) => {
          e.stopPropagation();
          toggleFunctionCollapse(kind, fn);
        }}
      >
        <FontAwesomeIcon icon={collapsed ? faChevronRight : faChevronDown} size="xs" />
      </button>
    );
  };

  const renderFunctionHeaderRow = (kind, fn, colSpan) => (
    <tr
      key={`${kind}-fn-${fn.key}`}
      className={`instrument-area-section-row${
        dragOverFunctionTarget === `${kind}:${fn.key}`
          ? " is-function-drop-target"
          : ""
      }`}
      data-measurement-area={fn.key}
      tabIndex={0}
      data-area-selected={selectedInstrumentArea === `${kind}:${fn.key}`}
      onClick={event => {
        if (event.target.closest('button, input, [contenteditable="true"]')) return;
        selectInstrumentArea(event, kind, fn);
      }}
      onContextMenuCapture={(e) => openAreaRowMenu(e, kind, fn)}
      style={functionRowStyle(fn.key)}
      onDragOver={handleInstrumentDragOverFunction(kind, fn)}
      onDragLeave={() => setDragOverFunctionTarget(null)}
      onDrop={handleInstrumentDropOnFunction(kind, fn)}
    >
      <td colSpan={colSpan}>
        <div className="function-header-row">
          <div className="function-header-leading">
            {renderFunctionCollapseButton(kind, fn)}
          </div>
          <div className="function-header-identity">
            {renderFunctionColorSwatch(fn)}
            {renderFunctionNameEditor(fn)}
            {renderFunctionUnitChip(fn)}
          </div>
          <div className="function-header-actions">
            {renderFunctionDeleteButton(fn)}
            {renderFunctionAddButton(kind, fn)}
          </div>
        </div>
        {showFirstInstrumentHint(sessionData, kind, fn.key, (kind === "uut" ? groupedUutRows : groupedTmdeRows).filter(row => row.type === "function").map(row => row.fn.key)) && (
          <div className="instrument-first-hint">Click <FontAwesomeIcon icon={faPlus} /> <FontAwesomeIcon icon={faTools} /> to add an instrument <span aria-hidden="true">↑</span></div>
        )}
      </td>
    </tr>
  );

  // --- SELECTION STATE ---
  // Use global UUT selection for sync with sidebar Quick Add
  const selectedUutIds = currentUutSelection || [];
  const internalUutSelectionRef = useRef(currentUutSelection);
  const setSelectedUutIds = useCallback((update) => {
    setCurrentUutSelection?.(previous => {
      const next = typeof update === "function" ? update(previous) : update;
      internalUutSelectionRef.current = next;
      return next;
    });
  }, [setCurrentUutSelection]);
  const [localTmdeSelection, setLocalTmdeSelection] = useState([]);
  const selectedTmdeIds = currentTmdeSelection ?? localTmdeSelection;
  const setSelectedTmdeIds = setCurrentTmdeSelection || setLocalTmdeSelection;
  useEffect(() => {
    // Sidebar selection replaces the table selection; table Ctrl/Shift selection
    // intentionally supports a mixed batch of UUTs and TMDEs.
    if (selectedUutIds !== internalUutSelectionRef.current && selectedUutIds.length) {
      setSelectedTmdeIds(current => current.length ? [] : current);
    }
    internalUutSelectionRef.current = selectedUutIds;
  }, [selectedUutIds]);

  // Ctrl/Cmd-click range selection is scoped to the active instrument. The
  // key uses the same identity as the expanded row group so a Delete action
  // cannot accidentally target a range from a different UUT/TMDE row.
  const [selectedRangeIds, setSelectedRangeIds] = useState({});
  useEffect(() => {
    if (libraryMode && !selectedTmdeIds.length) {
      setSelectedRangeIds(previous => Object.keys(previous).length ? {} : previous);
    }
  }, [libraryMode, selectedTmdeIds]);
  const rangeSelectionAnchorRef = useRef(null);
  const clipboardDepthRef = useRef(0);
  const [lastSelectionTarget, setLastSelectionTarget] = useState(null);
  const uutSelectionAnchorRef = useRef(null);
  const tmdeSelectionAnchorRef = useRef(null);

  useEffect(() => {
    if (!keyboardShortcutsEnabled) return undefined;
    const clearSelection = (event) => {
      if (event.key !== "Escape" || event.defaultPrevented || hasExpandedSpecifications || event.target.closest?.('.floating-window-content, [role="dialog"], .inline-unit-menu, .context-menu')) return;
      if (libraryMode) {
        if (document.querySelector('[role="alertdialog"]')) return;
        document.activeElement?.blur?.();
      }
      setSelectedUutIds([]);
      setSelectedTmdeIds([]);
      setSelectedRangeIds({});
      setLastSelectionTarget(null);
      uutSelectionAnchorRef.current = null;
      tmdeSelectionAnchorRef.current = null;
    };
    window.addEventListener("keydown", clearSelection, true);
    return () => window.removeEventListener("keydown", clearSelection, true);
  }, [keyboardShortcutsEnabled, setSelectedUutIds, libraryMode, hasExpandedSpecifications]);

  // Keep the current selection through Add and through a delete confirmation.
  // Prune it only after the backing session rows have actually disappeared.
  useEffect(() => {
    const validUutIds = new Set((sessionData.uuts || []).map((item) => String(item.id)));
    const validTmdeIds = new Set((sessionData.tmdes || []).map((item) => String(item.id)));
    setSelectedUutIds((current) => {
      const next = current.filter((id) => validUutIds.has(String(id)));
      return next.length === current.length ? current : next;
    });
    setSelectedTmdeIds((current) => {
      const next = current.filter((id) => validTmdeIds.has(String(id)));
      return next.length === current.length ? current : next;
    });
  }, [sessionData.uuts, sessionData.tmdes, setSelectedUutIds]);

  const [localRangeIndices, setLocalRangeIndices] = useState({});
  const [tmdeRangeIndices, setTmdeRangeIndices] = useState({});
  const [expandedRangeKeys, setExpandedRangeKeys] = useState(() => new Set());
  const [rangeEditingKeys, setRangeEditingKeys] = useState(() => new Set());
  const [pendingToleranceRangeKey, setPendingToleranceRangeKey] = useState(null);
  const [pendingResolutionRangeKey, setPendingResolutionRangeKey] = useState(null);
  const [pendingRangeEditKey, setPendingRangeEditKey] = useState(null);
  const [pendingQualifierEditKey, setPendingQualifierEditKey] = useState(null);
  const rangeClickGroupRef = useRef(null);
  // Click-away collapse: an expanded range column stays open only while the
  // user is interacting with that same instrument's range cells. Clicking a
  // different column, clicking elsewhere, or pressing Escape snaps it shut.
  useEffect(() => {
    if (expandedRangeKeys.size === 0 || !keyboardShortcutsEnabled) return undefined;
    const onMouseDownCapture = (e) => {
      rangeClickGroupRef.current = isInstrumentScrollTarget(e.target) ? { scrolling: true } : getRangeColumnClickContext(e.target);
    };
    const onDown = (e) => {
      if (libraryMode && e.target?.closest?.('[data-library-toggle]')) return;
      if (document.querySelector(".custom-unit-dialog")) return;
      // Resizing is a layout action, not a click-away from the active editor.
      if (isInstrumentScrollTarget(e.target) || rangeClickGroupRef.current?.scrolling) return;
      if (e.target?.closest?.(".instrument-size-control, .instrument-column-insert-button")) return;
      // UnitSelect renders its options in a body-level portal. Selecting an
      // option is still an interaction with this range group, not a click-away
      // that should collapse the expanded table.
      if (e.target?.closest?.(INLINE_EDITOR_PORTAL_SELECTOR)) return;
      // Clicking a non-focusable area (a plain cell/background) does NOT blur a
      // focused inline editor, so its onBlur commit — new range, tolerance edit,
      // cleared bounds — would never run before the list collapses. Force the
      // focused editor to blur first so its commit lands.
      const liveClickContext = getRangeColumnClickContext(e.target);
      const clickContext = liveClickContext.key
        ? liveClickContext
        : rangeClickGroupRef.current;
      const clickedRangeKey = clickContext?.key || null;
      const clickedInsideRangeColumn =
        Boolean(clickedRangeKey) && clickContext?.inRangeColumn;
      const clickedInsideRangeGroup = Boolean(clickedRangeKey);
      if (!clickedInsideRangeGroup) {
        const ae = document.activeElement;
        if (ae && typeof ae.blur === "function" && ae.closest?.("[data-range-group]")) {
          ae.blur();
        }
      }
      // A lateral click is an editor handoff within this instrument. Keep its
      // physical range rows mounted so the newly clicked column can open on
      // that same first click, while hiding Range-only add/delete controls.
      if (clickedInsideRangeGroup && !clickedInsideRangeColumn) {
        setRangeEditingKeys((prev) => {
          if (!prev.has(clickedRangeKey)) return prev;
          const next = new Set(prev);
          next.delete(clickedRangeKey);
          return next;
        });
      }
      const keysToCollapse = [];
      expandedRangeKeys.forEach((key) => {
        const inside = clickedInsideRangeGroup && clickedRangeKey === key;
        if (!inside) keysToCollapse.push(key);
      });
      if (keysToCollapse.length === 0) return;
      setExpandedRangeKeys((prev) => {
        const next = new Set(prev);
        keysToCollapse.forEach((key) => next.delete(key));
        return next;
      });
      setRangeEditingKeys((prev) => {
        const next = new Set(prev);
        keysToCollapse.forEach((key) => next.delete(key));
        return next;
      });
    };
    const onKeyDown = (e) => {
      if (e.key !== "Escape") return;
      document.activeElement?.blur?.();
      setExpandedRangeKeys(new Set());
      setRangeEditingKeys(new Set());
    };
    // Listen on "click" (fires after mousedown -> blur -> mouseup) so any
    // in-progress editor commits its onBlur BEFORE the list collapses and
    // unmounts it. A mousedown listener would collapse first and swallow the
    // pending commit (lost new range / tolerance / cleared bounds).
    document.addEventListener("mousedown", onMouseDownCapture, true);
    document.addEventListener("click", onDown, true);
    document.addEventListener("keydown", onKeyDown, true);
    return () => {
      document.removeEventListener("mousedown", onMouseDownCapture, true);
      document.removeEventListener("click", onDown, true);
      document.removeEventListener("keydown", onKeyDown, true);
    };
  }, [expandedRangeKeys, keyboardShortcutsEnabled, libraryMode]);
  const [pinnedInlineUutIds, setPinnedInlineUutIds] = useState([]);
  const [pinnedInlineTmdeIds, setPinnedInlineTmdeIds] = useState([]);

  const getSelectedRangeTarget = (kind) => {
    const ids = kind === "uut" ? selectedUutIds : selectedTmdeIds;
    if (!ids.length) return null;

    const items = kind === "uut" ? sessionData.uuts || [] : sessionData.tmdes || [];
    const item = items.find((candidate) => candidate.id === ids[0]);
    if (!item) return null;

    const rangeIndices = kind === "uut" ? localRangeIndices : tmdeRangeIndices;
    const { ranges, activeRange } = resolveUutRangeHelper(
      item,
      rangeIndices,
      null,
      null,
    );
    return { item, ranges, activeRange };
  };

  // Activate a single range row in the expanded "view all ranges" view. Unlike a
  // normal instrument-row click (which toggles selection), this ALWAYS selects
  // the instrument and marks the clicked range as active, so the Range/Tolerance
  // column-header +/- buttons reliably target that specific range (e.g. adding a
  // tolerance term to a freshly-added range). Wired as onMouseDownCapture so it
  // fires before inner controls' own mousedown — clicking a tolerance component
  // on another range makes THAT range active too.
  const activateRangeRow = (kind, itemId, index) => {
    onInstrumentSelection();
    if (kind === "uut") {
      setSelectedTmdeIds([]);
      setSelectedUutIds([itemId]);
    } else {
      setSelectedUutIds([]);
      setSelectedTmdeIds([itemId]);
    }
    const setIdx = kind === "uut" ? setLocalRangeIndices : setTmdeRangeIndices;
    setIdx((prev) => ({ ...prev, [itemId]: index }));
  };
  const selectRangeRow = (event, kind, item, index, rangeId, stateItemId = item.id) => {
    // React portal events still capture through their source row. Editing a
    // floating unit equation must not replace the current row selection.
    if (event.target.closest(INLINE_EDITOR_PORTAL_SELECTOR)) return;
    if (libraryMode && event.target.closest('.instrument-library-notes')) return;
    onInstrumentSelection();
    if (event.button !== undefined && event.button !== 0) return;
    if (libraryMode && event.target.closest('.inline-tolerance-editor, .inline-resolution-editor, .inline-range-editor.is-editing, .dynamic-budget-editor')) return;
    if (libraryMode && kind === "tmde" && event.target.closest('.cell-description, .cell-sync, .cell-library-notes')) {
      // Keep whole-instrument selection for identity/sync cells and preserve
      // the batch when dragging a description. Specification cells use the
      // same row/span selection as the workspace tables, including qualifiers.
      if (event.ctrlKey || event.metaKey || event.shiftKey) handleTmdeClick(event, item.id, true);
      else if (!selectedTmdeIds.includes(item.id)) {
        setSelectedTmdeIds([item.id]);
      }
      setSelectedRangeIds({});
      setLastSelectionTarget("tmde");
      setTmdeRangeIndices(previous => Number.isInteger(index) ? { ...previous, [item.id]: index, [stateItemId]: index } : previous);
      return;
    }
    setSelectedInstrumentArea(null);
    if (event.target.closest('input, select, textarea, .inline-unit-select, .range-row-add, .range-row-delete, .range-qualifier-add, .instrument-row-tools button, .instrument-order-controls')) return;
    pasteDestinationRef.current = { kind, areaKey: pasteAreaFromEvent(event, item), targetId: item.id };
    selectedInstrumentAreasRef.current[`${kind}:${item.id}`] = pasteAreaFromEvent(event, item);
    clipboardDepthRef.current = Number(event.target.closest("[data-qualifier-cell]")?.dataset.qualifierCell || 0);
    const next = instrumentRowSelectionFromEvent(event, selectedRangeIds, lastSelectionTarget === "range" ? "range" : "instrument", rangeSelectionAnchorRef.current);
    rangeSelectionAnchorRef.current = { table: event.currentTarget.closest("table"), index: next.anchor };
    setSelectedRangeIds(next.ranges);
    setLastSelectionTarget(next.mode === "range" ? "range" : kind);
    setSelectedUutIds((sessionData.uuts || []).filter(row => next.ranges[itemStateKey("uut", row.id)]?.length).map(row => row.id));
    setSelectedTmdeIds((sessionData.tmdes || []).filter(row => next.ranges[itemStateKey("tmde", row.id)]?.length).map(row => row.id));
    setLocalRangeIndices(previous => kind === "uut" && Number.isInteger(index) ? { ...previous, [item.id]: index, [stateItemId]: index } : previous);
    setTmdeRangeIndices(previous => kind === "tmde" && Number.isInteger(index) ? { ...previous, [item.id]: index, [stateItemId]: index } : previous);
    if (event.ctrlKey || event.metaKey || event.shiftKey) { event.preventDefault(); event.stopPropagation(); }
  };
  const openRangeTolerance = (kind, item, range) => {
    const rangeKey = rangeIdOf(range);
    if (!rangeKey) return;
    setPendingToleranceRangeKey(
      `${itemStateKey(kind, item.id)}:${rangeKey}`,
    );
  };
  const requestRangeEditAfterExpand = (kind, item, range) => {
    const rangeKey = rangeIdOf(range);
    if (!rangeKey) return;
    setPendingRangeEditKey(`${itemStateKey(kind, item.id)}:${rangeKey}`);
  };

  // Per-range <td> cells for the expanded "view all ranges" rows. In expanded
  // mode each range is its OWN real table row (see the showAllRanges branches
  // below), so these cells line up column-for-column instead of drifting like
  // the old per-cell `.range-stack` columns did. Only ever used in onSessionSave
  // mode. Explicit add/delete controls remain independent of the range inputs.
  // `kind` is "uut" | "tmde".
  const saveInstrumentSources = (kind, item, transform) => {
    const current = latestSessionDataRef.current[kind === "uut" ? "uuts" : "tmdes"]?.find(entry => sameId(entry.id, item.id)) || item;
    persistInlineItem(kind, withInstrumentUncertaintySources(current, transform(instrumentUncertaintySources(current))));
  };
  const addInstrumentSource = (role, item, kind, range) => saveInstrumentSources(role, item, sources => [...sources, {
    id: uuidv4(), name: "", kind, tolerance: {},
    ...(kind !== "parametric" ? { dynamicDefinition: createDynamicDefinition(kind, range, range) } : {}),
  }]);
  // Additional uncertainties sit under the ranges of either instrument role.
  const renderInstrumentSources = (kind, item, { rowKey, functionKey, activeRange, isSelected }) => {
    const sources = instrumentUncertaintySources(item);
    const selectionKey = itemStateKey(kind, item.id);
    const { qualifierEnabled } = kind === "uut" ? uutTableColumns : tmdeTableColumns;
    return sources.map((source, sourceIndex) => {
      const rowId = uncertaintyRowId(source.id);
      const isRowSelected = selectedRangeIds[selectionKey]?.includes(rowId);
      return <InstrumentUncertaintyRow readOnly={libraryReviewMode} key={source.id} source={source} sourceIndex={sourceIndex} sourceCount={sources.length}
        qualifierEnabled={qualifierEnabled} includeDistribution={kind === "tmde"}
        onAddSecondary={type => addInstrumentSource(kind, item, type, activeRange)}
        showRowActions={lastSelectionTarget === "range" && isRowSelected}
        selected={isRowSelected ?? isSelected}
        rowProps={{
          "data-instrument-id": item.id,
          "data-selection-key": selectionKey,
          "data-range-group": itemStateKey(kind, rowKey),
          "data-measurement-area": functionKey,
          onMouseDownCapture: event => selectRangeRow(event, kind, item, null, rowId, rowKey),
          onClickCapture: event => { if (event.ctrlKey || event.metaKey || event.shiftKey) { event.preventDefault(); event.stopPropagation(); } },
          onContextMenu: event => libraryReviewMode ? openInstrumentRowMenu(event, kind, item) : openUncertaintyRowMenu(event, kind, item, source),
        }}
        style={functionRowStyle(functionKey)}
        activeRange={activeRange}
        onChange={updated => saveInstrumentSources(kind, item, values => values.map(value => value.id === source.id ? updated : value))}
        onRemove={() => saveInstrumentSources(kind, item, values => values.filter(value => value.id !== source.id))}
        renderCustomAfter={anchor => customColumnsAfter(kind, customColumnsFor(kind), anchor, qualifierEnabled).map(column => <td key={column.key} data-custom-column={`custom:${column.key}`} />)}
      />;
    });
  };
  const renderRangeRowCells = (
    kind,
    item,
    range,
    {
      includeDistribution,
      canDeleteRange = true,
      rangeIndex = 0,
      totalRanges = 1,
      nextRange = null,
      stateId = item.id,
      renderCustomAfter = () => null,
    } = {},
  ) => {
    const setRangeIdx = kind === "uut" ? setLocalRangeIndices : setTmdeRangeIndices;
    const rangeKey = rangeIdOf(range);
    const rangeView = getRangeView(item);
    const tolerance = rangeView.tolerances.get(String(rangeKey)) || getItemRangeTolerance(item, rangeKey) || range;
    const rangeGroupKey = itemStateKey(kind, stateId);
    // Whole-instrument selection also includes range IDs for copy/delete, but
    // range controls belong only to an explicitly selected range.
    const showRangeActions = lastSelectionTarget === "range" && (selectedRangeIds[itemStateKey(kind, item.id)] || []).some(id => sameId(id, rangeKey));

    const qualifierEnabled = (kind === "uut" ? uutTableColumns : tmdeTableColumns).qualifierEnabled;
    const splitQualifierCells = customColumnsFor(kind).some(column => column.insertAfter === "range" || column.insertAfter?.startsWith("qualifier"));
    const span = libraryReviewMode && !rangeView.rows.length ? 1 : rangeView.rowSpan(range);
    const updateQualifier = (action, patch, depth = 1) => {
      const current = (latestSessionDataRef.current[kind === "uut" ? "uuts" : "tmdes"] || []).find(entry => sameId(entry.id, item.id)) || item;
      const exists = getInstrumentRangeRows(current).some(row => sameId(rangeIdOf(row), rangeKey));
      const materialized = exists ? current : applyItemRangePatch(current, rangeKey, {});
      const targetId = exists ? rangeKey : rangeIdOf(getInstrumentRangeRows(materialized).at(-1));
      const result = editQualifierRange(materialized, targetId, action, patch, depth);
      persistInlineItem(kind, result.item);
      if (action === "enable" || action === "add") setPendingQualifierEditKey(`${kind}:${item.id}:${result.newRangeId}:${depth}`);
    };
    return (
      <>
        {span > 0 && <td
          rowSpan={span}
          colSpan={range.qualifier || splitQualifierCells ? 1 : 1 + Number(qualifierEnabled)}
          data-range-cell="true"
          className="cell-value"
          onContextMenu={(event) =>
            openRangeRowMenu(event, kind, item, range, rangeIndex, totalRanges)
          }
        >
          <div
            className={`range-row-cell${showRangeActions ? "" : " range-row-cell--without-actions"}${hasBlankRange([range]) ? " range-row-cell--blank" : ""}`}
          >
            <RangeCell readOnly={libraryReviewMode}
              ranges={[range]}
              closeKey={Boolean(range.qualifier)}
              activeIndex={0}
              activeRange={range}
              editable
              onEditingChange={(editing) => {
                if (!editing) return;
                setExpandedRangeKeys(previous => previous.has(rangeGroupKey) ? previous : new Set(previous).add(rangeGroupKey));
                setRangeEditingKeys((previous) => {
                  if (previous.has(rangeGroupKey)) return previous;
                  return new Set(previous).add(rangeGroupKey);
                });
              }}
              onSelect={(idx) => setRangeIdx((prev) => ({ ...prev, [item.id]: idx }))}
              onEditBound={(field, value) =>
                handleEditRangeBound(kind, item, rangeKey, field, value)
              }
              onEditUnit={(value) => setRangeUnit(kind, item, rangeKey, value)}
              onPatchRange={(patch) => patchRange(kind, item, rangeKey, patch)}
              onClearRange={() => handleRemoveRange(kind, item, rangeKey)}
              onOpenTolerance={() => openRangeTolerance(kind, item, range)}
              onAdvanceRange={() => handleAddBlankRange(kind, item, rangeKey, { focusNew: true })}
              openRequested={
                pendingRangeEditKey === `${itemStateKey(kind, item.id)}:${rangeKey}`
              }
              onRequestEditAfterExpand={() =>
                setPendingRangeEditKey(
                  `${itemStateKey(kind, item.id)}:${rangeKey}`,
                )
              }
              onOpenRequestHandled={() => setPendingRangeEditKey(null)}
              actionsVisible={showRangeActions}
            >
              <RangeRowControls
                onQualify={range.qualifier ? undefined : () => updateQualifier("enable")}
                onAdd={() => handleAddBlankRange(kind, item, rangeKey)}
                onRemove={() => handleRemoveRange(kind, item, rangeKey)}
                canRemove={canDeleteRange}
              />
            </RangeCell>
          </div>
        </td>}
        {renderCustomAfter("range")}
        {Array.from({ length: Number(qualifierEnabled) }, (_, index) => {
          const depth = index + 1;
          const qualifier = qualifierAt(range, depth);
          const columnKey = depth === 1 ? "qualifier" : `qualifier${depth}`;
          const custom = renderCustomAfter(columnKey);
          if (!qualifier) return splitQualifierCells ? <React.Fragment key={depth}><td data-qualifier-empty={depth} />{custom}</React.Fragment> : null;
          const rowSpan = rangeView.rowSpan(range, depth);
          if (!rowSpan) return <React.Fragment key={depth}>{custom}</React.Fragment>;
          const actionsSelected = rangeView.rows.slice(rangeIndex, rangeIndex + rowSpan)
            .some(row => (selectedRangeIds[itemStateKey(kind, item.id)] || []).some(id => sameId(id, rangeIdOf(row))));
          return <React.Fragment key={depth}><td rowSpan={rowSpan} colSpan={qualifier.qualifier || splitQualifierCells ? 1 : Number(qualifierEnabled) - depth + 1} data-range-cell="true" data-qualifier-cell={depth} data-actions-selected={actionsSelected || undefined} className="cell-value qualifier-range-cell" onContextMenu={event => openRangeRowMenu(event, kind, item, range, rangeIndex)}>
            <div className="range-row-cell">
              <RangeCell ranges={[qualifier]} activeIndex={0} activeRange={{ ...qualifier, id: `${rangeKey}:qualifier:${depth}` }} editable readOnly={libraryReviewMode} textMode
                closeKey={Boolean(qualifier.qualifier)}
                onEditBound={(field, value) => updateQualifier("patch", { [field]: value }, depth)}
                onEditUnit={unit => updateQualifier("patch", { unit }, depth)}
                onPatchRange={patch => updateQualifier("patch", patch, depth)}
                openRequested={pendingQualifierEditKey === `${kind}:${item.id}:${rangeKey}:${depth}`}
                onOpenRequestHandled={() => setPendingQualifierEditKey(null)}
                onAdvanceRange={() => updateQualifier("add", {}, depth)} />
              {!libraryReviewMode && <span className="range-row-controls">
                {!qualifier.qualifier && <button type="button" className="range-qualifier-add" aria-label="Add nested qualifier" title="Add qualifier" onMouseDown={event => event.stopPropagation()} onClick={event => { event.stopPropagation(); updateQualifier("enable", {}, depth + 1); }}>+ Qual</button>}
                <SymbolButton add type="button" className="range-row-add" title="Add qualifier range" aria-label="Add qualifier range" onClick={event => { event.stopPropagation(); updateQualifier("add", {}, depth); }} />
                <SymbolButton type="button" className="range-row-delete" title="Delete qualifier range" aria-label="Delete qualifier range" onClick={event => { event.stopPropagation(); updateQualifier("remove", {}, depth); }} />
              </span>}
            </div>
          </td>{custom}</React.Fragment>;
        })}

        <td
          data-range-tolerance-key={`${itemStateKey(kind, item.id)}:${rangeKey}`}
          className="cell-tolerance"
          title={getSpecRows(tolerance, range.unit)[0]}
        >
          <InlineToleranceCell biasRole={kind} readOnly={libraryReviewMode}
            onAddSecondary={type => addInstrumentSource(kind, item, type, range)}
            tolerance={tolerance}
            activeRange={range}
            editable
            showMeasurementStatus={kind === "uut"}
            openRequested={
              pendingToleranceRangeKey === `${itemStateKey(kind, item.id)}:${rangeKey}`
            }
            onOpenRequest={() =>
              setPendingToleranceRangeKey(
                `${itemStateKey(kind, item.id)}:${rangeKey}`,
              )
            }
            onOpenRequestHandled={() => setPendingToleranceRangeKey(null)}
            onCommit={(nextTypeKey, component) =>
              setRangeToleranceComponent(kind, item, range, nextTypeKey, component)
            }
          />
        </td>
        {renderCustomAfter("tolerance")}

        {includeDistribution && (
          <>
            <td className="cell-distribution" title="Spec band distribution">
              <InlineDistributionCell
                editable={!libraryReviewMode}
                divisor={getBandDistDivisor(tolerance)}
                onChange={(value) =>
                  setRangeBandDistribution(kind, item, rangeKey, value)
                }
              />
            </td>
            {renderCustomAfter("distribution")}
          </>
        )}

        <td
          className="cell-value"
          title={formatResolutionLabel(range)}
        >
          <ResolutionCellInput editable={!libraryReviewMode}
            value={range?.resolution ?? range?.measuringResolution}
            unit={range?.resolutionUnit ?? range?.measuringResolutionUnit}
            fallbackUnit={range?.unit}
            distribution={range?.resolutionDistribution ?? range?.measuringResolutionDistribution}
            openRequested={
              pendingResolutionRangeKey ===
              `${itemStateKey(kind, item.id)}:${rangeKey}`
            }
            onOpenRequest={() =>
              setPendingResolutionRangeKey(
                `${itemStateKey(kind, item.id)}:${rangeKey}`,
              )
            }
            onOpenRequestHandled={() => setPendingResolutionRangeKey(null)}
            onCommit={(v) => setRangeResolution(kind, item, rangeKey, v)}
            onCommitUnit={(value) => setRangeResolutionUnit(kind, item, rangeKey, value)}
            onCommitDistribution={(value) =>
              setRangeResolutionDistribution(kind, item, rangeKey, value)
            }
          />
        </td>
        {renderCustomAfter("resolution")}
      </>
    );
  };

  // The buffered "add" row at the bottom of an expanded range list.
  const renderGhostRangeRow = (
    kind,
    item,
    activeRange,
    { includeDistribution, stateId = item.id },
  ) => (
    <GhostRangeRow
      key={`ghost-${kind}-${stateId}`}
      unit={firstRangeUnit(item, rangeIdOf(activeRange))}
      includeDistribution={includeDistribution}
      dataGroup={itemStateKey(kind, stateId)}
      onMaterialize={(bounds, options) =>
        materializeGhostRange(kind, item, rangeIdOf(activeRange) ?? null, bounds, options)
      }
    />
  );

  // The single control that replaces the old +/trash/eye header trio: expands the
  // instrument's range list inline (where ranges are edited, added via the ghost
  // row, and removed by clearing bounds). Click-away collapses it (see the
  // expandedRangeKeys mousedown effect).
  const renderRangeExpandButton = (kind, item, rangeCount) => {
    if (!onSessionSave) return null;
    return (
      <button
        type="button"
        className="range-expand-btn"
        title="Edit ranges"
        aria-label="Edit ranges"
        onClick={(e) => {
          e.stopPropagation();
          toggleShowAllRanges(kind, item.id);
        }}
      >
        <FontAwesomeIcon icon={faChevronDown} size="xs" />
        <span className="range-expand-btn-label">
          {rangeCount > 1 ? `${rangeCount} ranges` : "edit / add"}
        </span>
      </button>
    );
  };

  // Filter Data based on Hierarchy
  const {
    filteredUuts,
    filteredPoints,
    filteredTmdes,
    title,
    subtitle,
    showAreaColumn,
  } = useMemo(() => {
    let uuts = sessionData.uuts || [];
    let points = sessionData.testPoints || [];
    let tmdes = sessionData.tmdes || [];
    let displayTitle = "Instrument Overview";
    let displaySubtitle = "";

    const isSessionView = viewMode === "session";

    if (viewMode === "area") {
      const area = sessionData.measurementAreas?.find(
        (a) => a.id === contextId,
      );
      displayTitle = area?.name || "Measurement Area";
      displaySubtitle = "Area Summary";
      uuts = uuts.filter((u) => {
        const idMatch = u.measurementAreaId === contextId;
        const nameMatch =
          area && u.measurementArea && u.measurementArea === area.name;
        return idMatch || nameMatch;
      });
      points = points.filter((tp) => tp.measurementAreaId === contextId);
      tmdes = tmdes.filter((tmde) => {
        if (tmde.measurementAreaId) {
          return tmde.measurementAreaId === contextId;
        }
        if (area?.name && tmde.measurementArea === area.name) {
          return true;
        }

        const inferredAreaIds = new Set(
          (sessionData.testPoints || [])
            .filter((point) =>
              (point.tmdeTolerances || []).some(
                (instance) =>
                  instance.id === tmde.id || instance.sourceId === tmde.id,
              ),
            )
            .map((point) => point.measurementAreaId)
            .filter(Boolean),
        );
        return inferredAreaIds.size === 0 || inferredAreaIds.has(contextId);
      });
    } else if (viewMode === "uut") {
      const uut = uuts.find((u) => u.id === contextId);
      displayTitle = uut?.nickname || uut?.description || "UUT Detail";
      displaySubtitle = `${uut?.manufacturer || ""} ${uut?.model || ""}`;
      uuts = uut ? [uut] : [];
      points = points.filter(
        (tp) => tp.associatedUutIds && tp.associatedUutIds.includes(contextId),
      );
    } else if (viewMode === "range") {
      const uut = uuts.find((u) => u.id === uutId);
      uuts = uut ? [uut] : [];
      points = points.filter((tp) => {
        if (!tp.associatedUutIds || !tp.associatedUutIds.includes(uutId))
          return false;
        const ptTol = tp.uutTolerance;
        if (!ptTol) return false;
        if (rangeData.rangeId && ptTol.rangeId) {
          const rangeIdMatch =
            String(rangeData.rangeId) === String(ptTol.rangeId);
          const functionIdMatch =
            !rangeData.functionId ||
            !ptTol.functionId ||
            String(rangeData.functionId) === String(ptTol.functionId);
          if (rangeIdMatch && functionIdMatch) return true;
        }
        if (rangeData._id !== undefined && ptTol._id !== undefined) {
          if (rangeData._id === ptTol._id) return true;
        }
        const minMatch = ptTol.min == rangeData.min;
        const maxMatch = ptTol.max == rangeData.max;
        const unitMatch = (ptTol.unit || "") === (rangeData.unit || "");
        const functionIdMatch =
          rangeData.functionId && ptTol.functionId
            ? String(ptTol.functionId) === String(rangeData.functionId)
            : true;
        const funcMatch = rangeData.functionName
          ? ptTol.functionName === rangeData.functionName
          : true;
        return minMatch && maxMatch && unitMatch && functionIdMatch && funcMatch;
      });
      displayTitle = rangeData.label || "Range Detail";
      displaySubtitle = `${uut?.nickname || uut?.description || "UUT"} (${uut?.model || ""})`;
    }

    return {
      filteredUuts: uuts,
      filteredPoints: points,
      filteredTmdes: tmdes,
      title: displayTitle,
      subtitle: displaySubtitle,
      showAreaColumn: isSessionView && !libraryMode,
    };
  }, [viewMode, contextId, sessionData, rangeData, uutId, libraryMode]);

  const getGroupedInstrumentRows = useCallback(
    (items = [], source = "session", pinnedIds = [], kind = null) => {
      const pinnedSet = new Set(pinnedIds);
      const pinnedRows = [];
      const groupedItems = [];

      items.forEach((item, index) => {
        const row = {
          type: "item",
          item,
          index,
        };
        if (pinnedSet.has(item.id)) {
          pinnedRows.push(row);
        } else {
          groupedItems.push(row);
        }
      });

      if (!showAreaColumn) {
        return [...pinnedRows, ...groupedItems];
      }

      return [...pinnedRows, ...buildFunctionGroupedRows(groupedItems, sessionData, kind)];
    },
    [sessionData, showAreaColumn],
  );

  const groupedUutRows = useMemo(
    () => filterCollapsedFunctionRows(
        getGroupedInstrumentRows(filteredUuts, "session", pinnedInlineUutIds, "uut"),
        collapsedFunctionKeys,
        "uut",
      ),
    [collapsedFunctionKeys, filteredUuts, getGroupedInstrumentRows, pinnedInlineUutIds],
  );

  const groupedTmdeRows = useMemo(
    () => {
      const byId = new Map(filteredTmdes.map(item => [String(item.id), item]));
      const rows = libraryMode && libraryVisibleIds ? libraryVisibleIds.map(id => byId.get(String(id))).filter(Boolean) : filteredTmdes;
      return filterCollapsedFunctionRows(
        getGroupedInstrumentRows(
          rows,
          "instrument",
          pinnedInlineTmdeIds,
          "tmde",
        ),
        collapsedFunctionKeys,
        "tmde",
      );
    },
    [
      collapsedFunctionKeys,
      filteredTmdes,
      getGroupedInstrumentRows,
      pinnedInlineTmdeIds,
      libraryMode, libraryVisibleIds,
    ],
  );

  // --- HANDLERS ---

  // Selection Handlers (Wrapped)
  // Selection Handlers (Wrapped)
  const handleUutClick = (e, id) => {
    pasteDestinationRef.current = { kind: "uut", areaKey: pasteAreaFromEvent(e, {}), targetId: id };
    selectedInstrumentAreasRef.current[`uut:${id}`] = pasteAreaFromEvent(e, {});
    if (!isInlineRowControlTarget(e.target) || isModifiedInstrumentSelection(e)) {
      setSelectedInstrumentArea(null);
      onInstrumentSelection();
      if (!(e.ctrlKey || e.metaKey || e.shiftKey)) setSelectedTmdeIds([]);
      tmdeSelectionAnchorRef.current = null;
      setLastSelectionTarget("uut");
      if (!(e.ctrlKey || e.metaKey || e.shiftKey)) setSelectedRangeIds({});
    }
    handleRowSelection(
      e,
      id,
      setSelectedUutIds,
      Array.from(new Set(groupedUutRows.filter((row) => row.type === "item").map((row) => row.item.id))),
      uutSelectionAnchorRef,
    );
  };
  const handleTmdeClick = (e, id, forceSelection = false) => {
    pasteDestinationRef.current = { kind: "tmde", areaKey: pasteAreaFromEvent(e, {}), targetId: id };
    selectedInstrumentAreasRef.current[`tmde:${id}`] = pasteAreaFromEvent(e, {});
    if (forceSelection || !isInlineRowControlTarget(e.target) || isModifiedInstrumentSelection(e)) {
      setSelectedInstrumentArea(null);
      onInstrumentSelection();
      if (!(e.ctrlKey || e.metaKey || e.shiftKey)) setSelectedUutIds([]);
      uutSelectionAnchorRef.current = null;
      setLastSelectionTarget("tmde");
      if (!(e.ctrlKey || e.metaKey || e.shiftKey)) setSelectedRangeIds({});
    }
    if (libraryMode && forceSelection && e.detail > 0 && !(e.ctrlKey || e.metaKey || e.shiftKey)) {
      setSelectedTmdeIds([id]);
      tmdeSelectionAnchorRef.current = id;
      return;
    }
    handleRowSelection(
      e,
      id,
      setSelectedTmdeIds,
      Array.from(new Set(groupedTmdeRows.filter((row) => row.type === "item").map((row) => row.item.id))),
      tmdeSelectionAnchorRef,
      forceSelection,
    );
  };

  // NEW: Batch Delete for UUTs
  const handleDeleteSelectedUuts = useCallback(() => {
    if (onDeleteUut && selectedUutIds.length > 0) {
      onDeleteUut(selectedUutIds);
    }
  }, [onDeleteUut, selectedUutIds]);

  // NEW: Batch Delete for TMDEs
  const handleDeleteSelectedTmdes = useCallback(() => {
    if (onDeleteTmdeDefinition && selectedTmdeIds.length > 0) {
      onDeleteTmdeDefinition(selectedTmdeIds);
    }
  }, [onDeleteTmdeDefinition, selectedTmdeIds]);

  // Range deletion takes priority over instrument deletion when one or more
  // ranges are selected with Ctrl/Cmd-click in an expanded range list.
  useEffect(() => {
    if (!keyboardShortcutsEnabled) return undefined;
    const handleKeyDown = (event) => {
      if (event.key !== "Delete" && event.key !== "Backspace") return;
      if (isEditingInstrumentText(event.target) || isEditingInstrumentText(document.activeElement)) return;
      const active = document.activeElement;
      if (
        active &&
        (active.tagName === "INPUT" ||
          active.tagName === "TEXTAREA" ||
          active.isContentEditable)
      ) {
        return;
      }
      if (
        getDeleteSelectionTarget({ lastSelectionTarget, selectedRangeIds }) ===
        "range"
      ) {
        event.preventDefault();
        event.stopImmediatePropagation();
        handleDeleteSelectedRanges();
      }
    };
    window.addEventListener("keydown", handleKeyDown, true);
    return () => window.removeEventListener("keydown", handleKeyDown, true);
  }, [
    keyboardShortcutsEnabled,
    lastSelectionTarget,
    selectedRangeIds,
    sessionData,
    onSessionSave,
  ]);

  // Keyboard Listener for Delete
  useEffect(() => {
    if (!keyboardShortcutsEnabled) return undefined;
    const handleKeyDown = (e) => {
      if (e.key === "Delete" || e.key === "Backspace") {
        if (isEditingInstrumentText(e.target) || isEditingInstrumentText(document.activeElement)) return;
        // Determine context based on what is selected
        if (
          document.activeElement.tagName !== "INPUT" &&
          document.activeElement.tagName !== "TEXTAREA"
        ) {
          const target = getDeleteSelectionTarget({
            lastSelectionTarget,
            selectedRangeIds,
            selectedUutIds,
            selectedTmdeIds,
          });
          if (target === "range") {
            return;
          }
          if (target === "uut") {
            e.preventDefault();
            e.stopImmediatePropagation();
            handleDeleteSelectedUuts();
          } else if (target === "tmde") {
            e.preventDefault();
            e.stopImmediatePropagation();
            handleDeleteSelectedTmdes();
          }
        }
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [
    selectedUutIds,
    selectedTmdeIds,
    selectedRangeIds,
    lastSelectionTarget,
    handleDeleteSelectedUuts,
    handleDeleteSelectedTmdes,
    keyboardShortcutsEnabled,
  ]);

  // --- Cut / copy / paste of instrument rows (context menu + ctrl-c/x/v) ---
  const [rowMenu, setRowMenu] = useState(null);
  const [selectedInstrumentArea, setSelectedInstrumentArea] = useState(null);
  useEffect(() => {
    if (!keyboardShortcutsEnabled) return undefined;
    const deselectArea = event => {
      if (event.key !== "Escape" || event.defaultPrevented || event.target.closest?.('.floating-window-content, [role="dialog"], .inline-unit-menu, .context-menu')) return;
      setSelectedInstrumentArea(null);
      setSelectedUutIds([]); setSelectedTmdeIds([]); setSelectedRangeIds({});
      pasteDestinationRef.current = null;
    };
    window.addEventListener("keydown", deselectArea, true);
    return () => window.removeEventListener("keydown", deselectArea, true);
  }, [selectedInstrumentArea, keyboardShortcutsEnabled]);
  useEffect(() => {
    if (!keyboardShortcutsEnabled) return undefined;
    const clear = event => {
      if (!["points", libraryMode ? "instruments" : "library"].includes(event.detail?.owner)) return;
      setSelectedUutIds([]); setSelectedTmdeIds([]); setSelectedRangeIds({});
      setSelectedInstrumentArea(null); pasteDestinationRef.current = null;
    };
    window.addEventListener(WORKSPACE_SELECTION_EVENT, clear);
    return () => window.removeEventListener(WORKSPACE_SELECTION_EVENT, clear);
  }, [keyboardShortcutsEnabled, libraryMode]);
  const pasteDestinationRef = useRef(null);
  const selectedInstrumentAreasRef = useRef({});
  const instrumentDragSelectionRef = useRef(null);
  const [typeBEditor, setTypeBEditor] = useState(null);

  const copyInstrument = (kind, item, mode = "copy") => {
    rangeClipboard = null;
    const items = selectedInstrumentEntries(latestSessionDataRef.current, selectedUutIds, selectedTmdeIds, kind, item,
      selectedInstrumentAreasRef.current[`${kind}:${item.id}`], selectedInstrumentAreasRef.current).map(entry => {
        const ids = selectedRangeIds[itemStateKey(entry.kind, entry.item.id)];
        return ids?.length ? { ...entry, item: instrumentWithSelectedRanges(entry.item, ids), selectedRangeIds: ids } : entry;
      });
    if (libraryMode && mode === "cut" && !canDemoteSharedInstruments && items.some(entry => ["shared", "validated"].includes(entry.item.instrument?.scope))) return;
    claimWorkspaceClipboard("instrument");
    instrumentClipboard = { mode, items: JSON.parse(JSON.stringify(items)), detached: mode === "cut" };
    showToast?.(`${items.length} Instrument${items.length === 1 ? "" : "s"} ${mode === "cut" ? "cut" : "copied"} to clipboard`);
    if (mode === "cut") {
      onSessionSave?.(cutInstrumentsFromSession(latestSessionDataRef.current, items));
      setSelectedUutIds([]);
      setSelectedTmdeIds([]);
    }
  };

  const moveInstrument = (kind, itemId, functionKey, direction) => {
    const updated = reorderInstrumentInSession(
      sessionData,
      kind,
      itemId,
      functionKey,
      direction,
    );
    if (updated !== sessionData) onSessionSave?.(updated);
  };

  const pasteInstrument = (kind, areaKey, targetId) => {
    if (!onSessionSave || !currentInstrumentClipboard()) return;
    const { session: next, row, rows } = pasteInstrumentIntoSession(latestSessionDataRef.current, instrumentClipboard, kind, areaKey, targetId);
    // The originals are already removed. Retain the snapshot for repeated paste.
    if (instrumentClipboard.mode === "cut") instrumentClipboard = { ...instrumentClipboard, mode: "copy" };
    pasteDestinationRef.current = { kind, areaKey, targetId: row.id };
    setSelectedRangeIds({});
    setSelectedUutIds(kind === "uut" ? rows.map(item => item.id) : []);
    setSelectedTmdeIds(kind === "tmde" ? rows.map(item => item.id) : []);
    onSessionSave(next);
  };

  const areaInstrumentEntries = (kind, area) =>
    (latestSessionDataRef.current[kind === "uut" ? "uuts" : "tmdes"] || [])
      .filter(item => instrumentHasMeasurementArea(item, area.key))
      .map(item => ({ kind, item, sourceFunctionKey: area.key }));
  const selectInstrumentArea = (event, kind, area) => {
    claimWorkspaceSelection("instruments");
    const entries = areaInstrumentEntries(kind, area);
    pasteDestinationRef.current = { kind, areaKey: area.key, targetId: null };
    setSelectedInstrumentArea(`${kind}:${area.key}`);
    setSelectedUutIds(kind === "uut" ? entries.map(entry => entry.item.id) : []);
    setSelectedTmdeIds(kind === "tmde" ? entries.map(entry => entry.item.id) : []);
    setSelectedRangeIds({}); setLastSelectionTarget(kind);
    entries.forEach(entry => { selectedInstrumentAreasRef.current[`${kind}:${entry.item.id}`] = area.key; });
    event.currentTarget.focus();
  };
  const copyInstrumentArea = (kind, area, mode) => {
    const items = areaInstrumentEntries(kind, area);
    if (!items.length) return;
    if (libraryMode && mode === "cut" && !canDemoteSharedInstruments && items.some(entry => ["shared", "validated"].includes(entry.item.instrument?.scope))) return;
    rangeClipboard = null;
    claimWorkspaceClipboard("instrument");
    instrumentClipboard = { mode, items: JSON.parse(JSON.stringify(items)), detached: mode === "cut" };
    showToast?.(`${items.length} Instrument${items.length === 1 ? "" : "s"} ${mode === "cut" ? "cut" : "copied"} to clipboard`);
    if (mode === "cut") {
      onSessionSave?.(cutInstrumentsFromSession(latestSessionDataRef.current, items));
      setSelectedUutIds([]); setSelectedTmdeIds([]);
    }
  };
  const openAreaRowMenu = (event, kind, area) => {
    event.preventDefault(); event.stopPropagation();
    selectInstrumentArea(event, kind, area);
    const empty = !areaInstrumentEntries(kind, area).length;
    setRowMenu({ x: event.clientX, y: event.clientY, items: [
      { label: "Copy Instruments", icon: faCopy, disabled: empty, action: () => copyInstrumentArea(kind, area, "copy") },
      { label: "Cut Instruments", icon: faScissors, disabled: empty, action: () => copyInstrumentArea(kind, area, "cut") },
      { label: "Paste Instruments", icon: faPaste, disabled: !currentInstrumentClipboard(), action: () => pasteInstrument(kind, area.key) },
    ] });
  };

  const openInstrumentRowMenu = (e, kind, item) => {
    if (libraryReviewMode) {
      if (!associatedTypeBRecords(item, instruments, true).length) return;
      e.preventDefault();
      e.stopPropagation();
      setRowMenu({ x: e.clientX, y: e.clientY, items: [{
        label: "View associated Type B", icon: faFlask, action: () => setTypeBEditor({ kind, id: item.id }),
      }] });
      return;
    }
    if (!onSessionSave) return;
    selectedInstrumentAreasRef.current[`${kind}:${item.id}`] = pasteAreaFromEvent(e, item);
    pasteDestinationRef.current = { kind, areaKey: pasteAreaFromEvent(e, item), targetId: item.id };
    e.preventDefault();
    e.stopPropagation();
    const selectedIds = kind === "uut" ? selectedUutIds : selectedTmdeIds;
    const clickedIsSelected = selectedIds.some((id) => sameId(id, item.id));
    const targetIds = getInstrumentContextTargetIds(selectedIds, item.id);
    if (!clickedIsSelected) {
      if (kind === "uut") {
        setSelectedTmdeIds([]);
        setSelectedUutIds([item.id]);
      } else {
        setSelectedUutIds([]);
        setSelectedTmdeIds([item.id]);
      }
    }
    setLastSelectionTarget(kind);
    const canPaste = !!currentInstrumentClipboard();
    const canDelete = !libraryMode || canDemoteSharedInstruments || !(sessionData[kind === "uut" ? "uuts" : "tmdes"] || [])
      .some(row => targetIds.some(id => sameId(id, row.id)) && ["shared", "validated"].includes(row.instrument?.scope));
    const items = [
      { label: "Copy Instrument", icon: faCopy, action: () => copyInstrument(kind, item, "copy") },
      ...(canDelete ? [{ label: "Cut Instrument", icon: faScissors, action: () => copyInstrument(kind, item, "cut") }] : []),
    ];
    if (associatedTypeBRecords(item, instruments).length) {
      items.push({ label: "Manage associated Type B", icon: faFlask, action: () => setTypeBEditor({ kind, id: item.id }) });
    }
    if (canPaste) {
      items.push({
        label: "Paste Instrument",
        icon: faPaste,
        action: () => pasteInstrument(kind, pasteAreaFromEvent(e, item), item.id),
      });
    }
    if (canDelete) items.push({ type: "divider" }, {
      label: selectedInstrumentDeleteLabel(targetIds.length),
      icon: faTrashAlt,
      className: "destructive",
      action: () => {
        if (kind === "uut") onDeleteUut?.(targetIds);
        else onDeleteTmdeDefinition?.(targetIds);
      },
    });
    setRowMenu({ x: e.clientX, y: e.clientY, items });
  };

  // --- Range-row clipboard (copy/cut/paste a single range) ---
  const copyRange = (kind, item, rangeId, mode = "copy", depth = clipboardDepthRef.current, selection = selectedRangeIds) => {
    const selected = selection[itemStateKey(kind, item.id)]?.includes(String(rangeId))
      ? [["uut", sessionData.uuts || []], ["tmde", sessionData.tmdes || []]].flatMap(([role, items]) => items.flatMap(source =>
        (selection[itemStateKey(role, source.id)] || []).map(id => ({ kind: role, source, id }))))
      : [{ kind, source: item, id: rangeId }];
    const clip = collectRangeClipboard(selected, depth);
    if (!clip.ranges.length && !clip.uncertainties.length) return null;
    instrumentClipboard = null;
    claimWorkspaceClipboard("range");
    rangeClipboard = { kind, ...clip };
    showToast?.(`${clipboardCountLabel(clip, depth)} ${mode === "cut" ? "cut" : "copied"} to clipboard`);
    return clip;
  };
  const cutRange = (kind, item, range, depth = clipboardDepthRef.current, selection = selectedRangeIds) => {
    const clip = copyRange(kind, item, rangeIdOf(range), "cut", depth, selection);
    if (clip) handleDeleteSelectedRanges(clip.selection, depth);
  };
  const pasteRange = (kind, item, activeRangeId, afterUncertaintyId = null) => {
    if (!onSessionSave || !currentRangeClipboard()) return;
    const { item: updated, newRangeId } = pasteRangeClipboard(item, activeRangeId, rangeClipboard, clipboardDepthRef.current || 1, afterUncertaintyId);
    persistItem(kind, updated);
    const setIdx = kind === "uut" ? setLocalRangeIndices : setTmdeRangeIndices;
    const resolved = resolveUutRangeHelper(updated, {}, null, null).ranges || [];
    const newIdx = resolved.findIndex((r) => sameId(r.id, newRangeId));
    if (newIdx >= 0) setIdx((prev) => ({ ...prev, [item.id]: newIdx }));
  };
  // Explicit, confirm-free range deletion from the context menu.
  const deleteRange = (kind, item, rangeId) => {
    if (!onSessionSave) return;
    const pruned = removeRangeFromItem(item, rangeId);
    if (pruned === item) return;
    handleRemoveRange(kind, item, rangeId);
  };
  const openUncertaintyRowMenu = (event, kind, item, source) => {
    event.preventDefault(); event.stopPropagation();
    const key = itemStateKey(kind, item.id), id = uncertaintyRowId(source.id);
    const selection = lastSelectionTarget === "range" && selectedRangeIds[key]?.includes(id)
      ? selectedRangeIds : { [key]: [id] };
    setSelectedRangeIds(selection);
    setLastSelectionTarget("range");
    setSelectedUutIds((sessionData.uuts || []).filter(row => selection[itemStateKey("uut", row.id)]?.length).map(row => row.id));
    setSelectedTmdeIds((sessionData.tmdes || []).filter(row => selection[itemStateKey("tmde", row.id)]?.length).map(row => row.id));
    const count = Object.values(selection).reduce((sum, ids) => sum + ids.length, 0);
    const noun = count > 1 ? "Selected Rows" : "Uncertainty";
    const { activeRange } = resolveUutRangeHelper(item, kind === "uut" ? localRangeIndices : tmdeRangeIndices, null, null);
    setRowMenu({ x: event.clientX, y: event.clientY, items: [
      { label: `Copy ${noun}`, icon: faCopy, action: () => copyRange(kind, item, id, "copy", 0, selection) },
      { label: `Cut ${noun}`, icon: faScissors, action: () => cutRange(kind, item, { id }, 0, selection) },
      ...(currentRangeClipboard() && !currentRangeClipboard().depth ? [{ label: clipboardPasteLabel(currentRangeClipboard()), icon: faPaste,
        action: () => pasteRange(kind, item, rangeIdOf(activeRange), id) }] : []),
      { type: "divider" },
      {
      label: `Delete ${noun}`, icon: faTrashAlt, className: "destructive",
      action: () => handleDeleteSelectedRanges(selection),
    }] });
  };
  const openRangeRowMenu = (e, kind, item, range, index) => {
    if (!onSessionSave) return;
    e.preventDefault();
    e.stopPropagation();
    const selectedIds = kind === "uut" ? selectedUutIds : selectedTmdeIds;
    const clickedIsSelected = selectedIds.some((id) => sameId(id, item.id));
    const targetIds = getInstrumentContextTargetIds(selectedIds, item.id);
    if (!clickedIsSelected) {
      if (kind === "uut") {
        setSelectedTmdeIds([]);
        setSelectedUutIds([item.id]);
      } else {
        setSelectedUutIds([]);
        setSelectedTmdeIds([item.id]);
      }
    }
    const setIdx = kind === "uut" ? setLocalRangeIndices : setTmdeRangeIndices;
    setIdx((previous) => ({ ...previous, [item.id]: index }));
    setLastSelectionTarget("range");
    const rangeId = rangeIdOf(range);
    const depth = Number(e.target.closest("[data-qualifier-cell]")?.dataset.qualifierCell || 0);
    clipboardDepthRef.current = depth;
    const selection = lastSelectionTarget === "range" && selectedRangeIds[itemStateKey(kind, item.id)]?.includes(String(rangeId))
      ? selectedRangeIds : { [itemStateKey(kind, item.id)]: depth
        ? getInstrumentRangeRows(item).slice(index, index + (e.target.closest('td')?.rowSpan || 1)).map(row => String(rangeIdOf(row)))
        : [String(rangeId)] };
    setSelectedRangeIds(selection);
    const noun = depth ? "Qualifier" : "Range";
    const selectedRows = depth ? { count: 1 } : selectedRowsForDelete(sessionData, selection);
    const canPaste = !!currentRangeClipboard();
    const canDelete = Boolean(rangeId);
    const items = [
      { label: "Copy Instrument", icon: faCopy, action: () => copyInstrument(kind, item, "copy") },
      { label: `Copy ${noun}`, icon: faCopy, action: () => copyRange(kind, item, rangeId, "copy", depth, selection) },
      ...(currentInstrumentClipboard() ? [{ label: "Paste Instrument", icon: faPaste,
        action: () => pasteInstrument(kind, pasteAreaFromEvent(e, item), item.id) }] : []),
    ];
    if (canDelete) {
      items.push({
        label: `Cut ${noun}`,
        icon: faScissors,
        action: () => cutRange(kind, item, range, depth, selection),
      });
    }
    if (canPaste) {
      items.push({
        label: clipboardPasteLabel(currentRangeClipboard()),
        icon: faPaste,
        action: () => pasteRange(kind, item, rangeId),
      });
    }
    if (canDelete) {
      items.push({ type: "divider" });
      items.push({
        label: selectedRows.label || `Delete ${noun}`,
        icon: faTrashAlt,
        className: "destructive",
        action: () => selectedRows.count > 1 ? handleDeleteSelectedRanges(selectedRows.selection)
          : depth ? handleDeleteSelectedRanges(selection, depth) : deleteRange(kind, item, rangeId),
      });
    }
    items.push({ type: "divider" });
    items.push({
      label: selectedInstrumentDeleteLabel(targetIds.length),
      icon: faTrashAlt,
      className: "destructive",
      action: () => {
        if (kind === "uut") onDeleteUut?.(targetIds);
        else onDeleteTmdeDefinition?.(targetIds);
      },
    });
    setRowMenu({ x: e.clientX, y: e.clientY, items });
  };

  useEffect(() => {
    if (!keyboardShortcutsEnabled) return undefined;
    const onKey = (e) => {
      if (e.defaultPrevented || e.target?.closest?.(".measurement-point-list") || !onSessionSave || !(e.ctrlKey || e.metaKey)) return;
      const ae = document.activeElement;
      if (
        ae &&
        (ae.tagName === "INPUT" ||
          ae.tagName === "TEXTAREA" ||
          ae.isContentEditable)
      ) {
        return;
      }
      const key = e.key.toLowerCase();
      const oneUut = selectedUutIds.length === 1 ? selectedUutIds[0] : null;
      const oneTmde = selectedTmdeIds.length === 1 ? selectedTmdeIds[0] : null;
      const kind = selectedUutIds.length ? "uut" : selectedTmdeIds.length ? "tmde" : null;
      const findItem = (k, id) =>
        (k === "uut" ? sessionData.uuts : sessionData.tmdes)?.find(
          (x) => x.id === id,
        );

      // When the selected instrument is expanded (view-all-ranges), copy/cut/
      // paste act on the ACTIVE RANGE rather than the whole instrument.
      if (kind && (lastSelectionTarget === "range" || onlyUncertaintyRowsSelected(selectedRangeIds) || (key === "v" && currentRangeClipboard()))) {
        const target = getSelectedRangeTarget(kind);
        if (target?.activeRange) {
          if (key === "c" || key === "x") {
            e.preventDefault();
            e.stopImmediatePropagation();
            const row = clipboardTargetRow(selectedRangeIds[itemStateKey(kind, target.item.id)], target.activeRange);
            if (key === "x") cutRange(kind, target.item, row);
            else copyRange(kind, target.item, rangeIdOf(row));
            return;
          }
          if (key === "v" && currentRangeClipboard()) {
            e.preventDefault();
            e.stopImmediatePropagation();
            pasteRange(kind, target.item, rangeIdOf(target.activeRange),
              selectedRangeIds[itemStateKey(kind, target.item.id)]?.find(isUncertaintyRowId));
            return;
          }
        }
      }

      if ((key === "c" || key === "x") && kind) {
        const item = findItem(kind, kind === "uut" ? selectedUutIds[0] : selectedTmdeIds[0]);
        if (item) {
          e.preventDefault();
          e.stopImmediatePropagation();
          copyInstrument(kind, item, key === "x" ? "cut" : "copy");
        }
      } else if (key === "v" && currentInstrumentClipboard()) {
        const destination = pasteDestinationRef.current;
        const pasteKind = destination?.kind || kind;
        if (!pasteKind) return;
        const item = findItem(pasteKind, oneUut || oneTmde);
        const areaKey = destination?.areaKey || instrumentMeasurementAreas(item)[0]?.key;
        e.preventDefault();
        e.stopImmediatePropagation();
        pasteInstrument(pasteKind, areaKey, destination ? destination.targetId : item?.id);
      }
    };
    // Capture phase so this preempts the app-level point/UUT clipboard handler
    // when an instrument-table row is the active selection.
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    keyboardShortcutsEnabled,
    selectedUutIds,
    selectedTmdeIds,
    sessionData,
    onSessionSave,
    localRangeIndices,
    tmdeRangeIndices,
    expandedRangeKeys,
    selectedRangeIds,
    lastSelectionTarget,
  ]);

  const resolveRangeWrapper = (uut, indices, savedTol, nominal) => {
    return resolveUutRangeHelper(uut, indices, savedTol, nominal);
  };

  const renderSpecificationsButton = (kind, item) => <InstrumentSpecificationsButton
    name={formatInstrumentIdentity(item, "Untitled instrument")}
    expanded={specificationsExpanded(kind, item)}
    onClick={event => {
      event.stopPropagation(); document.activeElement?.blur?.();
      const key = itemStateKey(kind, item.id);
      setExpandedSpecifications(current => {
        const next = new Set(current);
        if (next.has(key)) next.delete(key); else next.add(key);
        return next;
      });
    }} />;

  const renderSimplifiedInstrument = (kind, item, rowKey, functionKey) => {
    const selected = (kind === "uut" ? selectedUutIds : selectedTmdeIds).includes(item.id);
    const columns = kind === "uut" ? uutTableColumns : tmdeTableColumns;
    return <React.Fragment key={rowKey}>
      {renderInstrumentDeleteButton(kind, item, functionKey)}
      <tr className={`instrument-function-row instrument-simplified-row${selected ? " instrument-selected" : ""}`}
        data-instrument-id={item.id} data-measurement-area={functionKey}
        data-selection-key={itemStateKey(kind, item.id)} style={functionRowStyle(functionKey)}
        onClick={event => (kind === "uut" ? handleUutClick : handleTmdeClick)(event, item.id)}
        onContextMenu={event => openInstrumentRowMenu(event, kind, item)}
        draggable={false} onDragStart={handleInstrumentDragStart(kind, item, functionKey)} onDragEnd={handleInstrumentDragEnd}
        onDragOverCapture={event => { event.preventDefault(); event.dataTransfer.dropEffect = event.dataTransfer.types?.includes(BUDGET_COMPONENT_MIME) ? "copy" : "move"; }}
        onDropCapture={event => { const area = resolveSessionMeasurementAreas(latestSessionDataRef.current).find(area => area.key === functionKey); if (area) handleInstrumentDropOnFunction(kind, area, item.id)(event); }}
        onPointerDownCapture={event => { if (event.button === 0) instrumentDragSelectionRef.current = selectedInstrumentEntries(latestSessionDataRef.current, selectedUutIds, selectedTmdeIds, kind, item, functionKey, selectedInstrumentAreasRef.current); }}>
        <td className="cell-description has-order-controls" colSpan={columns.keys.length - 1}>
          <InstrumentOrderControls instruments={sessionData[kind === "uut" ? "uuts" : "tmdes"] || []} functionKey={functionKey} onMoveUp={() => moveInstrument(kind, item.id, functionKey, -1)} onMoveDown={() => moveInstrument(kind, item.id, functionKey, 1)} />
          <div className="instrument-simplified-description">
            <div className="instrument-simplified-name">
              <span>{formatInstrumentIdentity(item, "Untitled instrument")}</span>
              <InstrumentRangeMenu item={item} functionKey={functionKey} contextKey={sessionData.id} qualifierNames={sessionData.qualifierColumnNames?.[kind]} />
            </div>
            {renderSpecificationsButton(kind, item)}
          </div>
        </td>
        <td className="cell-sync"><SyncBadge canDemoteSharedInstruments={canDemoteSharedInstruments} item={item} onSync={() => handleSyncItem(kind, item)} onDemote={() => handleDemoteItem(kind, item)} /></td>
      </tr>
    </React.Fragment>;
  };

  return (
    <div ref={summaryWorkspaceRef} data-overview-instrument-specifications-expanded={hasExpandedSpecifications || undefined}
      className={`configuration-panel${libraryMode ? " instrument-library-table" : ""}`}>
      {!libraryMode && viewMode !== "session" && (
        <div
          style={{
            paddingBottom: "10px",
            borderBottom: "1px solid var(--border-color)",
          }}
        >
          <h2 style={{ margin: 0, fontSize: "1.3rem" }}>
            {viewMode === "range" && (
              <FontAwesomeIcon
                icon={faRulerCombined}
                style={{ marginRight: "10px", color: "var(--primary-color)" }}
              />
            )}
            {title}
          </h2>
          {subtitle && (
            <div
              style={{
                color: "var(--text-color-muted)",
                fontSize: "0.85rem",
                marginTop: "4px",
              }}
            >
              {subtitle}
            </div>
          )}
        </div>
      )}

      {/* UUT TABLE */}
      {!libraryMode && <div className="panel-card">
        <div className="panel-card-header instrument-panel-card-header">
          <div className="panel-card-title">
            <FontAwesomeIcon icon={faMicroscope} />
            <span>{uutTableTitle(sessionData.uuts?.length)}</span>
          </div>
          <div className="panel-card-actions">
            <InstrumentTableViewMenu kind="uut" value={uutView} onChange={changeUutView} showMeasurementAreas={false} />
            <MeasurementAreaEntry kind="uut" onAdd={handleAddFunction} />
          </div>
        </div>
        <InstrumentTableViewport enabled={Boolean(onSessionSave)}>
        <div
          ref={uutTableHeight.containerRef}
          className="panel-table-container instrument-panel-table-container"
          data-tour="uut-table"
          {...libraryInstrumentDropHandlers(latestSessionDataRef, onSessionSave, "uut", sessionData.id === "instrument-library")}
          style={uutTableHeight.containerStyle}
        >
          <table
            onMouseDownCapture={event => { if (event.shiftKey || event.ctrlKey || event.metaKey) event.preventDefault(); }}
            data-selection-mode={lastSelectionTarget === "range" ? "range" : "instrument"}
            className="instrument-summary-table industry-table instrument-equipment-table"
            style={{
              tableLayout: "fixed",
              width: uutTableColumns.tableWidth,
              minWidth: `${uutTableColumns.minimumTableWidth}px`,
            }}
          >
            <InstrumentTableColgroup
              kind="uut"
              customColumns={customColumnsFor("uut")}
              columns={uutTableColumns}
            />
            <InstrumentTableHeader
              kind="uut"
              qualifierNames={sessionData.qualifierColumnNames?.uut || []}
              onRenameQualifier={(index, name) => { const names = [...(sessionData.qualifierColumnNames?.uut || [])]; names[index] = name; onSessionSave({ ...sessionData, qualifierColumnNames: { ...sessionData.qualifierColumnNames, uut: names } }); }}
              customColumns={customColumnsFor("uut")}
              columns={uutTableColumns}
              renderCustomColumnHeader={renderCustomColumnHeader}
              onInsertAfter={uutNamesOnly ? undefined : (columnKey) => requestCustomColumn("uut", columnKey)}
            />
            <tbody>
              {groupedUutRows.length === 0 ? null : (
                groupedUutRows.map((row) => {
                  if (row.type === "function") {
                    return renderFunctionHeaderRow(
                      "uut",
                      row.fn,
                      uutTableColumns.keys.length,
                    );
                  }

                  const uut = row.item;
                  // rowKey isolates per-subsection range state for multi-function
                  // instruments; it equals uut.id for single-function ones.
                  const uutRowKey = row.rowKey ?? uut.id;
                  const uutFnKey = row.functionKey ?? null;
                  if (simplifiedUut && !specificationsExpanded("uut", uut)) return renderSimplifiedInstrument("uut", uut, uutRowKey, uutFnKey);
                  let resolution = resolveUutRangeHelper(
                    uut,
                    { [uut.id]: localRangeIndices[uutRowKey] },
                    null,
                    null,
                    null,
                  );

                  if (
                    viewMode === "range" &&
                    rangeData &&
                    localRangeIndices[uutRowKey] === undefined
                  ) {
                    const matchIndex = resolution.ranges.findIndex((r) => {
                      if (rangeData.rangeId && r.rangeId) {
                        const rangeIdMatch =
                          String(r.rangeId) === String(rangeData.rangeId);
                        const functionIdMatch =
                          !rangeData.functionId ||
                          !r.functionId ||
                          String(r.functionId) === String(rangeData.functionId);
                        if (rangeIdMatch && functionIdMatch) return true;
                      }
                      if (rangeData._id !== undefined && r._index !== undefined)
                        return r._index === rangeData._id;
                      const minMatch = r.min == rangeData.min;
                      const maxMatch = r.max == rangeData.max;
                      const unitMatch =
                        (r.unit || "") === (rangeData.unit || "");
                      const functionIdMatch =
                        rangeData.functionId && r.functionId
                          ? String(r.functionId) === String(rangeData.functionId)
                          : true;
                      return minMatch && maxMatch && unitMatch && functionIdMatch;
                    });

                    if (matchIndex !== -1) {
                      resolution = {
                        ...resolution,
                        activeIndex: matchIndex,
                        activeRange: resolution.ranges[matchIndex],
                      };
                    }
                  }

                  const { ranges, activeIndex, activeRange } = resolution;
                  const activeTolerance =
                    getItemRangeTolerance(uut, rangeIdOf(activeRange)) || activeRange;
                  const specRows = getUutSpecRows(activeTolerance, activeRange.unit);
                  const rowSpan = onSessionSave
                    ? 1
                    : specRows.length > 0
                      ? specRows.length
                      : 1;
                  const isSelected = selectedUutIds.includes(uut.id);
                  const showAllRanges = isShowingAllRanges("uut", uutRowKey) || hasBlankRange(ranges) || instrumentUncertaintySources(uut).length > 0;
                  const visibleRangeRows = getVisibleRangeRows(
                    ranges,
                    activeIndex,
                    activeRange,
                    showAllRanges,
                  );

                  // Expanded "view all ranges": one real <tr> per range so the
                  // Range / Tolerance / Resolution columns line up row-for-row.
                  // Description + Sync span the group via rowSpan; clicking a row
                  // selects that range so the header +/-/tolerance buttons act on it.
                  if (showAllRanges || visibleRangeRows.length > 1 || ranges.length === 1) {
                    const n = visibleRangeRows.length;
                    const spanRows = n + instrumentUncertaintySources(uut).length;
                    const activeRangeIndex = localRangeIndices[uutRowKey] ?? activeIndex;
                    return (
                      <React.Fragment key={uutRowKey}>
                        {renderInstrumentDeleteButton("uut", uut, uutFnKey)}
                        {visibleRangeRows.map(({ range, index, key }, i) => {
                          const isActiveRange = isSelected && index === activeRangeIndex;
                          return (
                            <tr
                              key={key}
                              data-range-group={itemStateKey("uut", uutRowKey)}
                              data-selection-key={itemStateKey("uut", uut.id)}
                              data-range-id={String(rangeIdOf(range))}
                              data-range-selected={selectedRangeIds[itemStateKey("uut", uut.id)] ? selectedRangeIds[itemStateKey("uut", uut.id)].some(id => sameId(id, rangeIdOf(range))) : isSelected}
                              onClickCapture={event => { if (event.ctrlKey || event.metaKey || event.shiftKey) { event.preventDefault(); event.stopPropagation(); } }}
                              className={`instrument-function-row inline-range-row${i === 0 ? " inline-range-row--first" : ""}${isSelected ? " instrument-selected" : ""}${isActiveRange ? " is-active-range" : ""}${isSelected && (selectedRangeIds[itemStateKey("uut", uut.id)] || []).some((id) => sameId(id, rangeIdOf(range))) ? " is-selected-range" : ""} `}
                              onContextMenu={(event) =>
                                openInstrumentRowMenu(event, "uut", uut)
                              }
                              onMouseDownCapture={(e) =>
                                selectRangeRow(e, "uut", uut, index, rangeIdOf(range), uutRowKey)
                              }
                              draggable={false}


                              onDragStart={handleInstrumentDragStart("uut", uut, uutFnKey)}
                              onDragEnd={handleInstrumentDragEnd}
                              data-measurement-area={uutFnKey}
                        onDragOverCapture={event => { event.preventDefault(); event.dataTransfer.dropEffect = event.dataTransfer.types?.includes(BUDGET_COMPONENT_MIME) ? "copy" : "move"; }}
                        data-instrument-id={uut.id}
                        onDropCapture={event => { const area = resolveSessionMeasurementAreas(latestSessionDataRef.current).find(area => area.key === uutFnKey); if (area) handleInstrumentDropOnFunction("uut", area, uut.id)(event); }}
                        onPointerDownCapture={event => { if (event.button === 0) instrumentDragSelectionRef.current = selectedInstrumentEntries(latestSessionDataRef.current, selectedUutIds, selectedTmdeIds, "uut", uut, uutFnKey, selectedInstrumentAreasRef.current); }}
                              style={functionRowStyle(uutFnKey, {
                                cursor: "pointer",
                              })}
                            >
                              {i === 0 && (
                                <td
                                  rowSpan={spanRows}
                                  className={`cell-description has-order-controls${simplifiedUut ? " instrument-library-expanded-description" : ""}`}
                                  title={formatInstrumentIdentity(uut)}
                                >
                                  {simplifiedUut && renderSpecificationsButton("uut", uut)}
                                  <InstrumentOrderControls instruments={sessionData.uuts || []} functionKey={uutFnKey}
                                    onMoveUp={() => moveInstrument("uut", uut.id, uutFnKey, -1)}
                                    onMoveDown={() => moveInstrument("uut", uut.id, uutFnKey, 1)}
                                  />
                                  <EditableDescriptionCell
                                    name={getUutDescription(uut)}
                                    nickname={uut.nickname}
                                    make={uut.instrument?.manufacturer}
                                    model={uut.instrument?.model}

                                    currentDefinitionId={uut.instrument?.id || uut.libraryInstrumentId || uut.id}
                                    instruments={instruments}
                                    onPickLibrary={(inst) =>
                                      promptLibraryPick("uut", uut.id, inst)
                                    }
                                    onCommit={(field, value) =>
                                      handleUutDescriptionEdit(uut.id, field, value)
                                    }
                                  />
                                </td>
                              )}
                              {renderCustomCellsAfter("uut", uut, "description", 1, visibleRangeRows, i)}
                              {renderRangeRowCells("uut", uut, range, {
                                includeDistribution: false,
                                stateId: uutRowKey,
                                canDeleteRange: true,
                                rangeIndex: index,
                                totalRanges: n,
                                nextRange: visibleRangeRows[i + 1]?.range || null,
                                renderCustomAfter: (anchorKey) =>
                                  renderCustomCellsAfter("uut", uut, anchorKey, 1, visibleRangeRows, i),
                              })}
                              {i === 0 && (
                                <td
                                  rowSpan={spanRows}
                                  className="cell-sync"
                                  style={{ textAlign: "center" }}
                                >
                                  <div className="instrument-row-tools">
                                    <SyncBadge canDemoteSharedInstruments={canDemoteSharedInstruments} item={uut} onSync={() => handleSyncItem("uut", uut)} onDemote={() => handleDemoteItem("uut", uut)} />
                                  </div>
                                </td>
                              )}
                            </tr>
                          );
                        })}
                        {renderInstrumentSources("uut", uut, { rowKey: uutRowKey, functionKey: uutFnKey, activeRange, isSelected })}
                      </React.Fragment>
                    );
                  }

                  return (
                    <React.Fragment key={uutRowKey}>
                      {renderInstrumentDeleteButton("uut", uut, uutFnKey)}
                      <tr
                        className={`instrument-function-row ${isSelected ? "selected-row" : ""} `}
                        onClickCapture={e => { if (isModifiedInstrumentSelection(e)) { handleUutClick(e, uut.id); e.preventDefault(); e.stopPropagation(); } }}
                        onClick={(e) => handleUutClick(e, uut.id)}
                        onContextMenu={(event) =>
                          openInstrumentRowMenu(event, "uut", uut)
                        }
                        draggable={false}


                        onDragStart={handleInstrumentDragStart("uut", uut, uutFnKey)}
                        onDragEnd={handleInstrumentDragEnd}
                        onDragOver={showAreaColumn ? allowInstrumentDrop : undefined}
                        onDrop={
                          showAreaColumn
                            ? handleInstrumentDropOnArea("uut", uutFnKey)
                            : undefined
                        }
                        data-measurement-area={uutFnKey}
                        onDragOverCapture={event => { event.preventDefault(); event.dataTransfer.dropEffect = event.dataTransfer.types?.includes(BUDGET_COMPONENT_MIME) ? "copy" : "move"; }}
                        data-instrument-id={uut.id}
                        onDropCapture={event => { const area = resolveSessionMeasurementAreas(latestSessionDataRef.current).find(area => area.key === uutFnKey); if (area) handleInstrumentDropOnFunction("uut", area, uut.id)(event); }}
                        onPointerDownCapture={event => { if (event.button === 0) instrumentDragSelectionRef.current = selectedInstrumentEntries(latestSessionDataRef.current, selectedUutIds, selectedTmdeIds, "uut", uut, uutFnKey, selectedInstrumentAreasRef.current); }}
                              style={functionRowStyle(uutFnKey, {
                          cursor: "pointer",
                          opacity: draggingInstrumentId === uut.id ? 0.4 : undefined,
                          borderBottom:
                            specRows.length > 1 ? "none" : undefined,
                        })}
                      >
                        <td
                          rowSpan={rowSpan}
                          className={`cell-description has-order-controls${simplifiedUut ? " instrument-library-expanded-description" : ""}`}
                          title={formatInstrumentIdentity(uut)}
                        >
                          {simplifiedUut && renderSpecificationsButton("uut", uut)}
                          <InstrumentOrderControls instruments={sessionData.uuts || []} functionKey={uutFnKey}
                            onMoveUp={() => moveInstrument("uut", uut.id, uutFnKey, -1)}
                            onMoveDown={() => moveInstrument("uut", uut.id, uutFnKey, 1)}
                          />
                          {onSessionSave ? (
                            <EditableDescriptionCell
                              name={getUutDescription(uut)}
                              nickname={uut.nickname}
                              make={uut.instrument?.manufacturer}
                              model={uut.instrument?.model}

                              currentDefinitionId={uut.instrument?.id || uut.libraryInstrumentId || uut.id}
                              instruments={instruments}
                              onPickLibrary={(inst) =>
                                promptLibraryPick("uut", uut.id, inst)
                              }
                              onCommit={(field, value) =>
                                handleUutDescriptionEdit(uut.id, field, value)
                              }
                            />
                          ) : (
                            formatInstrumentIdentity(uut)
                          )}
                        </td>
                        {renderCustomCellsAfter("uut", uut, "description", rowSpan, [{ range: activeRange }])}
                        <td
                          data-range-cell="true"
                          rowSpan={rowSpan}
                          className="cell-value"
                          onContextMenu={(event) =>
                            openRangeRowMenu(
                              event,
                              "uut",
                              uut,
                              visibleRangeRows[0]?.range,
                              visibleRangeRows[0]?.index ?? activeIndex,
                              ranges.length,
                            )
                          }
                          style={{ verticalAlign: "middle" }}
                        >
                          <div className="range-collapsed-cell">
                            {visibleRangeRows.map(({ range, index, key }) => {
                              const rangeKey = rangeIdOf(range);
                              return (
                                <div
                                className="range-stack-row"
                                // Keep the initial synthetic row mounted when it
                                // becomes its first real range; otherwise the
                                // editor loses focus/state during that handoff.
                                key={showAllRanges ? key : `active-${index}`}
                              >
                                <RangeCell
                                  ranges={showAllRanges ? [range] : ranges}
                                  activeIndex={showAllRanges ? 0 : activeIndex}
                                  activeRange={range}
                                  editable={!!onSessionSave}
                                                      onSelect={(idx) =>
                                    setLocalRangeIndices((prev) => ({ ...prev, [uutRowKey]: idx }))
                                  }
                                  onEditBound={(field, value) =>
                                    handleEditRangeBound("uut", uut, rangeKey, field, value)
                                  }
                                  onEditUnit={(value) =>
                                    setRangeUnit("uut", uut, rangeKey, value)
                                  }
                                  onPatchRange={(patch) =>
                                    patchRange("uut", uut, rangeKey, patch)
                                  }
                                  onClearRange={() =>
                                    handleRemoveRange("uut", uut, rangeKey)
                                  }
                                  onEnsureInitialRange={() =>
                                    ensureInitialRange("uut", uut)
                                  }
                                  onOpenTolerance={() =>
                                    openRangeTolerance("uut", uut, range)
                                  }
                                  onAdvanceRange={() => handleAddBlankRange("uut", uut, rangeIdOf(range), { focusNew: true })}
                                  actionsVisible={lastSelectionTarget === "range" && (selectedRangeIds[itemStateKey("uut", uut.id)] || []).some(id => sameId(id, rangeKey))}
                                  onAddRange={() => handleAddBlankRange("uut", uut, rangeIdOf(range))}
                                  onRequestEditAfterExpand={() =>
                                    requestRangeEditAfterExpand("uut", uut, range)
                                  }
                                  onExpandAll={() =>
                                    toggleShowAllRanges("uut", uutRowKey, uut.id)
                                  }
                                />
                                </div>
                              );
                            })}
                          </div>
                        </td>
                        {renderCustomCellsAfter("uut", uut, "range", rowSpan, [{ range: activeRange }])}
                        <td
                          className="cell-tolerance"
                          title={specRows[0]}
                        >
                          <div className={showAllRanges ? "range-stack" : "range-collapsed-cell"}>
                            {visibleRangeRows.map(({ range, key }) => {
                              const rangeKey = rangeIdOf(range);
                              const tolerance = getItemRangeTolerance(uut, rangeKey) || range;
                              return (
                                <div className="range-stack-row" key={key}>
                                  {onSessionSave ? (
                                    <InlineToleranceCell biasRole="uut"
                                      tolerance={tolerance}
                                      activeRange={range}
                                      editable={!!onSessionSave}
                                      showMeasurementStatus
                                      onEditingChange={(editing) => {
                                        if (!editing) return;
                                        setRangeEditingKeys((previous) => {
                                          const next = new Set(previous);
                                          next.delete(itemStateKey("uut", uutRowKey));
                                          return next;
                                        });
                                        setPendingToleranceRangeKey(
                                          `${itemStateKey("uut", uut.id)}:${rangeKey}`,
                                        );
                                        setExpandedRangeKeys((previous) =>
                                          new Set(previous).add(
                                            itemStateKey("uut", uutRowKey),
                                          ),
                                        );
                                      }}
                                      openRequested={
                                        pendingToleranceRangeKey ===
                                        `${itemStateKey("uut", uut.id)}:${rangeKey}`
                                      }
                                      onOpenRequest={() =>
                                        openRangeTolerance("uut", uut, range)
                                      }
                                      onOpenRequestHandled={() =>
                                        setPendingToleranceRangeKey(null)
                                      }
                                      onCommit={(nextTypeKey, component) =>
                                        setRangeToleranceComponent(
                                          "uut",
                                          uut,
                                          range,
                                          nextTypeKey,
                                          component,
                                        )
                                      }
                                    />
                                  ) : (
                                    getUutSpecRows(tolerance, range.unit)[0]
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        </td>
                        {renderCustomCellsAfter("uut", uut, "tolerance", rowSpan, [{ range: activeRange }])}
                        <td
                          rowSpan={rowSpan}
                          className="cell-value"
                          title={formatResolutionLabel(activeRange)}
                        >
                          <div className={showAllRanges ? "range-stack" : "range-collapsed-cell"}>
                            {visibleRangeRows.map(({ range, index, key }) => {
                              const rangeKey = rangeIdOf(range);
                              return (
                                <div
                                className="range-stack-row"
                                key={showAllRanges ? key : `active-${index}`}
                              >
                                {onSessionSave ? (
                                  <ResolutionCellInput
                                    value={range?.resolution ?? range?.measuringResolution}
                                    unit={range?.resolutionUnit ?? range?.measuringResolutionUnit}
                                    fallbackUnit={range?.unit}
                                    distribution={range?.resolutionDistribution ?? range?.measuringResolutionDistribution}
                                    openRequested={
                                      pendingResolutionRangeKey ===
                                      `${itemStateKey("uut", uut.id)}:${rangeKey}`
                                    }
                                    onOpenRequest={() =>
                                      setPendingResolutionRangeKey(
                                        `${itemStateKey("uut", uut.id)}:${rangeKey}`,
                                      )
                                    }
                                    onOpenRequestHandled={() =>
                                      setPendingResolutionRangeKey(null)
                                    }
                                    onCommit={(v) =>
                                      setRangeResolution("uut", uut, rangeKey, v)
                                    }
                                    onCommitUnit={(value) =>
                                      setRangeResolutionUnit("uut", uut, rangeKey, value)
                                    }
                                    onCommitDistribution={(value) =>
                                      setRangeResolutionDistribution("uut", uut, rangeKey, value)
                                    }
                                  />
                                ) : (
                                  formatResolutionLabel(range)
                                )}
                                </div>
                              );
                            })}
                          </div>
                        </td>
                        {renderCustomCellsAfter("uut", uut, "resolution", rowSpan, [{ range: activeRange }])}
                        <td
                          rowSpan={rowSpan}
                          className="cell-sync"
                          style={{ textAlign: "center" }}
                        >
                          <div className="instrument-row-tools">
                            <SyncBadge canDemoteSharedInstruments={canDemoteSharedInstruments} item={uut} onSync={() => handleSyncItem("uut", uut)} onDemote={() => handleDemoteItem("uut", uut)} />
                          </div>
                        </td>
                      </tr>
                      {!onSessionSave && specRows.slice(1).map((specComp, sIdx) => (
                        <tr
                          key={`${uut.id}-spec-${sIdx}`}
                          className={`instrument-function-row spec-row ${isSelected ? "selected-spec-row" : ""} `}
                          data-measurement-area={uutFnKey}
                        onDragOverCapture={event => { event.preventDefault(); event.dataTransfer.dropEffect = event.dataTransfer.types?.includes(BUDGET_COMPONENT_MIME) ? "copy" : "move"; }}
                        data-instrument-id={uut.id}
                        onDropCapture={event => { const area = resolveSessionMeasurementAreas(latestSessionDataRef.current).find(area => area.key === uutFnKey); if (area) handleInstrumentDropOnFunction("uut", area, uut.id)(event); }}
                        onPointerDownCapture={event => { if (event.button === 0) instrumentDragSelectionRef.current = selectedInstrumentEntries(latestSessionDataRef.current, selectedUutIds, selectedTmdeIds, "uut", uut, uutFnKey, selectedInstrumentAreasRef.current); }}
                              style={functionRowStyle(uutFnKey, {
                            cursor: "pointer",
                          })}
                          onClickCapture={e => { if (isModifiedInstrumentSelection(e)) { handleUutClick(e, uut.id); e.preventDefault(); e.stopPropagation(); } }}
                        onClick={(e) => handleUutClick(e, uut.id)}
                        >
                          <td
                            className="cell-tolerance"
                            title={specComp}
                          >
                            {specComp}
                          </td>
                        </tr>
                      ))}
                    </React.Fragment>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
        </InstrumentTableViewport>
        {groupedUutRows.length === 0 && <MeasurementAreaEmptyHint />}
        <InstrumentTableHeightHandle kind="uut" sizing={uutTableHeight} />
      </div>}

      {/* TMDE TABLE */}
      <div className="panel-card">
        {libraryMode ? libraryToolbar?.(() => handleAddInstrumentToFunction("tmde", { name: "" })) : (
        <div className="panel-card-header instrument-panel-card-header">
          <div className="panel-card-title">
            <FontAwesomeIcon icon={faTools} />
            <span>Test, Measurement, and Diagnostic Equipment</span>
          </div>
          <div className="panel-card-actions">
            <InstrumentTableViewMenu kind="tmde" value={tmdeView} onChange={changeTmdeView} showMeasurementAreas={false} />
            <MeasurementAreaEntry kind="tmde" onAdd={handleAddFunction} />
          </div>
        </div>
        )}
        <InstrumentTableViewport enabled={Boolean(onSessionSave) && !libraryMode} scrollable={libraryMode}>
        <div
          ref={tmdeTableHeight.containerRef}
          className="panel-table-container instrument-panel-table-container"
          data-tour="tmde-table"
          {...(libraryReviewMode ? {
            onDragStartCapture: cancelReviewDrag, onDragOverCapture: cancelReviewDrag, onDropCapture: cancelReviewDrag,
          } : libraryInstrumentDropHandlers(latestSessionDataRef, onSessionSave, "tmde", sessionData.id === "instrument-library"))}
          style={tmdeTableHeight.containerStyle}
        >
          <table
            onMouseDownCapture={event => { if (event.shiftKey || event.ctrlKey || event.metaKey) event.preventDefault(); }}
            data-selection-mode={lastSelectionTarget === "range" ? "range" : "instrument"}
            className={`instrument-summary-table industry-table equipment-summary-table instrument-equipment-table${libraryMode && !libraryExpandedIds.length ? " instrument-library-names-only" : ""}`}
            style={{
              tableLayout: "fixed",
              width: tmdeTableColumns.tableWidth,
              minWidth: `${tmdeTableColumns.minimumTableWidth}px`,
            }}
          >
            {(!libraryMode || libraryExpandedIds.length > 0) && <><InstrumentTableColgroup
              kind="tmde"
              customColumns={customColumnsFor("tmde")}
              columns={tmdeTableColumns}
            />
            <InstrumentTableHeader
              kind="tmde"
              libraryMode={libraryMode}
              libraryRenderColumnHeader={libraryRenderColumnHeader}
              qualifierNames={libraryMode ? instrumentQualifierNames(libraryColumnItems) : sessionData.qualifierColumnNames?.tmde || []}
              qualifierEditNames={libraryMode ? Array.from({ length: instrumentQualifierDepth(libraryColumnItems) }, (_, index) => libraryQualifierOwner(index)?.instrument?.qualifierColumnNames?.[index]) : undefined}
              onRenameQualifier={libraryReviewMode ? undefined : (index, name) => { if (libraryMode) { renameLibraryQualifier(index, name); return; } const names = [...(sessionData.qualifierColumnNames?.tmde || [])]; names[index] = name; onSessionSave({ ...sessionData, qualifierColumnNames: { ...sessionData.qualifierColumnNames, tmde: names } }); }}
              customColumns={customColumnsFor("tmde")}
              columns={tmdeTableColumns}
              renderCustomColumnHeader={renderCustomColumnHeader}
              onInsertAfter={tmdeNamesOnly || libraryReviewMode ? undefined : (columnKey) => requestCustomColumn("tmde", columnKey)}
            /></>}
            {libraryMode && !libraryExpandedIds.length && <>
              <colgroup><col /><col style={{ "--instrument-live-column-width": "190px" }} /><col style={{ "--instrument-live-column-width": "80px" }} /></colgroup>
              <thead><tr><th data-instrument-column="description">{libraryRenderColumnHeader?.("description", "Description") || "Description"}</th><th data-instrument-column="notes">Notes</th><th className="cell-sync" data-instrument-column="sync">{libraryRenderColumnHeader?.("sync", "Status") || "Status"}</th></tr></thead>
            </>}
            <tbody>
              {groupedTmdeRows.length === 0 ? (libraryMode ? (
                <tr className="panel-empty-row">
                  <td colSpan={!libraryExpandedIds.length ? 3 : tmdeTableColumns.keys.length}>
                    <span>{libraryEmptyMessage || (libraryReviewMode ? "No instruments are awaiting validation." : "No instruments match. Add an instrument or adjust your search.")}</span>
                  </td>
                </tr>
              ) : null) : (
                groupedTmdeRows.map((row) => {
                  if (row.type === "function") {
                    return renderFunctionHeaderRow(
                      "tmde",
                      row.fn,
                      tmdeTableColumns.keys.length,
                    );
                  }

                  const tmde = row.item;
                  const idx = row.index;
                  const tmdeRowKey = row.rowKey ?? tmde.id;
                  const tmdeFnKey = row.functionKey ?? null;
                  if (simplifiedTmde && !specificationsExpanded("tmde", tmde)) return renderSimplifiedInstrument("tmde", tmde, tmdeRowKey, tmdeFnKey);
                  if (libraryMode && !libraryExpandedIds.includes(tmde.id)) {
                    const name = formatInstrumentIdentity(tmde, "Untitled instrument");
                    return <React.Fragment key={tmdeRowKey}>
                      {renderInstrumentDeleteButton("tmde", tmde, tmdeFnKey)}
                      <tr data-instrument-id={tmde.id} data-measurement-area={tmdeFnKey} style={functionRowStyle(tmdeFnKey)} draggable={false}
                        onDragStart={event => onLibraryDragStart?.(event, tmde.id)}
                        onContextMenu={event => openInstrumentRowMenu(event, "tmde", tmde)}
                        onClick={event => {
                          if (event.target.closest('button:not(.instrument-library-name), input, select, a')) return;
                          handleTmdeClick(event, tmde.id, true);
                          if (event.detail > 0) event.currentTarget.closest('table')?.querySelector('.instrument-library-name:focus')?.blur();
                        }}
                        className={`instrument-function-row instrument-library-name-row${selectedTmdeIds.includes(tmde.id) ? " selected-row" : ""}`}>
                      <td className="cell-description" colSpan={!libraryExpandedIds.length ? 1 : tmdeTableColumns.keys.length - 2}>
                        <div className="instrument-library-description">
                          <div className="instrument-library-name-and-range">
                            <button className="instrument-library-name" aria-pressed={selectedTmdeIds.includes(tmde.id)} aria-label={`Select instrument ${name}`}>{name}</button>
                            <InstrumentRangeMenu item={tmde} contextKey={sessionData.id} qualifierNames={sessionData.qualifierColumnNames?.tmde} closeOnAncestorScroll />
                          </div>
                          {libraryRenderSpecifications?.(tmde.id)}
                        </div>
                      </td>
                      {renderLibraryNotesCell(tmde)}
                      <td className="cell-sync">
                        <div className="instrument-row-tools">
                          {renderTmdeSyncBadge(tmde)}
                          {renderInstrumentDeleteButton("tmde", tmde, tmdeFnKey, true)}
                        </div>
                      </td>
                    </tr></React.Fragment>;
                  }
                  const resolution = resolveUutRangeHelper(
                    tmde,
                    { [tmde.id]: tmdeRangeIndices[tmdeRowKey] },
                    null,
                    null,
                    null,
                  );
                  const { ranges, activeIndex, activeRange } = resolution;
                  const activeTolerance =
                    getItemRangeTolerance(tmde, rangeIdOf(activeRange)) || activeRange;
                  const specRows = getSpecRows(activeTolerance, activeRange.unit);
                  const rowSpan = onSessionSave
                    ? 1
                    : specRows.length > 0
                      ? specRows.length
                      : 1;
                  const isSelected = selectedTmdeIds.includes(tmde.id);
                  const showAllRanges = isShowingAllRanges("tmde", tmdeRowKey) || hasBlankRange(ranges) || instrumentUncertaintySources(tmde).length > 0;
                  const visibleRangeRows = getVisibleRangeRows(
                    ranges,
                    activeIndex,
                    activeRange,
                    showAllRanges,
                  );

                  // Expanded "view all ranges": one real <tr> per range (see the
                  // UUT block above for the rationale). TMDE adds the Distribution
                  // per-range cell.
                  if (libraryReviewMode || showAllRanges || visibleRangeRows.length > 1 || ranges.length === 1) {
                    const n = visibleRangeRows.length;
                    const sources = instrumentUncertaintySources(tmde);
                    const spanRows = n + sources.length;
                    const activeRangeIndex = tmdeRangeIndices[tmdeRowKey] ?? activeIndex;
                    return (
                      <React.Fragment key={tmdeRowKey || idx}>
                        {renderInstrumentDeleteButton("tmde", tmde, tmdeFnKey)}
                        {visibleRangeRows.map(({ range, index, key }, i) => {
                          const isActiveRange = isSelected && index === activeRangeIndex;
                          return (
                            <tr
                              key={key}
                              data-range-group={itemStateKey("tmde", tmdeRowKey)}
                              data-selection-key={itemStateKey("tmde", tmde.id)}
                              data-range-id={String(rangeIdOf(range))}
                              data-range-selected={selectedRangeIds[itemStateKey("tmde", tmde.id)] ? selectedRangeIds[itemStateKey("tmde", tmde.id)].some(id => sameId(id, rangeIdOf(range))) : isSelected}
                              onClickCapture={event => { if (event.ctrlKey || event.metaKey || event.shiftKey) { event.preventDefault(); event.stopPropagation(); } }}
                              className={`instrument-function-row inline-range-row${i === 0 ? " inline-range-row--first" : ""}${isSelected ? " instrument-selected" : ""}${isActiveRange ? " is-active-range" : ""}${isSelected && (selectedRangeIds[itemStateKey("tmde", tmde.id)] || []).some((id) => sameId(id, rangeIdOf(range))) ? " is-selected-range" : ""} `}
                              onContextMenu={(event) =>
                                openInstrumentRowMenu(event, "tmde", tmde)
                              }
                              onMouseDownCapture={(e) =>
                                selectRangeRow(e, "tmde", tmde, index, rangeIdOf(range), tmdeRowKey)
                              }
                              draggable={false}


                              onDragStart={handleInstrumentDragStart("tmde", tmde, tmdeFnKey)}
                              onDragEnd={handleInstrumentDragEnd}
                              data-measurement-area={tmdeFnKey}
                        onDragOverCapture={event => { event.preventDefault(); event.dataTransfer.dropEffect = event.dataTransfer.types?.includes(BUDGET_COMPONENT_MIME) ? "copy" : "move"; }}
                        data-instrument-id={tmde.id}
                        onDropCapture={event => { const area = resolveSessionMeasurementAreas(latestSessionDataRef.current).find(area => area.key === tmdeFnKey); if (area) handleInstrumentDropOnFunction("tmde", area, tmde.id)(event); }}
                        onPointerDownCapture={event => { if (event.button === 0) instrumentDragSelectionRef.current = selectedInstrumentEntries(latestSessionDataRef.current, selectedUutIds, selectedTmdeIds, "tmde", tmde, tmdeFnKey, selectedInstrumentAreasRef.current); }}
                              style={functionRowStyle(tmdeFnKey, {
                                cursor: "pointer",
                              })}
                            >
                              {i === 0 && (
                                <td
                                  rowSpan={spanRows}
                                  className={`cell-description${libraryMode ? "" : " has-order-controls"}${libraryMode || simplifiedTmde ? " instrument-library-expanded-description" : ""}`}
                                  title={tmde.name}
                                >
                                  {libraryMode ? libraryRenderSpecifications?.(tmde.id) : simplifiedTmde && renderSpecificationsButton("tmde", tmde)}
                                  {!libraryMode && <InstrumentOrderControls instruments={sessionData.tmdes || []} functionKey={tmdeFnKey}
                                    onMoveUp={() => moveInstrument("tmde", tmde.id, tmdeFnKey, -1)}
                                    onMoveDown={() => moveInstrument("tmde", tmde.id, tmdeFnKey, 1)}
                                  />}
                                  <EditableDescriptionCell readOnly={libraryReviewMode}
                                    name={tmde.name}
                                    nickname={tmde.nickname}
                                    make={tmde.instrument?.manufacturer}
                                    model={tmde.instrument?.model}

                                    currentDefinitionId={tmde.instrument?.id || tmde.libraryInstrumentId || tmde.id}
                                    instruments={instruments}
                                    onPickLibrary={libraryMode ? undefined : (inst) =>
                                      promptLibraryPick("tmde", tmde.id, inst)
                                    }
                                    onCommit={(field, value) =>
                                      handleTmdeDescriptionEdit(tmde.id, field, value)
                                    }
                                  />
                                </td>
                              )}
                              {renderCustomCellsAfter("tmde", tmde, "description", 1, visibleRangeRows, i)}
                              {renderRangeRowCells("tmde", tmde, range, {
                                includeDistribution: true,
                                stateId: tmdeRowKey,
                                canDeleteRange: true,
                                rangeIndex: index,
                                totalRanges: n,
                                nextRange: visibleRangeRows[i + 1]?.range || null,
                                renderCustomAfter: (anchorKey) =>
                                  renderCustomCellsAfter("tmde", tmde, anchorKey, 1, visibleRangeRows, i),
                              })}
                              {i === 0 && renderLibraryNotesCell(tmde, spanRows)}
                              {i === 0 && (
                                <td
                                  rowSpan={spanRows}
                                  className="cell-sync"
                                  style={{ textAlign: "center" }}
                                >
                                  <div className="instrument-row-tools">
                                    {renderTmdeSyncBadge(tmde)}
                                    {libraryMode && renderInstrumentDeleteButton("tmde", tmde, tmdeFnKey, true)}
                                  </div>
                                </td>
                              )}
                            </tr>
                          );
                        })}
                        {renderInstrumentSources("tmde", tmde, { rowKey: tmdeRowKey, functionKey: tmdeFnKey, activeRange, isSelected })}
                      </React.Fragment>
                    );
                  }

                  return (
                    <React.Fragment key={tmdeRowKey || idx}>
                      {renderInstrumentDeleteButton("tmde", tmde, tmdeFnKey)}
                      <tr
                        className={`instrument-function-row ${isSelected ? "selected-row" : ""} `}
                        onClickCapture={e => { if (isModifiedInstrumentSelection(e)) { handleTmdeClick(e, tmde.id); e.preventDefault(); e.stopPropagation(); } }}
                        onClick={(e) => handleTmdeClick(e, tmde.id)}
                        onContextMenu={(event) =>
                          openInstrumentRowMenu(event, "tmde", tmde)
                        }
                        draggable={false}


                        onDragStart={handleInstrumentDragStart("tmde", tmde, tmdeFnKey)}
                        onDragEnd={handleInstrumentDragEnd}
                        onDragOver={showAreaColumn ? allowInstrumentDrop : undefined}
                        onDrop={
                          showAreaColumn
                            ? handleInstrumentDropOnArea("tmde", tmdeFnKey)
                            : undefined
                        }
                        data-measurement-area={tmdeFnKey}
                        onDragOverCapture={event => { event.preventDefault(); event.dataTransfer.dropEffect = event.dataTransfer.types?.includes(BUDGET_COMPONENT_MIME) ? "copy" : "move"; }}
                        data-instrument-id={tmde.id}
                        onDropCapture={event => { const area = resolveSessionMeasurementAreas(latestSessionDataRef.current).find(area => area.key === tmdeFnKey); if (area) handleInstrumentDropOnFunction("tmde", area, tmde.id)(event); }}
                        onPointerDownCapture={event => { if (event.button === 0) instrumentDragSelectionRef.current = selectedInstrumentEntries(latestSessionDataRef.current, selectedUutIds, selectedTmdeIds, "tmde", tmde, tmdeFnKey, selectedInstrumentAreasRef.current); }}
                              style={functionRowStyle(tmdeFnKey, {
                          cursor: "pointer",
                          opacity: draggingInstrumentId === tmde.id ? 0.4 : undefined,
                          borderBottom:
                            specRows.length > 1 ? "none" : undefined,
                        })}
                      >
                        <td
                          rowSpan={rowSpan}
                          className={`cell-description${libraryMode ? "" : " has-order-controls"}${libraryMode || simplifiedTmde ? " instrument-library-expanded-description" : ""}`}
                          title={tmde.name}
                        >
                          {libraryMode ? libraryRenderSpecifications?.(tmde.id) : simplifiedTmde && renderSpecificationsButton("tmde", tmde)}
                          {!libraryMode && <InstrumentOrderControls instruments={sessionData.tmdes || []} functionKey={tmdeFnKey}
                            onMoveUp={() => moveInstrument("tmde", tmde.id, tmdeFnKey, -1)}
                            onMoveDown={() => moveInstrument("tmde", tmde.id, tmdeFnKey, 1)}
                          />}
                          {onSessionSave ? (
                            <EditableDescriptionCell
                              name={tmde.name}
                              nickname={tmde.nickname}
                              make={tmde.instrument?.manufacturer}
                              model={tmde.instrument?.model}

                              currentDefinitionId={tmde.instrument?.id || tmde.libraryInstrumentId || tmde.id}
                              instruments={instruments}
                              onPickLibrary={libraryMode ? undefined : (inst) =>
                                promptLibraryPick("tmde", tmde.id, inst)
                              }
                              onCommit={(field, value) =>
                                handleTmdeDescriptionEdit(tmde.id, field, value)
                              }
                            />
                          ) : (
                            <>
                              <div style={{ fontWeight: 600 }}>{tmde.nickname || tmde.name}</div>
                              {tmde.instrument && (
                                <div
                                  style={{
                                    fontSize: "0.8rem",
                                    color: "var(--text-color-muted)",
                                    marginTop: "2px",
                                  }}
                                >
                                  {tmde.instrument.manufacturer}{" "}
                                  {tmde.instrument.model}
                                </div>
                              )}
                            </>
                          )}
                        </td>
                        {renderCustomCellsAfter("tmde", tmde, "description", rowSpan, [{ range: activeRange }])}
                        <td
                          data-range-cell="true"
                          rowSpan={rowSpan}
                          className="cell-value"
                          onContextMenu={(event) =>
                            openRangeRowMenu(
                              event,
                              "tmde",
                              tmde,
                              visibleRangeRows[0]?.range,
                              visibleRangeRows[0]?.index ?? activeIndex,
                              ranges.length,
                            )
                          }
                          style={{ verticalAlign: "middle" }}
                        >
                          <div className="range-collapsed-cell">
                            {visibleRangeRows.map(({ range, index, key }) => {
                              const rangeKey = rangeIdOf(range);
                              return (
                                <div
                                className="range-stack-row"
                                key={showAllRanges ? key : `active-${index}`}
                              >
                                <RangeCell
                                  ranges={showAllRanges ? [range] : ranges}
                                  activeIndex={showAllRanges ? 0 : activeIndex}
                                  activeRange={range}
                                  editable={!!onSessionSave}
                                                      onSelect={(idx) =>
                                    setTmdeRangeIndices((prev) => ({ ...prev, [tmdeRowKey]: idx }))
                                  }
                                  onEditBound={(field, value) =>
                                    handleEditRangeBound("tmde", tmde, rangeKey, field, value)
                                  }
                                  onEditUnit={(value) =>
                                    setRangeUnit("tmde", tmde, rangeKey, value)
                                  }
                                  onPatchRange={(patch) =>
                                    patchRange("tmde", tmde, rangeKey, patch)
                                  }
                                  onClearRange={() =>
                                    handleRemoveRange("tmde", tmde, rangeKey)
                                  }
                                  onEnsureInitialRange={() =>
                                    ensureInitialRange("tmde", tmde)
                                  }
                                  onOpenTolerance={() =>
                                    openRangeTolerance("tmde", tmde, range)
                                  }
                                  onAdvanceRange={() => handleAddBlankRange("tmde", tmde, rangeIdOf(range), { focusNew: true })}
                                  actionsVisible={lastSelectionTarget === "range" && (selectedRangeIds[itemStateKey("tmde", tmde.id)] || []).some(id => sameId(id, rangeKey))}
                                  onAddRange={() => handleAddBlankRange("tmde", tmde, rangeIdOf(range))}
                                  onRequestEditAfterExpand={() =>
                                    requestRangeEditAfterExpand("tmde", tmde, range)
                                  }
                                  onExpandAll={() =>
                                    toggleShowAllRanges("tmde", tmdeRowKey, tmde.id)
                                  }
                                />
                                </div>
                              );
                            })}
                          </div>
                        </td>
                        {renderCustomCellsAfter("tmde", tmde, "range", rowSpan, [{ range: activeRange }])}
                        <td
                          className="cell-tolerance"
                          title={specRows[0]}
                        >
                          <div className={showAllRanges ? "range-stack" : "range-collapsed-cell"}>
                            {visibleRangeRows.map(({ range, key }) => {
                              const rangeKey = rangeIdOf(range);
                              const tolerance = getItemRangeTolerance(tmde, rangeKey) || range;
                              return (
                                <div className="range-stack-row" key={key}>
                                  {onSessionSave ? (
                                    <InlineToleranceCell biasRole="tmde"
                                      onAddSecondary={type => addInstrumentSource(tmde, type, range)}
                                      tolerance={tolerance}
                                      activeRange={range}
                                      editable={!!onSessionSave}
                                      onEditingChange={(editing) => {
                                        if (!editing) return;
                                        setRangeEditingKeys((previous) => {
                                          const next = new Set(previous);
                                          next.delete(itemStateKey("tmde", tmdeRowKey));
                                          return next;
                                        });
                                        setPendingToleranceRangeKey(
                                          `${itemStateKey("tmde", tmde.id)}:${rangeKey}`,
                                        );
                                        setExpandedRangeKeys((previous) =>
                                          new Set(previous).add(
                                            itemStateKey("tmde", tmdeRowKey),
                                          ),
                                        );
                                      }}
                                      openRequested={
                                        pendingToleranceRangeKey ===
                                        `${itemStateKey("tmde", tmde.id)}:${rangeKey}`
                                      }
                                      onOpenRequest={() =>
                                        openRangeTolerance("tmde", tmde, range)
                                      }
                                      onOpenRequestHandled={() =>
                                        setPendingToleranceRangeKey(null)
                                      }
                                      onCommit={(nextTypeKey, component) =>
                                        setRangeToleranceComponent(
                                          "tmde",
                                          tmde,
                                          range,
                                          nextTypeKey,
                                          component,
                                        )
                                      }
                                    />
                                  ) : (
                                    getSpecRows(tolerance, range.unit)[0]
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        </td>
                        {renderCustomCellsAfter("tmde", tmde, "tolerance", rowSpan, [{ range: activeRange }])}
                        <td
                          rowSpan={rowSpan}
                          className="cell-distribution"
                          title="Spec band distribution"
                          style={{ verticalAlign: "middle" }}
                        >
                          <div className={showAllRanges ? "range-stack" : "range-collapsed-cell"}>
                            {visibleRangeRows.map(({ range, key }) => {
                              const rangeKey = rangeIdOf(range);
                              const tolerance = getItemRangeTolerance(tmde, rangeKey) || range;
                              return (
                                <div className="range-stack-row" key={key}>
                                  <InlineDistributionCell
                                    divisor={getBandDistDivisor(tolerance)}
                                    editable={!!onSessionSave}
                                    onChange={(value) =>
                                      setRangeBandDistribution("tmde", tmde, rangeKey, value)
                                    }
                                  />
                                </div>
                              );
                            })}
                          </div>
                        </td>
                        {renderCustomCellsAfter("tmde", tmde, "distribution", rowSpan, [{ range: activeRange }])}
                        <td
                          rowSpan={rowSpan}
                          className="cell-value"
                          title={formatResolutionLabel(activeRange)}
                        >
                          <div className={showAllRanges ? "range-stack" : "range-collapsed-cell"}>
                            {visibleRangeRows.map(({ range, key }) => {
                              const rangeKey = rangeIdOf(range);
                              return (
                                <div className="range-stack-row" key={key}>
                                {onSessionSave ? (
                                  <ResolutionCellInput
                                    value={range?.resolution ?? range?.measuringResolution}
                                    unit={range?.resolutionUnit ?? range?.measuringResolutionUnit}
                                    fallbackUnit={range?.unit}
                                    distribution={range?.resolutionDistribution ?? range?.measuringResolutionDistribution}
                                    openRequested={
                                      pendingResolutionRangeKey ===
                                      `${itemStateKey("tmde", tmde.id)}:${rangeKey}`
                                    }
                                    onOpenRequest={() =>
                                      setPendingResolutionRangeKey(
                                        `${itemStateKey("tmde", tmde.id)}:${rangeKey}`,
                                      )
                                    }
                                    onOpenRequestHandled={() =>
                                      setPendingResolutionRangeKey(null)
                                    }
                                    onCommit={(v) =>
                                      setRangeResolution("tmde", tmde, rangeKey, v)
                                    }
                                    onCommitUnit={(value) =>
                                      setRangeResolutionUnit("tmde", tmde, rangeKey, value)
                                    }
                                    onCommitDistribution={(value) =>
                                      setRangeResolutionDistribution("tmde", tmde, rangeKey, value)
                                    }
                                  />
                                ) : (
                                  formatResolutionLabel(range)
                                )}
                                </div>
                              );
                            })}
                          </div>
                        </td>
                        {renderCustomCellsAfter("tmde", tmde, "resolution", rowSpan, [{ range: activeRange }])}
                        {renderLibraryNotesCell(tmde, rowSpan)}
                        <td
                          rowSpan={rowSpan}
                          className="cell-sync"
                          style={{ textAlign: "center" }}
                        >
                          <div className="instrument-row-tools">
                            {renderTmdeSyncBadge(tmde)}
                            {libraryMode && renderInstrumentDeleteButton("tmde", tmde, tmdeFnKey, true)}
                          </div>
                        </td>
                      </tr>
                      {!onSessionSave && specRows.slice(1).map((specComp, sIdx) => (
                        <tr
                          key={`${tmde.id}-spec-${sIdx}`}
                          className={`instrument-function-row spec-row ${isSelected ? "selected-spec-row" : ""} `}
                          data-measurement-area={tmdeFnKey}
                        onDragOverCapture={event => { event.preventDefault(); event.dataTransfer.dropEffect = event.dataTransfer.types?.includes(BUDGET_COMPONENT_MIME) ? "copy" : "move"; }}
                        data-instrument-id={tmde.id}
                        onDropCapture={event => { const area = resolveSessionMeasurementAreas(latestSessionDataRef.current).find(area => area.key === tmdeFnKey); if (area) handleInstrumentDropOnFunction("tmde", area, tmde.id)(event); }}
                        onPointerDownCapture={event => { if (event.button === 0) instrumentDragSelectionRef.current = selectedInstrumentEntries(latestSessionDataRef.current, selectedUutIds, selectedTmdeIds, "tmde", tmde, tmdeFnKey, selectedInstrumentAreasRef.current); }}
                              style={functionRowStyle(tmdeFnKey, {
                            cursor: "pointer",
                          })}
                          onClickCapture={e => { if (isModifiedInstrumentSelection(e)) { handleTmdeClick(e, tmde.id); e.preventDefault(); e.stopPropagation(); } }}
                        onClick={(e) => handleTmdeClick(e, tmde.id)}
                        >
                          <td
                            className="cell-tolerance"
                            title={specComp}
                          >
                            {specComp}
                          </td>
                        </tr>
                      ))}
                    </React.Fragment>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
        </InstrumentTableViewport>
        {!libraryMode && groupedTmdeRows.length === 0 && <MeasurementAreaEmptyHint />}
        <InstrumentTableHeightHandle kind="tmde" sizing={tmdeTableHeight} />
      </div>

      <ContextMenu menu={rowMenu} coordinateSpace="viewport" onClose={() => setRowMenu(null)} />

      <InstrumentTypeBDialog target={typeBEditor} session={sessionData} library={instruments} readOnly={libraryReviewMode} onSave={persistInlineItem} onClose={() => setTypeBEditor(null)} />
                                </div>
                              );
};

const DetailWorkspaceSectionToggle = ({
  label,
  collapsed,
  onToggle,
  sectionId,
  canReorder = false,
  isDragging = false,
  isDropTarget = false,
  onDragStart,
  onDragEnter,
  onDragOver,
  onDrop,
  onDragEnd,
  style,
  className = "",
}) => (
  <div
    className={`detail-workspace-section-toggle${
      canReorder ? " is-reorderable" : ""
    }${isDragging ? " is-dragging" : ""}${
      isDropTarget ? " is-drop-target" : ""
    } ${className}`.trim()}
    data-detail-section={sectionId}
    onDragEnter={onDragEnter}
    onDragOver={onDragOver}
    onDrop={onDrop}
    style={style}
  >
    <span className="detail-workspace-section-label" draggable={canReorder}
      onDragStart={onDragStart} onDragEnd={onDragEnd}
      title={canReorder ? `Reorder ${label}` : undefined}
      aria-grabbed={canReorder ? isDragging : undefined}>{label}</span>
    <span className="detail-workspace-section-rule" aria-hidden="true" />
    <button type="button" className="detail-workspace-collapse-button" onClick={onToggle}
      aria-expanded={!collapsed} aria-label={`${collapsed ? "Expand" : "Collapse"} ${label} section`}>
    <FontAwesomeIcon
      className="detail-workspace-section-chevron"
      icon={collapsed ? faChevronRight : faChevronDown}
      size="xs"
    />
    </button>
  </div>
);

function DetailedView({
  canDemoteSharedInstruments = false,
  testPointData,
  sessionData,
  onSessionSave,
  onSaveInstrument,
  onDeleteLibraryInstrument,
  onInstrumentSynced,
  instruments = [],
  calcResults,
  calculationError,
  uutNominal: rawUutNominal,
  uutToleranceData: propUutToleranceData,
  tmdeTolerancesData,
  onAddManualComponent,
  newDynamicComponentId,
  onDynamicEditorOpened,
  onEditManualComponent,
  onRemoveComponent,
  onInlineUutUpdate,
  onInlineTmdeUpdate,
  onBudgetRowContextMenu,
  onShowDerivedBreakdown,
  isDerivedBreakdownOpen = false,
  isCorrelationOpen = false,
  onShowRiskBreakdown,
  showContribution,
  setShowContribution,
  onOpenRepeatability,
  onOpenCorrelation,
  onUpdateTestPoint,
  riskResults,
  setNotification,
  showToast,
  onToggleUut,
  activeRangeIndices = {},
  onRangeSelectionChange,

  // Custom equation library (global, persisted like the instrument library)
  customEquations = [],
  onLoadCustomEquations,
  customEquationsLoadState,
  onSaveCustomEquation,
  onDeleteCustomEquation,

  // NEW PROPS FOR ACTIONS
  onDeleteUut,
  onDeleteTmdeDefinition,
  onApplyToSessionPoints,
  collapsedFunctionKeys,
  setCollapsedFunctionKeys,
  keyboardShortcutsEnabled = true,
  onInstrumentSelection: onWorkspaceInstrumentSelection = () => {},
}) {
  const uutNominal = useMemo(() => rawUutNominal ? { ...rawUutNominal, qualifier: testPointData.testPointInfo?.qualifier } : rawUutNominal, [rawUutNominal, testPointData.testPointInfo?.qualifier]);
  const onInstrumentSelection = () => { claimWorkspaceSelection("instruments"); onWorkspaceInstrumentSelection(); };
  sessionData = useMemo(() => migrateMeasurementAreas(sessionData), [sessionData]);
  const getRangeView = useMemo(() => createInstrumentRangeViewCache(), [sessionData.uuts, sessionData.tmdes]);
  const latestSessionDataRef = useRef(sessionData);
  latestSessionDataRef.current = sessionData;
  const [typeBEditor, setTypeBEditor] = useState(null);
  const [isSymbolMenuOpen, setIsSymbolMenuOpen] = useState(false);
  const [symbolMenuPosition, setSymbolMenuPosition] = useState({
    top: 0,
    left: 0,
  });
  const [tmdeRangeIndices, setTmdeRangeIndices] = useState({});
  // Declared here (alongside the other range-index state) so it precedes the
  // keydown effect that lists it as a dependency — otherwise referencing it in
  // the deps array hits a temporal dead zone during render.
  const [localRangeIndices, setLocalRangeIndices] = useState({});
  const [expandedRangeKeys, setExpandedRangeKeys] = useState(() => new Set());
  const [rangeEditingKeys, setRangeEditingKeys] = useState(() => new Set());
  const [pendingToleranceRangeKey, setPendingToleranceRangeKey] = useState(null);
  const [pendingResolutionRangeKey, setPendingResolutionRangeKey] = useState(null);
  const [pendingRangeEditKey, setPendingRangeEditKey] = useState(null);
  const [pendingQualifierEditKey, setPendingQualifierEditKey] = useState(null);
  const rangeClickGroupRef = useRef(null);
  // --- NEW: Local Selection State ---
  const [selectedUutIds, setSelectedUutIds] = useState([]);
  const [selectedTmdeIds, setSelectedTmdeIds] = useState([]);
  const [selectedRangeIds, setSelectedRangeIds] = useState({});
  const rangeSelectionAnchorRef = useRef(null);
  const clipboardDepthRef = useRef(0);
  const [lastSelectionTarget, setLastSelectionTarget] = useState(null);
  const uutSelectionAnchorRef = useRef(null);
  const tmdeSelectionAnchorRef = useRef(null);

  useEffect(() => {
    if (!keyboardShortcutsEnabled) return undefined;
    const clearSelection = (event) => {
      if (event.key !== "Escape" || event.defaultPrevented || event.target.closest?.('.floating-window-content, [role="dialog"], .inline-unit-menu, .context-menu')) return;
      setSelectedUutIds([]);
      setSelectedTmdeIds([]);
      setSelectedRangeIds({});
      setLastSelectionTarget(null);
      uutSelectionAnchorRef.current = null;
      tmdeSelectionAnchorRef.current = null;
    };
    window.addEventListener("keydown", clearSelection, true);
    return () => window.removeEventListener("keydown", clearSelection, true);
  }, [keyboardShortcutsEnabled, setSelectedUutIds]);

  const [uutView, changeUutView] = useInstrumentTableView(sessionData, "uut");
  const [tmdeView, changeTmdeView] = useInstrumentTableView(sessionData, "tmde");
  const showIrrelevantUutFunctions = uutView.showAll;
  const showIrrelevantTmdeFunctions = tmdeView.showAll;
  const [expandedSpecifications, setExpandedSpecifications] = useState(() => new Set());
  const specificationsExpanded = (kind, item) => expandedSpecifications.has(itemStateKey(kind, item.id));
  const uutNamesOnly = uutView.simplified && !(sessionData.uuts || []).some(item => specificationsExpanded("uut", item));
  const tmdeNamesOnly = tmdeView.simplified && !(sessionData.tmdes || []).some(item => specificationsExpanded("tmde", item));
  const hasExpandedSpecifications = (uutView.simplified && !uutNamesOnly) || (tmdeView.simplified && !tmdeNamesOnly);
  const rememberBlankInstrument = useBlankInstrumentEscape(sessionData, onSessionSave, keyboardShortcutsEnabled);
  const detailWorkspaceRef = useInstrumentSpecificationsEscape(hasExpandedSpecifications, setExpandedSpecifications);
  const [budgetTmdePicker, setBudgetTmdePicker] = useState(null);
  useExclusiveMenu(Boolean(budgetTmdePicker), () => setBudgetTmdePicker(null));
  const budgetTmdeMenuRef = useRef(null);
  const budgetPickerAnchorRect = useBudgetPickerPosition(budgetTmdeMenuRef, budgetTmdePicker);
  useEffect(() => {
    if (!budgetTmdePicker) return;
    const closeOnEscape = event => {
      if (event.key === "Escape") {
        setBudgetTmdePicker(null);
        budgetTmdePicker.anchor?.focus();
      }
    };
    const closeOutside = event => {
      if (!budgetTmdeMenuRef.current?.contains(event.target) && !budgetTmdePicker.anchor?.contains(event.target)) setBudgetTmdePicker(null);
    };
    const closeOnScroll = event => {
      if (budgetTmdeMenuRef.current?.contains(event.target)) return;
      const anchor = budgetTmdePicker.anchor;
      const rect = anchor?.isConnected ? anchor.getBoundingClientRect() : null;
      const prior = budgetPickerAnchorRect.current;
      // Adding a source can resize earlier budget rows. Browser scroll
      // anchoring compensates while keeping this header in place; keep the
      // picker open for the next addition. Actual scrolling moves its anchor.
      if (rect && prior && rect.bottom > rect.top &&
        Math.abs(rect.left - prior.left) <= 2 && Math.abs(rect.top - prior.top) <= 2) return;
      setBudgetTmdePicker(null);
    };
    document.addEventListener("keydown", closeOnEscape);
    document.addEventListener("pointerdown", closeOutside);
    document.addEventListener("scroll", closeOnScroll, true);
    return () => {
      document.removeEventListener("keydown", closeOnEscape);
      document.removeEventListener("pointerdown", closeOutside);
      document.removeEventListener("scroll", closeOnScroll, true);
    };
  }, [budgetTmdePicker]);

  useEffect(() => {
    const validUutIds = new Set((sessionData.uuts || []).map((item) => String(item.id)));
    const validTmdeIds = new Set((sessionData.tmdes || []).map((item) => String(item.id)));
    setSelectedUutIds((current) => {
      const next = current.filter((id) => validUutIds.has(String(id)));
      return next.length === current.length ? current : next;
    });
    setSelectedTmdeIds((current) => {
      const next = current.filter((id) => validTmdeIds.has(String(id)));
      return next.length === current.length ? current : next;
    });
  }, [sessionData.uuts, sessionData.tmdes]);
  const [detailDraggingInstrumentId, setDetailDraggingInstrumentId] = useState(null);
  const [detailDragOverFunctionTarget, setDetailDragOverFunctionTarget] = useState(null);
  const [editingCustomColumnKey, setEditingCustomColumnKey] = useState(null);
  const customColumnsFor = (kind) =>
    sessionData.instrumentCustomColumns?.[kind] || [];
  const uutFullColumns = useInstrumentColumnWidths(
    "uut",
    customColumnsFor("uut"),
    useMemo(() => instrumentQualifierDepth(sessionData.uuts), [sessionData.uuts]),
  );
  const tmdeFullColumns = useInstrumentColumnWidths(
    "tmde",
    customColumnsFor("tmde"),
    useMemo(() => instrumentQualifierDepth(sessionData.tmdes), [sessionData.tmdes]),
  );
  const uutSimpleColumns = useInstrumentColumnWidths("uut", [], false, "simplified");
  const tmdeSimpleColumns = useInstrumentColumnWidths("tmde", [], false, "simplified");
  const uutTableColumns = uutNamesOnly ? uutSimpleColumns : uutFullColumns;
  const tmdeTableColumns = tmdeNamesOnly ? tmdeSimpleColumns : tmdeFullColumns;
  const uutTableHeight = useInstrumentTableHeight(
    "detail",
    "uut",
    (sessionData.uuts || []).length,
  );
  const tmdeTableHeight = useInstrumentTableHeight(
    "detail",
    "tmde",
    (sessionData.tmdes || []).length,
  );
  const requestCustomColumn = (kind, insertAfter = "resolution") => {
    const key = `field-${uuidv4().slice(0, 8)}`;
    const current = sessionData.instrumentCustomColumns || {};
    onSessionSave?.({
      ...sessionData,
      instrumentCustomColumns: {
        ...current,
        [kind]: [
          ...(current[kind] || []),
          { key, label: "Name", insertAfter },
        ],
      },
    });
    setEditingCustomColumnKey(key);
  };
  const updateCustomColumnLabel = (kind, key, label) => {
    const current = sessionData.instrumentCustomColumns || {};
    onSessionSave?.({
      ...sessionData,
      instrumentCustomColumns: {
        ...current,
        [kind]: (current[kind] || []).map((column) =>
          column.key === key ? { ...column, label } : column,
        ),
      },
    });
    setEditingCustomColumnKey(null);
  };
  const requestDeleteCustomColumn = (kind, column) => {
    const nextSession = removeInstrumentCustomColumn(latestSessionDataRef.current, kind, column.key);
    latestSessionDataRef.current = nextSession;
    onSessionSave?.(nextSession);
    setEditingCustomColumnKey(null);
  };
  const renderCustomColumnHeader = (kind, column) => (
    <EditableCustomColumnHeader
      column={column}
      editing={editingCustomColumnKey === column.key}
      onEdit={setEditingCustomColumnKey}
      onCommit={(label) => updateCustomColumnLabel(kind, column.key, label)}
      onDelete={() => requestDeleteCustomColumn(kind, column)}
    />
  );
  const updateCustomField = (kind, itemId, key, value, rangeIds = []) => {
    const listKey = kind === "uut" ? "uuts" : "tmdes";
    onSessionSave?.({
      ...sessionData,
      [listKey]: (sessionData[listKey] || []).map((item) =>
        String(item.id) === String(itemId)
          ? {
              ...item,
              ...(rangeIds.length ? {
                rangeCustomFields: {
                  ...item.rangeCustomFields,
                  ...Object.fromEntries(rangeIds.map(id => [id, { ...item.rangeCustomFields?.[id], [key]: value }])),
                },
              } : { customFields: { ...(item.customFields || {}), [key]: value } }),
            }
          : item,
      ),
    });
  };
  const renderCustomCellsAfter = (kind, item, anchorKey, rowSpan = 1, rows = null, index = 0) =>
    customColumnsAfter(kind, customColumnsFor(kind), anchorKey, (kind === "uut" ? uutTableColumns : tmdeTableColumns).qualifierEnabled).map((column) => {
      const group = instrumentCustomFieldGroup(item, column.key, rows, index);
      if (!group) return null;
      return <td key={column.key} data-custom-column={`custom:${column.key}`} rowSpan={rows ? group.rangeIds.length : rowSpan} className="instrument-custom-field-cell">
        <EditableCustomFieldCell value={group.value}
          onCommit={(value) => updateCustomField(kind, item.id, column.key, value, group.rangeIds)} />
      </td>;
    });
  const [collapsedDetailSections, setCollapsedDetailSections] = useState(
    () => new Set(sessionData.detailCollapsedSections || []),
  );
  // Temporary testing access stays local to this mounted view; never save it
  // with the session or restore it on a fresh load.
  const [showRiskDistributions, setShowRiskDistributions] = useState(false);
  const riskDistributionsRef = useRef(null);
  useEffect(() => {
    const toggleRiskDistributions = event => {
      if (event.repeat || event.isComposing || !(event.ctrlKey || event.metaKey) ||
          !event.altKey || !event.shiftKey || event.key.toLowerCase() !== "r") return;
      event.preventDefault();
      event.stopPropagation();
      setShowRiskDistributions(visible => !visible);
      setCollapsedDetailSections(previous => {
        const next = new Set(previous);
        next.delete("risk-distributions");
        return next;
      });
    };
    window.addEventListener("keydown", toggleRiskDistributions, true);
    return () => window.removeEventListener("keydown", toggleRiskDistributions, true);
  }, []);
  useEffect(() => {
    if (showRiskDistributions) riskDistributionsRef.current?.scrollIntoView?.({ block: "start", behavior: "smooth" });
  }, [showRiskDistributions]);
  const detailSectionOrder = useMemo(
    () => normalizeDetailSectionOrder(sessionData.detailSectionOrder),
    [sessionData.detailSectionOrder],
  );
  const [draggingDetailSection, setDraggingDetailSection] = useState(null);
  const [detailSectionDropTarget, setDetailSectionDropTarget] = useState(null);
  const draggingDetailSectionRef = useRef(null);
  const suppressDetailSectionToggleRef = useRef(false);
  useEffect(() => {
    setCollapsedDetailSections(
      new Set(sessionData.detailCollapsedSections || []),
    );
  }, [sessionData.detailCollapsedSections]);
  const toggleDetailSection = (section) => {
    if (suppressDetailSectionToggleRef.current) return;
    const next = new Set(collapsedDetailSections);
    if (next.has(section)) next.delete(section);
    else next.add(section);
    setCollapsedDetailSections(next);
    onSessionSave?.({
      ...sessionData,
      detailCollapsedSections: Array.from(next),
    });
  };
  const detailSectionStyle = (sectionId, offset = 0) => ({
    order: detailSectionOrderValue(detailSectionOrder, sectionId, offset),
  });
  const handleDetailSectionDragStart = (sectionId) => (event) => {
    if (!onSessionSave) {
      event.preventDefault();
      return;
    }
    suppressDetailSectionToggleRef.current = true;
    draggingDetailSectionRef.current = sectionId;
    setDraggingDetailSection(sectionId);
    setDetailSectionDropTarget(sectionId);
    event.dataTransfer.effectAllowed = "move";
    event.dataTransfer.setData("text/plain", sectionId);
  };
  const handleDetailSectionDragEnter = (sectionId) => (event) => {
    if (!draggingDetailSectionRef.current) return;
    event.preventDefault();
    setDetailSectionDropTarget(sectionId);
  };
  const handleDetailSectionDragOver = (event) => {
    if (!draggingDetailSectionRef.current) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = event.dataTransfer.types?.includes(BUDGET_COMPONENT_MIME) ? "copy" : "move";
  };
  const finishDetailSectionDrag = () => {
    draggingDetailSectionRef.current = null;
    setDraggingDetailSection(null);
    setDetailSectionDropTarget(null);
    window.setTimeout(() => {
      suppressDetailSectionToggleRef.current = false;
    }, 0);
  };
  const handleDetailSectionDrop = (targetId) => (event) => {
    event.preventDefault();
    const activeId =
      draggingDetailSectionRef.current || event.dataTransfer.getData("text/plain");
    if (activeId && activeId !== targetId && onSessionSave) {
      onSessionSave({
        ...sessionData,
        detailSectionOrder: moveDetailSection(
          detailSectionOrder,
          activeId,
          targetId,
        ),
      });
    }
    finishDetailSectionDrag();
  };
  const handleDetailSectionDragEnd = finishDetailSectionDrag;
  const detailSectionDragProps = (sectionId) => ({
    sectionId,
    canReorder: Boolean(onSessionSave),
    isDragging: draggingDetailSection === sectionId,
    isDropTarget:
      detailSectionDropTarget === sectionId &&
      draggingDetailSection !== sectionId,
    onDragStart: handleDetailSectionDragStart(sectionId),
    onDragEnter: handleDetailSectionDragEnter(sectionId),
    onDragOver: handleDetailSectionDragOver,
    onDrop: handleDetailSectionDrop(sectionId),
    onDragEnd: handleDetailSectionDragEnd,
  });

  const handleDetailInstrumentDragStart = (kind, item, sourceFunctionKey = null) => (event) => {
    if (isEditingInstrumentText(event.target) || isEditingInstrumentText(document.activeElement)) { event.preventDefault(); return; }
    event.stopPropagation();
    const items = instrumentDragSelectionRef.current || selectedInstrumentEntries(latestSessionDataRef.current,
      selectedUutIds, selectedTmdeIds, kind, item, sourceFunctionKey, selectedInstrumentAreasRef.current);
    setInstrumentDragPreview(event, item.description || item.name, items.length);
    event.dataTransfer.effectAllowed = "move";
    event.dataTransfer.setData("application/x-workbench-instruments", JSON.stringify({ items, mode: "cut" }));
    event.dataTransfer.setData("text/plain", JSON.stringify({ items, mode: "cut" }));
    setDetailDraggingInstrumentId(item.id);
  };

  const handleDetailInstrumentDragEnd = () => {
    instrumentDragSelectionRef.current = null;
    setDetailDraggingInstrumentId(null);
    setDetailDragOverFunctionTarget(null);
  };
  useEffect(() => {
    const clear = () => handleDetailInstrumentDragEnd();
    const key = event => { if (event.key === "Escape") clear(); };
    window.addEventListener("dragend", clear); window.addEventListener("drop", clear);
    window.addEventListener("blur", clear); window.addEventListener("pointerdown", clear, true);
    window.addEventListener("keydown", key);
    return () => {
      window.removeEventListener("dragend", clear); window.removeEventListener("drop", clear);
      window.removeEventListener("blur", clear); window.removeEventListener("pointerdown", clear, true);
      window.removeEventListener("keydown", key);
    };
  }, []);


  const handleDetailInstrumentDropOnFunction = (kind, targetFunction, targetId = null) => (event) => {
    if (event.dataTransfer.types?.includes(BUDGET_COMPONENT_MIME)) {
      event.preventDefault(); event.stopPropagation();
      if (targetId == null) return;
      let component;
      try { component = JSON.parse(event.dataTransfer.getData(BUDGET_COMPONENT_MIME)); } catch { return; }
      if (!component || component.type !== "B" || (!component.isInlineManual && !component.dynamicDefinitionId)) return;
      const item = (latestSessionDataRef.current[kind === "uut" ? "uuts" : "tmdes"] || []).find(item => String(item.id) === String(targetId));
      if (!item) return;
      confirmViaNotification(setNotification, {
        title: "Associate Type B component",
        message: `Associate ${component.name || "this component"} with ${item.name || item.instrument?.model || "this instrument"}? It will be available from that instrument in other budgets.`,
        onConfirm: () => {
          const next = associateBudgetComponent(latestSessionDataRef.current, kind, targetId, component);
          persistInlineItemDetail(kind, next[kind === "uut" ? "uuts" : "tmdes"].find(item => String(item.id) === String(targetId)));
        },
      });
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    let payload;
    try { payload = JSON.parse(event.dataTransfer.getData("application/x-workbench-instruments") || event.dataTransfer.getData("text/plain")); } catch { return; }
    setDetailDraggingInstrumentId(null);
    setDetailDragOverFunctionTarget(null);
    instrumentDragSelectionRef.current = null;
    if (!onSessionSave || !Array.isArray(payload?.items) || !payload.items.every(entry => entry.item?.id != null && ["uut", "tmde"].includes(entry.kind))) return;
    // Use the same identity-preserving reorder path as the overview tables.
    if (payload.items.every(entry => entry.kind === kind && makeFunctionKey(entry.sourceFunctionKey) === targetFunction.key)) {
      const current = latestSessionDataRef.current;
      const next = reorderInstrumentRows(current, kind, targetFunction.key,
        payload.items.map(entry => entry.item.id), targetId, targetId == null ? 'after' : instrumentDropPosition(event));
      if (next !== current) onSessionSave(next);
      return;
    }
    const items = payload.items.filter(entry => entry.kind !== kind || makeFunctionKey(entry.sourceFunctionKey) !== targetFunction.key);
    if (!items.length) return;
    const { session: next, rows } = pasteInstrumentIntoSession(latestSessionDataRef.current, { items, mode: "cut" }, kind, targetFunction.key);
    setCollapsedFunctionKeys(previous => { const updated = new Set(previous); updated.delete(functionCollapseStateKey(kind, targetFunction)); return updated; });
    setSelectedUutIds(kind === "uut" ? rows.map(row => row.id) : []);
    setSelectedTmdeIds(kind === "tmde" ? rows.map(row => row.id) : []);
    onSessionSave(next);
  };

  // --- Cut / copy / paste of instrument rows (shared module clipboard) ---
  const [rowMenu, setRowMenu] = useState(null);
  const [selectedInstrumentArea, setSelectedInstrumentArea] = useState(null);
  useEffect(() => {
    const deselectArea = event => {
      if (event.key !== "Escape" || event.defaultPrevented || event.target.closest?.('.floating-window-content, [role="dialog"], .inline-unit-menu, .context-menu')) return;
      setSelectedInstrumentArea(null);
      setSelectedUutIds([]); setSelectedTmdeIds([]); setSelectedRangeIds({});
      pasteDestinationRef.current = null;
    };
    window.addEventListener("keydown", deselectArea, true);
    return () => window.removeEventListener("keydown", deselectArea, true);
  }, [selectedInstrumentArea]);
  useEffect(() => {
    const clear = event => {
      if (!["points", "library"].includes(event.detail?.owner)) return;
      setSelectedUutIds([]); setSelectedTmdeIds([]); setSelectedRangeIds({});
      setSelectedInstrumentArea(null); pasteDestinationRef.current = null;
    };
    window.addEventListener(WORKSPACE_SELECTION_EVENT, clear);
    return () => window.removeEventListener(WORKSPACE_SELECTION_EVENT, clear);
  }, []);
  const pasteDestinationRef = useRef(null);
  const selectedInstrumentAreasRef = useRef({});
  const instrumentDragSelectionRef = useRef(null);
  const resolveDetailAreaId = (kind, item) => {
    if (!item) return "";
    if (kind === "uut") return item.measurementAreaId || "";
    if (item.measurementAreaId) return item.measurementAreaId;
    const name = item.instrument?.measurementArea || item.measurementArea || "";
    const area = (sessionData.measurementAreas || []).find(
      (a) => name && a.name === name,
    );
    return area ? area.id : "";
  };
  const copyInstrument = (kind, item, mode = "copy") => {
    rangeClipboard = null;
    const items = selectedInstrumentEntries(latestSessionDataRef.current, selectedUutIds, selectedTmdeIds, kind, item,
      selectedInstrumentAreasRef.current[`${kind}:${item.id}`], selectedInstrumentAreasRef.current).map(entry => {
        const ids = selectedRangeIds[itemStateKey(entry.kind, entry.item.id)];
        return ids?.length ? { ...entry, item: instrumentWithSelectedRanges(entry.item, ids), selectedRangeIds: ids } : entry;
      });
    claimWorkspaceClipboard("instrument");
    instrumentClipboard = { mode, items: JSON.parse(JSON.stringify(items)), detached: mode === "cut" };
    showToast?.(`${items.length} Instrument${items.length === 1 ? "" : "s"} ${mode === "cut" ? "cut" : "copied"} to clipboard`);
    if (mode === "cut") {
      onSessionSave?.(cutInstrumentsFromSession(latestSessionDataRef.current, items));
      setSelectedUutIds([]);
      setSelectedTmdeIds([]);
    }
  };

  const moveInstrument = (kind, itemId, functionKey, direction) => {
    const updated = reorderInstrumentInSession(
      sessionData,
      kind,
      itemId,
      functionKey,
      direction,
    );
    if (updated !== sessionData) onSessionSave?.(updated);
  };
  const pasteInstrument = (kind, areaKey, targetId) => {
    if (!onSessionSave || !currentInstrumentClipboard()) return;
    const { session: next, row, rows } = pasteInstrumentIntoSession(latestSessionDataRef.current, instrumentClipboard, kind, areaKey, targetId);
    // The originals are already removed. Retain the snapshot for repeated paste.
    if (instrumentClipboard.mode === "cut") instrumentClipboard = { ...instrumentClipboard, mode: "copy" };
    pasteDestinationRef.current = { kind, areaKey, targetId: row.id };
    setSelectedRangeIds({});
    setSelectedUutIds(kind === "uut" ? rows.map(item => item.id) : []);
    setSelectedTmdeIds(kind === "tmde" ? rows.map(item => item.id) : []);
    onSessionSave(next);
  };

  const areaInstrumentEntries = (kind, area) =>
    (latestSessionDataRef.current[kind === "uut" ? "uuts" : "tmdes"] || [])
      .filter(item => instrumentHasMeasurementArea(item, area.key))
      .map(item => ({ kind, item, sourceFunctionKey: area.key }));
  const selectInstrumentArea = (event, kind, area) => {
    claimWorkspaceSelection("instruments");
    const entries = areaInstrumentEntries(kind, area);
    pasteDestinationRef.current = { kind, areaKey: area.key, targetId: null };
    setSelectedInstrumentArea(`${kind}:${area.key}`);
    setSelectedUutIds(kind === "uut" ? entries.map(entry => entry.item.id) : []);
    setSelectedTmdeIds(kind === "tmde" ? entries.map(entry => entry.item.id) : []);
    setSelectedRangeIds({}); setLastSelectionTarget(kind);
    entries.forEach(entry => { selectedInstrumentAreasRef.current[`${kind}:${entry.item.id}`] = area.key; });
    event.currentTarget.focus();
  };
  const copyInstrumentArea = (kind, area, mode) => {
    const items = areaInstrumentEntries(kind, area);
    if (!items.length) return;
    rangeClipboard = null;
    claimWorkspaceClipboard("instrument");
    instrumentClipboard = { mode, items: JSON.parse(JSON.stringify(items)), detached: mode === "cut" };
    showToast?.(`${items.length} Instrument${items.length === 1 ? "" : "s"} ${mode === "cut" ? "cut" : "copied"} to clipboard`);
    if (mode === "cut") {
      onSessionSave?.(cutInstrumentsFromSession(latestSessionDataRef.current, items));
      setSelectedUutIds([]); setSelectedTmdeIds([]);
    }
  };
  const openAreaRowMenu = (event, kind, area) => {
    event.preventDefault(); event.stopPropagation();
    selectInstrumentArea(event, kind, area);
    const empty = !areaInstrumentEntries(kind, area).length;
    setRowMenu({ x: event.clientX, y: event.clientY, items: [
      { label: "Copy Instruments", icon: faCopy, disabled: empty, action: () => copyInstrumentArea(kind, area, "copy") },
      { label: "Cut Instruments", icon: faScissors, disabled: empty, action: () => copyInstrumentArea(kind, area, "cut") },
      { label: "Paste Instruments", icon: faPaste, disabled: !currentInstrumentClipboard(), action: () => pasteInstrument(kind, area.key) },
    ] });
  };
  const openInstrumentRowMenu = (e, kind, item) => {
    if (!onSessionSave) return;
    selectedInstrumentAreasRef.current[`${kind}:${item.id}`] = pasteAreaFromEvent(e, item);
    pasteDestinationRef.current = { kind, areaKey: pasteAreaFromEvent(e, item), targetId: item.id };
    e.preventDefault();
    e.stopPropagation();
    const selectedIds = kind === "uut" ? selectedUutIds : selectedTmdeIds;
    const clickedIsSelected = selectedIds.some((id) => sameId(id, item.id));
    const targetIds = getInstrumentContextTargetIds(selectedIds, item.id);
    if (!clickedIsSelected) {
      if (kind === "uut") {
        setSelectedTmdeIds([]);
        setSelectedUutIds([item.id]);
      } else {
        setSelectedUutIds([]);
        setSelectedTmdeIds([item.id]);
      }
    }
    setLastSelectionTarget(kind);
    const canPaste = !!currentInstrumentClipboard();

    const items = [
      { label: "Copy Instrument", icon: faCopy, action: () => copyInstrument(kind, item, "copy") },
      { label: "Cut Instrument", icon: faScissors, action: () => copyInstrument(kind, item, "cut") },
    ];
    if (associatedTypeBRecords(item, instruments).length) {
      items.push({ label: "Manage associated Type B", icon: faFlask, action: () => setTypeBEditor({ kind, id: item.id }) });
    }
    if (canPaste) {
      items.push({
        label: "Paste Instrument",
        icon: faPaste,
        action: () => pasteInstrument(kind, pasteAreaFromEvent(e, item), item.id),
      });
    }
    items.push({ type: "divider" });
    items.push({
      label: selectedInstrumentDeleteLabel(targetIds.length),
      icon: faTrashAlt,
      className: "destructive",
      action: () => {
        if (kind === "uut") onDeleteUut?.(targetIds);
        else onDeleteTmdeDefinition?.(targetIds);
      },
    });
    setRowMenu({ x: e.clientX, y: e.clientY, items });
  };

  // --- Range-row clipboard (copy/cut/paste a single range) ---
  const copyRange = (kind, item, rangeId, mode = "copy", depth = clipboardDepthRef.current, selection = selectedRangeIds) => {
    const selected = selection[itemStateKey(kind, item.id)]?.includes(String(rangeId))
      ? [["uut", sessionData.uuts || []], ["tmde", sessionData.tmdes || []]].flatMap(([role, items]) => items.flatMap(source =>
        (selection[itemStateKey(role, source.id)] || []).map(id => ({ kind: role, source, id }))))
      : [{ kind, source: item, id: rangeId }];
    const clip = collectRangeClipboard(selected, depth);
    if (!clip.ranges.length && !clip.uncertainties.length) return null;
    instrumentClipboard = null;
    claimWorkspaceClipboard("range");
    rangeClipboard = { kind, ...clip };
    showToast?.(`${clipboardCountLabel(clip, depth)} ${mode === "cut" ? "cut" : "copied"} to clipboard`);
    return clip;
  };
  const cutRange = (kind, item, range, depth = clipboardDepthRef.current, selection = selectedRangeIds) => {
    const clip = copyRange(kind, item, rangeIdOf(range), "cut", depth, selection);
    if (clip) handleDeleteSelectedRanges(clip.selection, depth);
  };
  const pasteRange = (kind, item, activeRangeId, afterUncertaintyId = null) => {
    if (!onSessionSave || !currentRangeClipboard()) return;
    const { item: updated, newRangeId } = pasteRangeClipboard(item, activeRangeId, rangeClipboard, clipboardDepthRef.current || 1, afterUncertaintyId);
    persistInlineItemDetail(kind, updated);
    const setIdx = kind === "uut" ? setLocalRangeIndices : setTmdeRangeIndices;
    const resolved = resolveUutRangeHelper(updated, {}, null, null).ranges || [];
    const newIdx = resolved.findIndex((r) => sameId(r.id, newRangeId));
    if (newIdx >= 0) setIdx((prev) => ({ ...prev, [item.id]: newIdx }));
  };
  const openUncertaintyRowMenu = (event, kind, item, source) => {
    event.preventDefault(); event.stopPropagation();
    const key = itemStateKey(kind, item.id), id = uncertaintyRowId(source.id);
    const selection = lastSelectionTarget === "range" && selectedRangeIds[key]?.includes(id)
      ? selectedRangeIds : { [key]: [id] };
    setSelectedRangeIds(selection);
    setLastSelectionTarget("range");
    setSelectedUutIds((sessionData.uuts || []).filter(row => selection[itemStateKey("uut", row.id)]?.length).map(row => row.id));
    setSelectedTmdeIds((sessionData.tmdes || []).filter(row => selection[itemStateKey("tmde", row.id)]?.length).map(row => row.id));
    const count = Object.values(selection).reduce((sum, ids) => sum + ids.length, 0);
    const noun = count > 1 ? "Selected Rows" : "Uncertainty";
    const { activeRange } = resolveUutRangeHelper(item, kind === "uut" ? localRangeIndices : tmdeRangeIndices, null, null);
    setRowMenu({ x: event.clientX, y: event.clientY, items: [
      { label: `Copy ${noun}`, icon: faCopy, action: () => copyRange(kind, item, id, "copy", 0, selection) },
      { label: `Cut ${noun}`, icon: faScissors, action: () => cutRange(kind, item, { id }, 0, selection) },
      ...(currentRangeClipboard() && !currentRangeClipboard().depth ? [{ label: clipboardPasteLabel(currentRangeClipboard()), icon: faPaste,
        action: () => pasteRange(kind, item, rangeIdOf(activeRange), id) }] : []),
      { type: "divider" },
      {
      label: `Delete ${noun}`, icon: faTrashAlt, className: "destructive",
      action: () => handleDeleteSelectedRanges(selection),
    }] });
  };
  const openRangeRowMenu = (e, kind, item, range, index) => {
    if (!onSessionSave) return;
    e.preventDefault();
    e.stopPropagation();
    const selectedIds = kind === "uut" ? selectedUutIds : selectedTmdeIds;
    const clickedIsSelected = selectedIds.some((id) => sameId(id, item.id));
    const targetIds = getInstrumentContextTargetIds(selectedIds, item.id);
    if (!clickedIsSelected) {
      if (kind === "uut") {
        setSelectedTmdeIds([]);
        setSelectedUutIds([item.id]);
      } else {
        setSelectedUutIds([]);
        setSelectedTmdeIds([item.id]);
      }
    }
    const setIdx = kind === "uut" ? setLocalRangeIndices : setTmdeRangeIndices;
    setIdx((previous) => ({ ...previous, [item.id]: index }));
    setLastSelectionTarget("range");
    const rangeId = rangeIdOf(range);
    const depth = Number(e.target.closest("[data-qualifier-cell]")?.dataset.qualifierCell || 0);
    clipboardDepthRef.current = depth;
    const selection = lastSelectionTarget === "range" && selectedRangeIds[itemStateKey(kind, item.id)]?.includes(String(rangeId))
      ? selectedRangeIds : { [itemStateKey(kind, item.id)]: depth
        ? getInstrumentRangeRows(item).slice(index, index + (e.target.closest('td')?.rowSpan || 1)).map(row => String(rangeIdOf(row)))
        : [String(rangeId)] };
    setSelectedRangeIds(selection);
    const noun = depth ? "Qualifier" : "Range";
    const selectedRows = depth ? { count: 1 } : selectedRowsForDelete(sessionData, selection);
    const canPaste = !!currentRangeClipboard();
    const canDelete = Boolean(rangeId);
    const items = [
      { label: "Copy Instrument", icon: faCopy, action: () => copyInstrument(kind, item, "copy") },
      { label: `Copy ${noun}`, icon: faCopy, action: () => copyRange(kind, item, rangeId, "copy", depth, selection) },
      ...(currentInstrumentClipboard() ? [{ label: "Paste Instrument", icon: faPaste,
        action: () => pasteInstrument(kind, pasteAreaFromEvent(e, item), item.id) }] : []),
    ];
    if (canDelete) {
      items.push({
        label: `Cut ${noun}`,
        icon: faScissors,
        action: () => cutRange(kind, item, range, depth, selection),
      });
    }
    if (canPaste) {
      items.push({
        label: clipboardPasteLabel(currentRangeClipboard()),
        icon: faPaste,
        action: () => pasteRange(kind, item, rangeId),
      });
    }
    if (canDelete) {
      items.push({ type: "divider" });
      items.push({
        label: selectedRows.label || `Delete ${noun}`,
        icon: faTrashAlt,
        className: "destructive",
        action: () => selectedRows.count > 1 ? handleDeleteSelectedRanges(selectedRows.selection)
          : depth ? handleDeleteSelectedRanges(selection, depth) : deleteRangeDetail(kind, item, rangeId),
      });
    }
    items.push({ type: "divider" });
    items.push({
      label: selectedInstrumentDeleteLabel(targetIds.length),
      icon: faTrashAlt,
      className: "destructive",
      action: () => {
        if (kind === "uut") onDeleteUut?.(targetIds);
        else onDeleteTmdeDefinition?.(targetIds);
      },
    });
    setRowMenu({ x: e.clientX, y: e.clientY, items });
  };

  useEffect(() => {
    if (!keyboardShortcutsEnabled) return undefined;
    const onKey = (e) => {
      if (e.defaultPrevented || e.target?.closest?.(".measurement-point-list") || !onSessionSave || !(e.ctrlKey || e.metaKey)) return;
      const ae = document.activeElement;
      if (
        ae &&
        (ae.tagName === "INPUT" ||
          ae.tagName === "TEXTAREA" ||
          ae.isContentEditable)
      ) {
        return;
      }
      const key = e.key.toLowerCase();
      const oneUut = selectedUutIds.length === 1 ? selectedUutIds[0] : null;
      const oneTmde = selectedTmdeIds.length === 1 ? selectedTmdeIds[0] : null;
      const kind = selectedUutIds.length ? "uut" : selectedTmdeIds.length ? "tmde" : null;
      const findItem = (k, id) =>
        (k === "uut" ? sessionData.uuts : sessionData.tmdes)?.find(
          (x) => x.id === id,
        );

      // Expanded instrument → copy/cut/paste act on the active range.
      if (kind && (lastSelectionTarget === "range" || onlyUncertaintyRowsSelected(selectedRangeIds) || (key === "v" && currentRangeClipboard()))) {
        const target = getSelectedRangeTargetDetail(kind);
        if (target?.activeRange) {
          if (key === "c" || key === "x") {
            e.preventDefault();
            e.stopImmediatePropagation();
            const row = clipboardTargetRow(selectedRangeIds[itemStateKey(kind, target.item.id)], target.activeRange);
            if (key === "x") cutRange(kind, target.item, row);
            else copyRange(kind, target.item, rangeIdOf(row));
            return;
          }
          if (key === "v" && currentRangeClipboard()) {
            e.preventDefault();
            e.stopImmediatePropagation();
            pasteRange(kind, target.item, rangeIdOf(target.activeRange),
              selectedRangeIds[itemStateKey(kind, target.item.id)]?.find(isUncertaintyRowId));
            return;
          }
        }
      }

      if ((key === "c" || key === "x") && kind) {
        const item = findItem(kind, kind === "uut" ? selectedUutIds[0] : selectedTmdeIds[0]);
        if (item) {
          e.preventDefault();
          e.stopImmediatePropagation();
          copyInstrument(kind, item, key === "x" ? "cut" : "copy");
        }
      } else if (key === "v" && currentInstrumentClipboard()) {
        const destination = pasteDestinationRef.current;
        const pasteKind = destination?.kind || kind;
        if (!pasteKind) return;
        const item = findItem(pasteKind, oneUut || oneTmde);
        const areaKey = destination?.areaKey || instrumentMeasurementAreas(item)[0]?.key;
        e.preventDefault();
        e.stopImmediatePropagation();
        pasteInstrument(pasteKind, areaKey, destination ? destination.targetId : item?.id);
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    keyboardShortcutsEnabled,
    selectedUutIds,
    selectedTmdeIds,
    sessionData,
    onSessionSave,
    localRangeIndices,
    tmdeRangeIndices,
    expandedRangeKeys,
    selectedRangeIds,
    lastSelectionTarget,
  ]);



  // ===========================================================================
  // Inline instrument editing in the measurement-point view — FULL PARITY with
  // the Session Overview (SummaryDashboard). Operates on the SAME session masters
  // (sessionData.uuts/.tmdes) via onSessionSave and reuses the module-level pure
  // helpers, so a UUT/TMDE edits identically in either view: description +
  // library search/pick, local-library auto-save (sync badge), range bounds /
  // add / remove, tolerance term edit / add / delete, resolution, area reassign.
  // ===========================================================================
  const [localLibraryChoices, setLocalLibraryChoices] = useState({});
  const { syncToShared, withdrawToLocal, getDiff } = useInstrumentSync(onInstrumentSynced);

  const rowLabel = (kind, item) =>
    kind === "uut" ? getUutDescription(item) : item?.name || "";
  const itemInstrumentForLibrary = (kind, item) => {
    const inst = item?.instrument || {};
    const areaName =
      kind === "uut"
        ? item?.measurementArea || inst.measurementArea || ""
        : inst.measurementArea || item?.measurementArea || "";
    const areaColor =
      kind === "uut"
        ? item?.measurementAreaColor || inst.measurementAreaColor || ""
        : inst.measurementAreaColor || "";
    return {
      ...inst,
      id: inst.id || item?.libraryInstrumentId || item?.id || uuidv4(),
      manufacturer: inst.manufacturer || "",
      model: inst.model || "",
      description: rowLabel(kind, item) || inst.description || "",
      functions: inst.functions || [],
      measurementArea: areaName,
      measurementAreaColor: areaColor,
      scope: inst.scope || "session",
    };
  };

  const replaceSyncedItem = (kind, item, syncedInstrument) => {
    syncedInstrument = instrumentForRole(syncedInstrument, kind);
    if (!onSessionSave || !syncedInstrument) return;
    const listKey = kind === "uut" ? "uuts" : "tmdes";
    const latest = latestSessionDataRef.current;
    const row = latest[listKey]?.find(existing => existing.id === item.id);
    if (!row || !sameId(row.instrument?.id, item.instrument?.id)) return;
    if (row.instrument !== item.instrument &&
        diffFromSnapshot({ ...row.instrument, validatedSnapshot: buildValidatedSnapshot(item.instrument) }).length) return;
    const updatedItem = {
      ...row,
      libraryInstrumentId: syncedInstrument.id,
      instrument: {
        ...syncedInstrument,
        measurementArea:
          item.instrument?.measurementArea || syncedInstrument.measurementArea || "",
        measurementAreaColor:
          item.instrument?.measurementAreaColor ||
          syncedInstrument.measurementAreaColor ||
          "",
      },
    };
    onSessionSave({
      ...latest,
      [listKey]: (latest[listKey] || []).map((existing) =>
        existing.id === item.id ? updatedItem : existing,
      ),
    });
  };

  const syncScopeChanges = useRef(new Set());
  const changeItemSyncScope = async (kind, item, scope) => {
    const key = `${kind}:${item.id}`;
    if (syncScopeChanges.current.has(key)) return;
    syncScopeChanges.current.add(key);
    try {
      const current = (latestSessionDataRef.current[kind === "uut" ? "uuts" : "tmdes"] || []).find(row => sameId(row.id, item.id));
      if (!current) return;
      const definition = itemInstrumentForLibrary(kind, current);
      if (scope === "local" && ["shared", "validated"].includes(definition.scope) && !canDemoteSharedInstruments) {
        throw new Error("SME access is required to make a Local copy of a shared instrument.");
      }
      if (item.instrument?.scope === "pending" && definition.scope !== "pending") throw new Error("This instrument is no longer awaiting validation. Refresh the library to see its current Status.");
      // Demotion removes the local library entry before detaching this session.
      // Other sessions retain their embedded specifications.
      let id = scope === "session" || ["shared", "validated"].includes(definition.scope) ? uuidv4() : definition.id;
      const nextDefinition = { ...definition, id, libraryInstrumentId: id, scope, localOverride: true,
        sourceId: definition.sourceId || (["shared", "validated"].includes(definition.scope) ? definition.id : undefined),
        validatedSnapshot: definition.validatedSnapshot || (["shared", "validated"].includes(definition.scope) ? buildValidatedSnapshot(definition) : null) };
      if (scope === "local") {
        if (definition.scope === "pending") {
          const result = await withdrawToLocal(definition);
          if (!result.ok) throw new Error(result.message);
          Object.assign(nextDefinition, { reviewVersion: undefined }, result.instrument);
          id = result.instrument.id;
        } else {
          if (!onSaveInstrument) throw new Error("Saving to the local instrument library is unavailable in this view.");
          const payload = ["shared", "validated"].includes(definition.scope)
            ? { ...nextDefinition, action: "demote-shared" } : nextDefinition;
          const saved = await onSaveInstrument(payload, { requireSaved: true });
          id = saved?.id || id;
        }
      }
      if (scope === "session" && definition.scope === "local") {
        if (!onDeleteLibraryInstrument) throw new Error("Library removal is unavailable");
        await onDeleteLibraryInstrument(definition.id);
      }
      const latest = (latestSessionDataRef.current[kind === "uut" ? "uuts" : "tmdes"] || []).find(row => sameId(row.id, item.id));
      if (!latest) return;
      persistInlineItemDetail(kind, replaceSessionDefinitionIdentity(latest, { ...latest.instrument,
        id, libraryInstrumentId: id, scope, localOverride: true,
        ...(definition.scope === "pending" ? { reviewVersion: nextDefinition.reviewVersion } : {}),
        sourceId: nextDefinition.sourceId, validatedSnapshot: nextDefinition.validatedSnapshot }), { skipLibrarySave: true });
      setLocalLibraryChoices(previous => ({ ...previous, [key]: scope }));
    } catch (error) {
      setNotification?.({
        title: item.instrument?.scope === "pending" ? "Could not withdraw instrument" : scope === "local" ? "Could not save instrument to Local" : "Could not return instrument to Session",
        message: formatInstrumentSyncError(error),
        copyable: true,
      });
    } finally {
      syncScopeChanges.current.delete(key);
    }
  };
  const handleDemoteItem = (kind, item) => {
    const state = computeSyncState(item.instrument || {});
    if (state !== "red") changeItemSyncScope(kind, item, state === "green" || state === "yellow" ? "local" : "session");
  };

  const handleSyncItem = (kind, item) => {
    if (!setNotification || !item) return;
    const instrument = itemInstrumentForLibrary(kind, item);
    const state = computeSyncState(instrument);
    const label = libraryLabel(instrument);

    if (state === "red") { changeItemSyncScope(kind, item, "local"); return; }
    if (state === "green" || state === "yellow") return;

    setNotification({
      title: "Submit instrument for validation",
      message: `Submit ${label}? ${syncDiffSummary(getDiff(instrument))}`,
      confirmText: "Submit",
      onConfirm: async () => {
        const result = await syncToShared(instrument);
        if (result.ok && result.instrument) {
          replaceSyncedItem(kind, item, result.instrument);
          setLocalLibraryChoices((prev) => ({
            ...prev,
            [`${kind}:${item.id}`]: "local",
          }));
          setNotification({
            title: "Submitted for validation",
            message: `${label} is available in your library while an SME reviews it.`,
          });
          return;
        }
        setNotification({
          title: "Could not submit instrument for validation",
          message: result.message,
          copyable: true,
        });
      },
    });
  };
  const saveItemInstrumentToLocalLibrary = (kind, item) => {
    if (!onSaveInstrument || !item || ["session", "pending"].includes(item.instrument?.scope)) return;
    const instrument = itemInstrumentForLibrary(kind, item);
    // Never demote an in-sync shared instrument back to a local copy. If the
    // row is linked to the shared library and still matches its validated
    // snapshot (green link icon), then editing a session-only field (quantity,
    // asset id, distribution) must NOT rewrite the library record as
    // scope:"local" — doing so flipped a just-synced instrument back to Local
    // while the link stayed green (the "synced but shows Local" staleness).
    // Only persist a local copy once the definition has actually diverged.
    const linkedToShared =
      instrument.scope === "validated" || Boolean(instrument.sourceId);
    if (linkedToShared && computeSyncState(instrument) === "green") return;
    onSaveInstrument({
      ...instrument,
      scope: "local",
      sourceId:
        instrument.sourceId ||
        (instrument.scope === "validated" ? instrument.id : undefined),
      validatedSnapshot:
        instrument.validatedSnapshot ||
        (instrument.scope === "validated" ? buildValidatedSnapshot(instrument) : null),
    });
  };
  // New inline instruments (UUT and TMDE) are always saved to the local library
  // automatically — they stay local / out-of-sync until the user explicitly
  // syncs them to the shared library. No "Save Local vs Session Only" prompt.
  const promptLocalLibrarySave = (kind, item) => {
    if (!onSaveInstrument || !item?.instrument || item.instrument.scope === "session") return;
    const key = `${kind}:${item.id}`;
    setLocalLibraryChoices((prev) =>
      prev[key] === "local" ? prev : { ...prev, [key]: "local" },
    );
    saveItemInstrumentToLocalLibrary(kind, item);
  };
  const refreshPointTmdeInstance = (updatedItem, { reselectRange = false, previousItem, previousMasters } = {}) => {
    if (!onUpdateTestPoint || !updatedItem) return;
    // When the underlying instrument is swapped wholesale (library pick), the old
    // instance's range index no longer maps to the new range list — pick a range
    // that covers this point instead (Priority C). For plain inline edits the
    // ranges are stable, so keep the user's current selection.
    const reselectedIndex = reselectRange
      ? resolveUutRangeHelper(
          updatedItem,
          {},
          null,
          isDerived ? null : uutNominal,
        ).activeIndex
      : null;
    const currentInstances = rebindTmdeInstancesToMaster(tmdeTolerancesData || [], previousItem, updatedItem, previousMasters);
    const instancesForRefresh = reselectRange
      ? currentInstances.map((instance) =>
          tmdeInstanceMatchesMaster(instance, updatedItem)
            ? {
                ...instance,
                // A library replacement can invalidate the previous range id;
                // let the resolver use the freshly computed compatible index.
                rangeId: "",
                userRangeId: "",
                _index: reselectedIndex ?? 0,
                userRangeIndex: reselectedIndex ?? 0,
              }
            : instance,
        )
      : currentInstances;
    const refreshed = refreshTmdeInstancesFromMasters(
      instancesForRefresh,
      [updatedItem],
    );
    const nextTolerances = refreshed.map((instance, index) => {
      const previous = currentInstances[index];
      if (!previous || instance === previous) return instance;
      const measurementPoint = instance.measurementPoint || previous.measurementPoint;
      const fallbackUnit =
        measurementPoint?.unit || instance.unit || instance.functionUnit || "";
      return {
        ...instance,
        assetId: previous.assetId ?? instance.assetId ?? "",
        measurementPoint:
          measurementPoint && !measurementPoint.unit && fallbackUnit
            ? { ...measurementPoint, unit: fallbackUnit }
            : measurementPoint,
      };
    });
    const touched = currentInstances.some(
      (instance) => instance && tmdeInstanceMatchesMaster(instance, updatedItem),
    );

    if (touched) {
      onUpdateTestPoint({ tmdeTolerances: nextTolerances }, { recordUndo: false });
    }
  };
  const persistInlineItemDetail = (
    kind,
    updatedItem,
    { maybePromptLocal = false, skipLibrarySave = false } = {},
  ) => {
    if (!onSessionSave) return;
    const currentSession = latestSessionDataRef.current;
    const localizedItem = localizeSharedInstrumentEdit(updatedItem, instruments);
    const synchronized = synchronizeLocalInstrumentDefinitions(
      currentSession,
      localizedItem,
      kind,
    );
    const synchronizedItem = (
      kind === "uut" ? synchronized.uuts : synchronized.tmdes
    ).find((item) => String(item.id) === String(localizedItem.id)) || localizedItem;
    const nextSession = {
      ...currentSession,
      uuts: synchronized.uuts,
      tmdes: synchronized.tmdes,
      testPoints:
        kind === "tmde"
          ? applyTmdeIdentityToPoints(currentSession.testPoints || [], localizedItem)
          : currentSession.testPoints || [],
    };
    // Refresh every associated point, including points that have not been opened.
    nextSession.testPoints = nextSession.testPoints.map(point => {
      if (kind === "tmde") {
        const previous = currentSession.tmdes.find(item => sameId(item.id, synchronizedItem.id));
        const rebound = rebindTmdeInstancesToMaster(point.tmdeTolerances, previous, synchronizedItem, currentSession.tmdes);
        if (rebound !== point.tmdeTolerances) return { ...point, tmdeTolerances: refreshTmdeInstancesFromMasters(rebound, [synchronizedItem]) };
      }
      const updated = synchronized.uuts.find(item => pointUsesUut(point, item.id) &&
        currentSession.uuts?.find(previous => sameId(previous.id, item.id)) !== item);
      if (!updated) return point;
      const previous = currentSession.uuts.find(item => sameId(item.id, updated.id));
      const tolerance = findUpdatedUutToleranceForPoint(previous, updated, point);
      return tolerance ? { ...point, uutTolerance: tolerance } : point;
    });
    latestSessionDataRef.current = nextSession;
    onSessionSave(nextSession);
    if (
      !skipLibrarySave && onSaveInstrument && synchronizedItem.instrument?.scope !== "session" &&
      (synchronizedItem.instrument?.sourceId ||
        synchronizedItem.instrument?.scope === "local" ||
        localLibraryChoices[`${kind}:${localizedItem.id}`] === "local")
    ) {
      saveItemInstrumentToLocalLibrary(kind, synchronizedItem);
    } else if (maybePromptLocal && !skipLibrarySave && synchronizedItem.instrument?.scope !== "session") {
      promptLocalLibrarySave(kind, synchronizedItem);
    }
    synchronized.tmdes.forEach((nextItem) => {
      const previousItem = (currentSession.tmdes || []).find(
        (item) => String(item.id) === String(nextItem.id),
      );
      if (previousItem && previousItem !== nextItem) {
        refreshPointTmdeInstance(nextItem, { previousItem, previousMasters: currentSession.tmdes });
      }
    });
  };

  const sortAndPersistRangeGroupDetail = (key) => {
    if (!onSessionSave || !key) return;
    const [kind, itemId] = String(key).split(":");
    const listKey = kind === "uut" ? "uuts" : "tmdes";
    const item = (sessionData[listKey] || []).find(
      (candidate) => String(candidate.id) === String(itemId),
    );
    if (!item) return;
    const sorted = sortRangesInItem(item);
    if (sorted !== item) persistInlineItemDetail(kind, sorted);
  };

  const handleDetailUutDescEdit = (uutId, field, value) => {
    if (!onSessionSave) return;
    if (field === "nickname") {
      const currentSession = latestSessionDataRef.current;
      const nextItems = (currentSession.uuts || []).map((item) =>
        sameId(item.id, uutId) ? { ...item, nickname: value } : item,
      );
      const nextSession = { ...currentSession, uuts: nextItems };
      latestSessionDataRef.current = nextSession;
      onSessionSave(nextSession);
      return;
    }
    let updatedItem = null;
    (latestSessionDataRef.current.uuts || []).forEach((u) => {
      if (u.id !== uutId) return;
      updatedItem =
        field === "name"
          ? {
              ...u,
              description: value,
              // Mirror onto the instrument's description so the name is part of
              // the SHARED spec (sync diverges, re-import uses the new name).
              instrument: { ...(u.instrument || {}), description: value },
            }
          : {
              ...u,
              instrument: {
                ...(u.instrument || {}),
                [field === "make" ? "manufacturer" : "model"]: value,
              },
            };
    });
    if (updatedItem) {
      persistInlineItemDetail("uut", updatedItem, { maybePromptLocal: true });
    }
  };
  const handleDetailTmdeDescEdit = (tmdeId, field, value) => {
    if (!onSessionSave) return;
    if (field === "nickname") {
      const currentSession = latestSessionDataRef.current;
      let updatedItem = null;
      const nextItems = (currentSession.tmdes || []).map((item) => {
        if (!sameId(item.id, tmdeId)) return item;
        updatedItem = { ...item, nickname: value };
        return updatedItem;
      });
      if (!updatedItem) return;
      const nextSession = {
        ...currentSession,
        tmdes: nextItems,
        testPoints: applyTmdeIdentityToPoints(
          currentSession.testPoints || [],
          updatedItem,
        ),
      };
      latestSessionDataRef.current = nextSession;
      onSessionSave(nextSession);
      return;
    }
    let updatedItem = null;
    (latestSessionDataRef.current.tmdes || []).forEach((t) => {
      if (t.id !== tmdeId) return;
      updatedItem =
        field === "name"
          ? {
              ...t,
              name: value,
              // Mirror onto the instrument's description so the name is part of
              // the SHARED spec (sync diverges, re-import uses the new name).
              instrument: { ...(t.instrument || {}), description: value },
            }
          : {
              ...t,
              instrument: {
                ...(t.instrument || {}),
                [field === "make" ? "manufacturer" : "model"]: value,
              },
            };
    });
    if (updatedItem) {
      persistInlineItemDetail("tmde", updatedItem, { maybePromptLocal: true });
    }
  };

  // --- Library pick from the description dropdown (auto-creates the area) ---
  const ensureAreaForInstrument = (areas, inst, { hiddenFromSidebar = false } = {}) => {
    const areaName = (inst.measurementArea || "").trim();
    if (!areaName) return { areas, area: null };
    const existing = (areas || []).find(
      (a) => (a.name || "").toLowerCase() === areaName.toLowerCase(),
    );
    if (existing) return { areas, area: existing };
    const color =
      typeof inst.measurementAreaColor === "string" &&
      inst.measurementAreaColor.startsWith("#")
        ? inst.measurementAreaColor
        : newMeasurementAreaColor({ ...sessionData, measurementAreas: areas });
    const area = { id: uuidv4(), name: areaName, color, hiddenFromSidebar };
    return { areas: [...(areas || []), area], area };
  };
  const findLinkedLocalInstrument = (inst) => {
    const sourceId = inst?.sourceId || (inst?.scope === "validated" ? inst.id : null);
    if (!sourceId) return null;
    return (instruments || []).find(
      (candidate) =>
        candidate.scope === "local" &&
        String(candidate.sourceId) === String(sourceId),
    );
  };
  const instrumentDefFromLibrary = (existing, inst, { track = false, localCopy = false } = {}) => {
    const pickedLocalId = ["local", "pending"].includes(inst.scope) ? inst.id : null;
    const sourceId = inst.sourceId || (inst.scope === "validated" ? inst.id : undefined);
    const shouldTrack = inst.scope !== "session" && (track || inst.scope === "pending" || Boolean(sourceId));
    return {
      ...inst,
      id: pickedLocalId || existing?.id || uuidv4(),
      manufacturer: inst.manufacturer || "",
      model: inst.model || "",
      description: inst.description || "",
      functions: inst.functions || [],
      libraryInstrumentId: shouldTrack ? inst.id : pickedLocalId || undefined,
      scope: shouldTrack ? (localCopy ? "local" : inst.scope) : inst.scope === "session" ? "session" : "local",
      sourceId: shouldTrack ? sourceId : undefined,
      validatedSnapshot:
        shouldTrack && (inst.scope === "validated" || localCopy)
          ? buildValidatedSnapshot(inst)
          : shouldTrack
            ? existing?.validatedSnapshot || inst.validatedSnapshot || null
            : null,
    };
  };
  const libraryLabel = (inst) =>
    inst.description ||
    `${inst.manufacturer || ""} ${inst.model || ""}`.trim() ||
    "Instrument";
  const applyPickedLibraryUut = (uutId, inst, options = {}) => {
    inst = instrumentForRole(inst, "uut");
    if (!onSessionSave) return;
    let updatedItem = null;
    const uuts = (sessionData.uuts || []).map(item => item.id === uutId
      ? (updatedItem = {
          ...item,
          description: inst.description || "",
          ranges: undefined,
          libraryInstrumentId: options.track ? (inst.scope === "pending" ? inst.id : inst.sourceId || inst.id) : undefined,
          instrument: instrumentDefFromLibrary(item.instrument, inst, options),
        })
      : item);
    onSessionSave({ ...sessionData, uuts });
    if (updatedItem && (!options.track || options.saveLocal))
      saveItemInstrumentToLocalLibrary("uut", updatedItem);
  };
  const applyPickedLibraryTmde = (tmdeId, inst, options = {}) => {
    if (!onSessionSave) return;
    let updatedItem = null;
    const tmdes = (sessionData.tmdes || []).map(item => item.id === tmdeId
      ? (updatedItem = {
          ...item,
          name: inst.description || "", isInstrumentBased: true,
          ranges: undefined,
          libraryInstrumentId: options.track ? (inst.scope === "pending" ? inst.id : inst.sourceId || inst.id) : undefined,
          instrument: instrumentDefFromLibrary(item.instrument, inst, options),
        })
      : item);
    onSessionSave({ ...sessionData, tmdes });
    if (updatedItem && (!options.track || options.saveLocal))
      saveItemInstrumentToLocalLibrary("tmde", updatedItem);
    if (updatedItem) refreshPointTmdeInstance(updatedItem, { reselectRange: true });
  };
  const promptLibraryPick = (kind, itemId, inst) => {
    // Load exactly the entry the user picked — never silently substitute a
    // diverged local copy for the shared one (or vice-versa). Picking the
    // shared (validated) entry gives the in-sync version; picking a local entry
    // gives that local version. Tracking stays available via the Sync badge.
    const isShared = inst.scope === "validated";
    const options = isShared
      ? { track: true, localCopy: false }
      : { track: inst.scope === "pending" || Boolean(inst.sourceId) };
    if (kind === "uut") applyPickedLibraryUut(itemId, inst, options);
    else applyPickedLibraryTmde(itemId, inst, options);
  };

  // --- Range bounds / unit / resolution / add / remove ---
  // Clearing bounds preserves the row and its specifications; deletion is explicit.
  const handleEditRangeBoundDetail = (kind, item, rangeId, field, value) => {
    if (!onSessionSave) return;
    persistInlineItemDetail(kind, applyItemRangePatch(item, rangeId, { [field]: value }));
  };
  const setRangeUnitDetail = (kind, item, rangeId, value) =>
    persistInlineItemDetail(kind, applyRangeUnitChange(item, rangeId, value));
  const patchRangeDetail = (kind, item, rangeId, patch) =>
    persistInlineItemDetail(kind, applyItemRangePatch(item, rangeId, patch));
  const ensureInitialRangeDetail = (kind, item) => {
    if (!onSessionSave) return;
    const { item: withRange, newRangeId } = addRangeToItem(item, null);
    persistInlineItemDetail(kind, withRange);
    const setIdx = kind === "uut" ? setLocalRangeIndices : setTmdeRangeIndices;
    const ranges = resolveUutRangeHelper(withRange, {}, null, null).ranges || [];
    const index = ranges.findIndex((range) => sameId(range.id, newRangeId));
    setIdx((prev) => ({ ...prev, [item.id]: index >= 0 ? index : 0 }));
  };
  const setRangeResolutionDetail = (kind, item, rangeId, value) =>
    persistInlineItemDetail(
      kind,
      applyItemRangePatch(item, rangeId, { resolution: value }),
    );
  const setRangeResolutionUnitDetail = (kind, item, rangeId, value) =>
    persistInlineItemDetail(
      kind,
      applyItemRangePatch(item, rangeId, { resolutionUnit: value }),
    );
  const setRangeResolutionDistributionDetail = (kind, item, rangeId, value) =>
    persistInlineItemDetail(
      kind,
      applyItemRangePatch(item, rangeId, {
        resolutionDistribution: value,
        measuringResolutionDistribution: value,
      }),
    );
  // Spec-band distribution (the Distribution column) — writes the divisor back to
  // the same range tolerance the tolerance editor owns.
  const setRangeBandDistributionDetail = (kind, item, rangeId, value) => {
    if (!onSessionSave) return;
    const cur = getItemRangeTolerance(item, rangeId) || {};
    persistInlineItemDetail(
      kind,
      applyItemRangeTolerance(item, rangeId, applyBandDistribution(cur, value)),
    );
  };
  const handleRemoveRangeDetail = (kind, item, rangeId) => {
    if (!onSessionSave) return;
    const updated = removeParentRangeFromItem(item, rangeId);
    persistInlineItemDetail(kind, updated);
    const setIdx = kind === "uut" ? setLocalRangeIndices : setTmdeRangeIndices;
    setIdx((prev) => {
      const next = { ...prev };
      delete next[item.id];
      return next;
    });
  };
  const handleAddBlankRangeDetail = (
    kind,
    item,
    activeRangeId,
    { focusNew = false } = {},
  ) => {
    if (!onSessionSave) return;
    const currentSession = latestSessionDataRef.current;
    const listKey = kind === "uut" ? "uuts" : "tmdes";
    const currentItem = (currentSession[listKey] || []).find(
      (candidate) => String(candidate.id) === String(item.id),
    ) || item;
    const { item: updated, newRangeId } = addRangeToItem(
      currentItem,
      activeRangeId,
    );
    persistInlineItemDetail(kind, updated);
    if (focusNew && newRangeId) {
      setExpandedRangeKeys(previous => new Set(previous).add(itemStateKey(kind, item.id)));
      setPendingRangeEditKey(`${itemStateKey(kind, item.id)}:${newRangeId}`);
    }
  };
  const handleDeleteSelectedRanges = (selection = selectedRangeIds, qualifierDepth = 0) => {
    if (!onSessionSave) return;
    const next = { ...latestSessionDataRef.current };
    for (const kind of ["uut", "tmde"]) {
      const list = kind === "uut" ? "uuts" : "tmdes";
      next[list] = (next[list] || []).map(item => {
        const ids = selection[itemStateKey(kind, item.id)];
        return ids?.length ? (qualifierDepth ? cutQualifierRows(item, ids, qualifierDepth) : removeSelectedRangesFromItem(item, ids)) : item;
      });
    }
    latestSessionDataRef.current = next;
    onSessionSave(next);
    setSelectedRangeIds({});
  };
  // Create a range from the buffered ghost add-row (see SummaryDashboard twin).
  const materializeGhostRangeDetail = (
    kind,
    item,
    activeRangeId,
    { min, max, unit, isSingleValue, value },
    { openTolerance = false } = {},
  ) => {
    if (!onSessionSave) return;
    if (isSingleValue ? value === "" : min === "" && max === "") return;
    const { item: withRange, newRangeId } = addRangeToItem(item, activeRangeId);
    const patch = isSingleValue
      ? { isSingleValue: true, value, min: value, max: value, unit }
      : { min, max, unit };
    const updated = applyItemRangePatch(withRange, newRangeId, patch);
    persistInlineItemDetail(kind, updated);
    if (openTolerance) {
      handoffMaterializedRangeToTolerance({
        kind,
        itemId: item.id,
        newRangeId,
        setPendingToleranceRangeKey,
        setExpandedRangeKeys,
      });
    }
    const setIdx = kind === "uut" ? setLocalRangeIndices : setTmdeRangeIndices;
    const resolved = resolveUutRangeHelper(updated, {}, null, null).ranges || [];
    const newIdx = newRangeId ? resolved.findIndex((r) => sameId(r.id, newRangeId)) : -1;
    setIdx((prev) => ({ ...prev, [item.id]: newIdx >= 0 ? newIdx : 0 }));
  };
  // Instant, confirm-free deletion (context-menu delete path).
  const deleteRangeDetail = (kind, item, rangeId) => {
    if (!onSessionSave) return;
    const pruned = removeRangeFromItem(item, rangeId);
    if (pruned === item) return;
    handleRemoveRangeDetail(kind, item, rangeId);
  };

  const toggleShowAllRangesDetail = (kind, stateId, itemId = stateId) => {
    const key = itemStateKey(kind, stateId);
    const isExpanded = expandedRangeKeys.has(key);
    if (isExpanded) {
      sortAndPersistRangeGroupDetail(itemStateKey(kind, itemId));
    }
    setRangeEditingKeys((previous) => {
      const next = new Set(previous);
      if (isExpanded) next.delete(key);
      else next.add(key);
      return next;
    });
    setExpandedRangeKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const isShowingAllRangesDetail = (kind, itemId) =>
    expandedRangeKeys.has(itemStateKey(kind, itemId));

  // Click-away/Escape collapse for the expanded range column (Summary twin).
  useEffect(() => {
    if (expandedRangeKeys.size === 0) return undefined;
    const onMouseDownCapture = (e) => {
      rangeClickGroupRef.current = isInstrumentScrollTarget(e.target) ? { scrolling: true } : getRangeColumnClickContext(e.target);
    };
    const onDown = (e) => {
      if (document.querySelector(".custom-unit-dialog")) return;
      // Resizing is a layout action, not a click-away from the active editor.
      if (isInstrumentScrollTarget(e.target) || rangeClickGroupRef.current?.scrolling) return;
      if (e.target?.closest?.(".instrument-size-control, .instrument-column-insert-button")) return;
      // UnitSelect renders its options in a body-level portal. Selecting an
      // option is still an interaction with this range group, not a click-away
      // that should collapse the expanded table.
      if (e.target?.closest?.(INLINE_EDITOR_PORTAL_SELECTOR)) return;
      // Clicking a non-focusable area (a plain cell/background) does NOT blur a
      // focused inline editor, so its onBlur commit — new range, tolerance edit,
      // cleared bounds — would never run before the list collapses. Force the
      // focused editor to blur first so its commit lands.
      const liveClickContext = getRangeColumnClickContext(e.target);
      const clickContext = liveClickContext.key
        ? liveClickContext
        : rangeClickGroupRef.current;
      const clickedRangeKey = clickContext?.key || null;
      const clickedInsideRangeColumn =
        Boolean(clickedRangeKey) && clickContext?.inRangeColumn;
      const clickedInsideRangeGroup = Boolean(clickedRangeKey);
      if (!clickedInsideRangeGroup) {
        const ae = document.activeElement;
        if (ae && typeof ae.blur === "function" && ae.closest?.("[data-range-group]")) {
          ae.blur();
        }
      }
      if (clickedInsideRangeGroup && !clickedInsideRangeColumn) {
        setRangeEditingKeys((prev) => {
          if (!prev.has(clickedRangeKey)) return prev;
          const next = new Set(prev);
          next.delete(clickedRangeKey);
          return next;
        });
      }
      const keysToCollapse = [];
      expandedRangeKeys.forEach((key) => {
        const inside = clickedInsideRangeGroup && clickedRangeKey === key;
        if (!inside) keysToCollapse.push(key);
      });
      if (keysToCollapse.length === 0) return;
      setExpandedRangeKeys((prev) => {
        const next = new Set(prev);
        keysToCollapse.forEach((key) => next.delete(key));
        return next;
      });
      setRangeEditingKeys((prev) => {
        const next = new Set(prev);
        keysToCollapse.forEach((key) => next.delete(key));
        return next;
      });
    };
    const onKeyDown = (e) => {
      if (e.key !== "Escape") return;
      document.activeElement?.blur?.();
      setExpandedRangeKeys(new Set());
      setRangeEditingKeys(new Set());
    };
    // Listen on "click" (fires after mousedown -> blur -> mouseup) so any
    // in-progress editor commits its onBlur BEFORE the list collapses and
    // unmounts it. A mousedown listener would collapse first and swallow the
    // pending commit (lost new range / tolerance / cleared bounds).
    document.addEventListener("mousedown", onMouseDownCapture, true);
    document.addEventListener("click", onDown, true);
    document.addEventListener("keydown", onKeyDown, true);
    return () => {
      document.removeEventListener("mousedown", onMouseDownCapture, true);
      document.removeEventListener("click", onDown, true);
      document.removeEventListener("keydown", onKeyDown, true);
    };
  }, [expandedRangeKeys]);

  const setRangeToleranceComponentDetail = (
    kind,
    item,
    activeRange,
    typeKey,
    component,
  ) => {
    if (!onSessionSave) return;
    const rangeKey = rangeIdOf(activeRange);
    const cur = getItemRangeTolerance(item, rangeKey) || {};
    // Prune blank terms in the same write (see setRangeToleranceComponent).
    const next = applyToleranceCaseChange(cur, typeKey, component);
    persistInlineItemDetail(
      kind,
      applyItemRangeTolerance(item, rangeKey, next),
    );
  };

  // --- Range & tolerance header add/delete (act on the single-selected row) ---
  const getSelectedRangeTargetDetail = (kind) => {
    const ids = kind === "uut" ? selectedUutIds : selectedTmdeIds;
    if (!ids.length) return null;
    const items = kind === "uut" ? sessionData.uuts || [] : sessionData.tmdes || [];
    const item = items.find((c) => c.id === ids[0]);
    if (!item) return null;
    const rangeIndices = kind === "uut" ? localRangeIndices : tmdeRangeIndices;
    const { ranges, activeRange } = resolveUutRangeHelper(
      item,
      rangeIndices,
      null,
      null,
    );
    return { item, ranges, activeRange };
  };

  // Detailed-View counterparts of activateRangeRow / renderRangeRowCells (see
  // the Session-Overview panel). Same behaviour, wired to the *Detail handlers
  // and this view's extra columns. `cols` carries the per-column index used for
  // column-hover highlighting, which differs between the UUT and TMDE tables.
  const activateRangeRowDetail = (kind, itemId, index) => {
    onInstrumentSelection();
    if (kind === "uut") {
      setSelectedTmdeIds([]);
      setSelectedUutIds([itemId]);
    } else {
      setSelectedUutIds([]);
      setSelectedTmdeIds([itemId]);
    }
    const setIdx = kind === "uut" ? setLocalRangeIndices : setTmdeRangeIndices;
    setIdx((prev) => ({ ...prev, [itemId]: index }));
  };
  const selectRangeRowDetail = (event, kind, item, index, rangeId, stateItemId = item.id) => {
    if (event.target.closest(INLINE_EDITOR_PORTAL_SELECTOR)) return;
    if (event.button !== undefined && event.button !== 0) return;
    setSelectedInstrumentArea(null);
    if (event.target.closest('input, select, textarea, .inline-unit-select, .range-row-add, .range-row-delete, .range-qualifier-add, .instrument-row-tools button, .instrument-order-controls')) return;
    pasteDestinationRef.current = { kind, areaKey: pasteAreaFromEvent(event, item), targetId: item.id };
    selectedInstrumentAreasRef.current[`${kind}:${item.id}`] = pasteAreaFromEvent(event, item);
    clipboardDepthRef.current = Number(event.target.closest("[data-qualifier-cell]")?.dataset.qualifierCell || 0);
    const next = instrumentRowSelectionFromEvent(event, selectedRangeIds, lastSelectionTarget === "range" ? "range" : "instrument", rangeSelectionAnchorRef.current);
    rangeSelectionAnchorRef.current = { table: event.currentTarget.closest("table"), index: next.anchor };
    setSelectedRangeIds(next.ranges);
    setLastSelectionTarget(next.mode === "range" ? "range" : kind);
    setSelectedUutIds((sessionData.uuts || []).filter(row => next.ranges[itemStateKey("uut", row.id)]?.length).map(row => row.id));
    setSelectedTmdeIds((sessionData.tmdes || []).filter(row => next.ranges[itemStateKey("tmde", row.id)]?.length).map(row => row.id));
    setLocalRangeIndices(previous => kind === "uut" && Number.isInteger(index) ? { ...previous, [item.id]: index, [stateItemId]: index } : previous);
    setTmdeRangeIndices(previous => kind === "tmde" && Number.isInteger(index) ? { ...previous, [item.id]: index, [stateItemId]: index } : previous);
    if (event.ctrlKey || event.metaKey || event.shiftKey) { event.preventDefault(); event.stopPropagation(); }
  };
  const openRangeToleranceDetail = (kind, item, range) => {
    const rangeKey = rangeIdOf(range);
    if (!rangeKey) return;
    setPendingToleranceRangeKey(
      `${itemStateKey(kind, item.id)}:${rangeKey}`,
    );
  };
  const requestRangeEditAfterExpandDetail = (kind, item, range) => {
    const rangeKey = rangeIdOf(range);
    if (!rangeKey) return;
    setPendingRangeEditKey(`${itemStateKey(kind, item.id)}:${rangeKey}`);
  };

  const saveInstrumentSources = (kind, item, transform) => {
    const current = latestSessionDataRef.current[kind === "uut" ? "uuts" : "tmdes"]?.find(entry => sameId(entry.id, item.id)) || item;
    persistInlineItemDetail(kind, withInstrumentUncertaintySources(current, transform(instrumentUncertaintySources(current))));
  };
  const addInstrumentSource = (role, item, kind, range) => saveInstrumentSources(role, item, sources => [...sources, {
    id: uuidv4(), name: "", kind, tolerance: {},
    ...(kind !== "parametric" ? { dynamicDefinition: createDynamicDefinition(kind, range, range) } : {}),
  }]);
  // Additional uncertainties sit under the ranges of either instrument role.
  const renderInstrumentSources = (kind, item, { rowKey, functionKey, activeRange, isSelected }) => {
    const sources = instrumentUncertaintySources(item);
    const selectionKey = itemStateKey(kind, item.id);
    const { qualifierEnabled } = kind === "uut" ? uutTableColumns : tmdeTableColumns;
    return sources.map((source, sourceIndex) => {
      const rowId = uncertaintyRowId(source.id);
      const isRowSelected = selectedRangeIds[selectionKey]?.includes(rowId);
      return <InstrumentUncertaintyRow key={source.id} source={source} sourceIndex={sourceIndex} sourceCount={sources.length}
        qualifierEnabled={qualifierEnabled} includeDistribution={kind === "tmde"}
        onAddSecondary={type => addInstrumentSource(kind, item, type, activeRange)}
        showRowActions={lastSelectionTarget === "range" && isRowSelected}
        selected={isRowSelected ?? isSelected}
        rowProps={{
          "data-instrument-id": item.id,
          "data-selection-key": selectionKey,
          "data-range-group": itemStateKey(kind, rowKey),
          "data-measurement-area": functionKey,
          onMouseDownCapture: event => selectRangeRowDetail(event, kind, item, null, rowId, rowKey),
          onClickCapture: event => { if (event.ctrlKey || event.metaKey || event.shiftKey) { event.preventDefault(); event.stopPropagation(); } },
          onContextMenu: event => openUncertaintyRowMenu(event, kind, item, source),
        }}
        style={functionBadgeStyle(functionKey)}
        activeRange={activeRange}
        referencePoint={getInstrumentToleranceNominal(kind, item, activeRange)}
        onChange={updated => saveInstrumentSources(kind, item, values => values.map(value => value.id === source.id ? updated : value))}
        onRemove={() => saveInstrumentSources(kind, item, values => values.filter(value => value.id !== source.id))}
        renderCustomAfter={anchor => customColumnsAfter(kind, customColumnsFor(kind), anchor, qualifierEnabled).map(column => <td key={column.key} data-custom-column={`custom:${column.key}`} />)}
      />;
    });
  };
  const renderRangeRowCellsDetail = (
    kind,
    item,
    range,
    {
      includeDistribution,
      cols,
      canDeleteRange = true,
      rangeIndex = 0,
      totalRanges = 1,
      nextRange = null,
      stateId = item.id,
      renderCustomAfter = () => null,
    },
  ) => {
    const rangeKey = rangeIdOf(range);
    const rangeView = getRangeView(item);
    const tolerance = rangeView.tolerances.get(String(rangeKey)) || getItemRangeTolerance(item, rangeKey) || range;
    const rangeGroupKey = itemStateKey(kind, stateId);
    // Whole-instrument selection also includes range IDs for copy/delete, but
    // range controls belong only to an explicitly selected range.
    const showRangeActions = lastSelectionTarget === "range" && (selectedRangeIds[itemStateKey(kind, item.id)] || []).some(id => sameId(id, rangeKey));

    const qualifierEnabled = (kind === "uut" ? uutTableColumns : tmdeTableColumns).qualifierEnabled;
    const splitQualifierCells = customColumnsFor(kind).some(column => column.insertAfter === "range" || column.insertAfter?.startsWith("qualifier"));
    const span = rangeView.rowSpan(range);
    const updateQualifier = (action, patch, depth = 1) => {
      const current = (latestSessionDataRef.current[kind === "uut" ? "uuts" : "tmdes"] || []).find(entry => sameId(entry.id, item.id)) || item;
      const exists = getInstrumentRangeRows(current).some(row => sameId(rangeIdOf(row), rangeKey));
      const materialized = exists ? current : applyItemRangePatch(current, rangeKey, {});
      const targetId = exists ? rangeKey : rangeIdOf(getInstrumentRangeRows(materialized).at(-1));
      const result = editQualifierRange(materialized, targetId, action, patch, depth);
      persistInlineItemDetail(kind, result.item);
      if (action === "enable" || action === "add") setPendingQualifierEditKey(`${kind}:${item.id}:${result.newRangeId}:${depth}`);
    };
    return (
      <>
        {span > 0 && <td
          rowSpan={span}
          colSpan={range.qualifier || splitQualifierCells ? 1 : 1 + Number(qualifierEnabled)}
          data-range-cell="true"
          className="cell-value"
          onContextMenu={(event) =>
            openRangeRowMenu(event, kind, item, range, rangeIndex, totalRanges)
          }
        >
          <div
            className={`range-row-cell${showRangeActions ? "" : " range-row-cell--without-actions"}${hasBlankRange([range]) ? " range-row-cell--blank" : ""}`}
          >
            <RangeCell
              ranges={[range]}
              closeKey={Boolean(range.qualifier)}
              activeIndex={0}
              activeRange={range}
              editable
              onEditingChange={(editing) => {
                if (!editing) return;
                setExpandedRangeKeys(previous => previous.has(rangeGroupKey) ? previous : new Set(previous).add(rangeGroupKey));
                setRangeEditingKeys((previous) => {
                  if (previous.has(rangeGroupKey)) return previous;
                  return new Set(previous).add(rangeGroupKey);
                });
              }}
              onSelect={() => {}}
              onEditBound={(field, value) =>
                handleEditRangeBoundDetail(kind, item, rangeKey, field, value)
              }
              onEditUnit={(value) => setRangeUnitDetail(kind, item, rangeKey, value)}
              onPatchRange={(patch) => patchRangeDetail(kind, item, rangeKey, patch)}
              onClearRange={() => handleRemoveRangeDetail(kind, item, rangeKey)}
              onOpenTolerance={() => openRangeToleranceDetail(kind, item, range)}
              onAdvanceRange={() => handleAddBlankRangeDetail(kind, item, rangeKey, { focusNew: true })}
              openRequested={
                pendingRangeEditKey === `${itemStateKey(kind, item.id)}:${rangeKey}`
              }
              onRequestEditAfterExpand={() =>
                setPendingRangeEditKey(
                  `${itemStateKey(kind, item.id)}:${rangeKey}`,
                )
              }
              onOpenRequestHandled={() => setPendingRangeEditKey(null)}
              actionsVisible={showRangeActions}
            >
              <RangeRowControls
                onQualify={range.qualifier ? undefined : () => updateQualifier("enable")}
                onAdd={() => handleAddBlankRangeDetail(kind, item, rangeKey)}
                onRemove={() => handleRemoveRangeDetail(kind, item, rangeKey)}
                canRemove={canDeleteRange}
              />
            </RangeCell>
          </div>
        </td>}
        {renderCustomAfter("range")}
        {Array.from({ length: Number(qualifierEnabled) }, (_, index) => {
          const depth = index + 1;
          const qualifier = qualifierAt(range, depth);
          const columnKey = depth === 1 ? "qualifier" : `qualifier${depth}`;
          const custom = renderCustomAfter(columnKey);
          if (!qualifier) return splitQualifierCells ? <React.Fragment key={depth}><td data-qualifier-empty={depth} />{custom}</React.Fragment> : null;
          const rowSpan = rangeView.rowSpan(range, depth);
          if (!rowSpan) return <React.Fragment key={depth}>{custom}</React.Fragment>;
          const actionsSelected = rangeView.rows.slice(rangeIndex, rangeIndex + rowSpan)
            .some(row => (selectedRangeIds[itemStateKey(kind, item.id)] || []).some(id => sameId(id, rangeIdOf(row))));
          return <React.Fragment key={depth}><td rowSpan={rowSpan} colSpan={qualifier.qualifier || splitQualifierCells ? 1 : Number(qualifierEnabled) - depth + 1} data-range-cell="true" data-qualifier-cell={depth} data-actions-selected={actionsSelected || undefined} className="cell-value qualifier-range-cell" onContextMenu={event => openRangeRowMenu(event, kind, item, range, rangeIndex)}>
            <div className="range-row-cell">
              <RangeCell ranges={[qualifier]} activeIndex={0} activeRange={{ ...qualifier, id: `${rangeKey}:qualifier:${depth}` }} editable textMode
                closeKey={Boolean(qualifier.qualifier)}
                onEditBound={(field, value) => updateQualifier("patch", { [field]: value }, depth)}
                onEditUnit={unit => updateQualifier("patch", { unit }, depth)}
                onPatchRange={patch => updateQualifier("patch", patch, depth)}
                openRequested={pendingQualifierEditKey === `${kind}:${item.id}:${rangeKey}:${depth}`}
                onOpenRequestHandled={() => setPendingQualifierEditKey(null)}
                onAdvanceRange={() => updateQualifier("add", {}, depth)} />
              <span className="range-row-controls">
                {!qualifier.qualifier && <button type="button" className="range-qualifier-add" aria-label="Add nested qualifier" title="Add qualifier" onMouseDown={event => event.stopPropagation()} onClick={event => { event.stopPropagation(); updateQualifier("enable", {}, depth + 1); }}>+ Qual</button>}
                <SymbolButton add type="button" className="range-row-add" title="Add qualifier range" aria-label="Add qualifier range" onClick={event => { event.stopPropagation(); updateQualifier("add", {}, depth); }} />
                <SymbolButton type="button" className="range-row-delete" title="Delete qualifier range" aria-label="Delete qualifier range" onClick={event => { event.stopPropagation(); updateQualifier("remove", {}, depth); }} />
              </span>
            </div>
          </td>{custom}</React.Fragment>;
        })}

        <td
          data-range-tolerance-key={`${itemStateKey(kind, item.id)}:${rangeKey}`}
          className="cell-tolerance"
          title={getSpecRows(tolerance, range.unit)[0]}
        >
          <InlineToleranceCell biasRole={kind}
            onAddSecondary={type => addInstrumentSource(kind, item, type, range)}
            referencePoint={getInstrumentToleranceNominal(kind, item, range)}
            tolerance={tolerance}
            activeRange={range}
            editable
            showMeasurementStatus={kind === "uut"}
            openRequested={
              pendingToleranceRangeKey === `${itemStateKey(kind, item.id)}:${rangeKey}`
            }
            onOpenRequest={() =>
              setPendingToleranceRangeKey(
                `${itemStateKey(kind, item.id)}:${rangeKey}`,
              )
            }
            onOpenRequestHandled={() => setPendingToleranceRangeKey(null)}
            onCommit={(nextTypeKey, component) =>
              setRangeToleranceComponentDetail(kind, item, range, nextTypeKey, component)
            }
          />
        </td>
        {renderCustomAfter("tolerance")}

        {includeDistribution && (
          <>
            <td className="cell-distribution" title="Spec band distribution">
              <InlineDistributionCell
                divisor={getBandDistDivisor(tolerance)}
                onChange={(value) =>
                  setRangeBandDistributionDetail(kind, item, rangeKey, value)
                }
              />
            </td>
            {renderCustomAfter("distribution")}
          </>
        )}

        <td
          className="cell-value"
          title={formatResolutionLabel(range)}
        >
          <ResolutionCellInput
            value={range?.resolution ?? range?.measuringResolution}
            unit={range?.resolutionUnit ?? range?.measuringResolutionUnit}
            fallbackUnit={range?.unit}
            distribution={range?.resolutionDistribution ?? range?.measuringResolutionDistribution}
            openRequested={
              pendingResolutionRangeKey ===
              `${itemStateKey(kind, item.id)}:${rangeKey}`
            }
            onOpenRequest={() =>
              setPendingResolutionRangeKey(
                `${itemStateKey(kind, item.id)}:${rangeKey}`,
              )
            }
            onOpenRequestHandled={() => setPendingResolutionRangeKey(null)}
            onCommit={(v) => setRangeResolutionDetail(kind, item, rangeKey, v)}
            onCommitUnit={(value) => setRangeResolutionUnitDetail(kind, item, rangeKey, value)}
            onCommitDistribution={(value) =>
              setRangeResolutionDistributionDetail(kind, item, rangeKey, value)
            }
          />
        </td>
        {renderCustomAfter("resolution")}
      </>
    );
  };

  // Buffered "add" row for the Detailed View (see SummaryDashboard twin). The
  // extra Distribution column means the ghost mirrors includeDistribution.
  const renderGhostRangeRowDetail = (
    kind,
    item,
    activeRange,
    { includeDistribution, stateId = item.id },
  ) => (
    <GhostRangeRow
      key={`ghost-${kind}-${stateId}`}
      unit={firstRangeUnit(item, rangeIdOf(activeRange))}
      includeDistribution={includeDistribution}
      dataGroup={itemStateKey(kind, stateId)}
      onMaterialize={(bounds, options) =>
        materializeGhostRangeDetail(
          kind,
          item,
          rangeIdOf(activeRange) ?? null,
          bounds,
          options,
        )
      }
    />
  );
  const renderRangeExpandButtonDetail = (kind, item, rangeCount) => {
    if (!onSessionSave) return null;
    return (
      <button
        type="button"
        className="range-expand-btn"
        title="Edit ranges"
        aria-label="Edit ranges"
        onClick={(e) => {
          e.stopPropagation();
          toggleShowAllRangesDetail(kind, item.id);
        }}
      >
        <FontAwesomeIcon icon={faChevronDown} size="xs" />
        <span className="range-expand-btn-label">
          {rangeCount > 1 ? `${rangeCount} ranges` : "edit / add"}
        </span>
      </button>
    );
  };

  const equationInputRef = useRef(null);
  const equationEditorSurfaceRef = useRef(null);
  const symbolMenuRef = useRef(null);
  const symbolButtonRef = useRef(null);
  const libraryButtonRef = useRef(null);
  const libraryMenuRef = useRef(null);
  const [isLibraryOpen, setIsLibraryOpen] = useState(false);
  useExclusiveMenu(isLibraryOpen, () => setIsLibraryOpen(false));
  useExclusiveMenu(isSymbolMenuOpen, () => setIsSymbolMenuOpen(false));
  const [libraryMenuPosition, setLibraryMenuPosition] = useState({
    top: 0,
    left: 0,
  });
  const equationDraftKey = `equation:${sessionData.id}:${testPointData.id}`;
  const [isEquationEditorOpen, setIsEquationEditorOpen] = useState(() => readEditorDraft(equationDraftKey) !== null);
  const [equationDraft, setEquationDraft] = useState(() => readEditorDraft(equationDraftKey) ?? testPointData.equationString ?? "");
  const equationDraftRef = useRef(equationDraft);
  const equationCommitRef = useRef(null);
  const changeEquationDraft = value => { equationDraftRef.current = value; setEquationDraft(value); saveEditorDraft(equationDraftKey, value); };
  useEffect(() => {
    const saved = readEditorDraft(equationDraftKey);
    equationDraftRef.current = saved ?? testPointData.equationString ?? "";
    setEquationDraft(equationDraftRef.current);
    if (saved !== null) setIsEquationEditorOpen(true);
  }, [testPointData.id, testPointData.equationString]);
  const commitEquationDraft = () => { equationCommitRef.current?.(equationDraftRef.current); clearEditorDraft(equationDraftKey); };


  useEffect(() => {
    if (!isEquationEditorOpen) return;
    window.addEventListener(FLUSH_EDITORS, commitEquationDraft);
    return () => window.removeEventListener(FLUSH_EDITORS, commitEquationDraft);
  });
  const openEquationEditor = useCallback(() => {
    setIsEquationEditorOpen(true);
    // Focus after the editor is mounted so the equation can be edited without
    // requiring a second click.
    window.requestAnimationFrame(() => equationInputRef.current?.focus());
  }, []);

  const handleEquationPreviewKeyDown = useCallback(
    (event) => {
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        openEquationEditor();
      }
    },
    [openEquationEditor],
  );

  // Match the inline tables' click-away behavior: menus and the editor stay
  // interactive, while any click elsewhere commits the current text and
  // returns the equation to its compact KaTeX presentation.
  useEffect(() => {
    if (!isEquationEditorOpen) return undefined;
    const handleEquationEditorClickAway = (event) => {
      const target = event.target;
      const insideInput = equationInputRef.current?.contains(target);
      const insideSymbolButton = symbolButtonRef.current?.contains(target);
      const insideLibraryButton = libraryButtonRef.current?.contains(target);
      const insideSymbolMenu = symbolMenuRef.current?.contains(target);
      const insideLibraryMenu = libraryMenuRef.current?.contains(target);
      if (
        insideInput ||
        insideSymbolButton ||
        insideLibraryButton ||
        insideSymbolMenu ||
        insideLibraryMenu
      ) return;
      commitEquationDraft();
      setIsEquationEditorOpen(false);
      setIsSymbolMenuOpen(false);
      setIsLibraryOpen(false);
    };
    document.addEventListener("click", handleEquationEditorClickAway);
    return () =>
      document.removeEventListener("click", handleEquationEditorClickAway);
  }, [isEquationEditorOpen]);

  // Remembers the friendly name last given to each equation symbol on the
  // active point, so a variable that temporarily disappears while the user
  // edits the equation (e.g. deleting "l" from "w*l" and retyping it) gets its
  // name — and therefore its TMDE assignments — back when it reappears.
  const rememberedVariableNamesRef = useRef({});
  const rememberedPointIdRef = useRef(null);
  if (rememberedPointIdRef.current !== (testPointData?.id ?? null)) {
    rememberedPointIdRef.current = testPointData?.id ?? null;
    rememberedVariableNamesRef.current = {
      ...(testPointData?.variableMappings || {}),
    };
  }

  // --- NEW: Row Selection Handlers ---
  const handleUutClick = (e, id) => {
    pasteDestinationRef.current = { kind: "uut", areaKey: pasteAreaFromEvent(e, {}), targetId: id };
    selectedInstrumentAreasRef.current[`uut:${id}`] = pasteAreaFromEvent(e, {});
    if (!isInlineRowControlTarget(e.target) || isModifiedInstrumentSelection(e)) {
      setSelectedInstrumentArea(null);
      onInstrumentSelection();
      if (!(e.ctrlKey || e.metaKey || e.shiftKey)) setSelectedTmdeIds([]);
      tmdeSelectionAnchorRef.current = null;
      setLastSelectionTarget("uut");
      if (!(e.ctrlKey || e.metaKey || e.shiftKey)) setSelectedRangeIds({});
    }
    handleRowSelection(
      e,
      id,
      setSelectedUutIds,
      Array.from(new Set(visibleDetailUutRows.filter((row) => row.type === "item").map((row) => row.item.id))),
      uutSelectionAnchorRef,
    );
  };
  const handleTmdeClick = (e, id) => {
    pasteDestinationRef.current = { kind: "tmde", areaKey: pasteAreaFromEvent(e, {}), targetId: id };
    selectedInstrumentAreasRef.current[`tmde:${id}`] = pasteAreaFromEvent(e, {});
    if (!isInlineRowControlTarget(e.target) || isModifiedInstrumentSelection(e)) {
      setSelectedInstrumentArea(null);
      onInstrumentSelection();
      if (!(e.ctrlKey || e.metaKey || e.shiftKey)) setSelectedUutIds([]);
      uutSelectionAnchorRef.current = null;
      setLastSelectionTarget("tmde");
      if (!(e.ctrlKey || e.metaKey || e.shiftKey)) setSelectedRangeIds({});
    }
    handleRowSelection(
      e,
      id,
      setSelectedTmdeIds,
      Array.from(new Set(visibleDetailTmdeRows.filter((row) => row.type === "item").map((row) => row.item.id))),
      tmdeSelectionAnchorRef,
    );
  };

  const handleDeleteSelectedUuts = () => {
    if (onDeleteUut && selectedUutIds.length > 0) {
      onDeleteUut(selectedUutIds);
    }
  };

  const handleDeleteSelectedTmdes = () => {
    if (onDeleteTmdeDefinition && selectedTmdeIds.length > 0) {
      onDeleteTmdeDefinition(selectedTmdeIds);
    }
  };

  // Range deletion takes priority over instrument deletion when one or more
  // ranges are selected with Ctrl/Cmd-click in an expanded range list.
  useEffect(() => {
    if (!keyboardShortcutsEnabled) return undefined;
    const handleKeyDown = (event) => {
      if (event.key !== "Delete" && event.key !== "Backspace") return;
      if (isEditingInstrumentText(event.target) || isEditingInstrumentText(document.activeElement)) return;
      const active = document.activeElement;
      if (
        active &&
        (active.tagName === "INPUT" ||
          active.tagName === "TEXTAREA" ||
          active.isContentEditable)
      ) {
        return;
      }
      if (
        getDeleteSelectionTarget({ lastSelectionTarget, selectedRangeIds }) ===
        "range"
      ) {
        event.preventDefault();
        event.stopImmediatePropagation();
        handleDeleteSelectedRanges();
      }
    };
    window.addEventListener("keydown", handleKeyDown, true);
    return () => window.removeEventListener("keydown", handleKeyDown, true);
  }, [
    keyboardShortcutsEnabled,
    lastSelectionTarget,
    selectedRangeIds,
    sessionData,
    onSessionSave,
  ]);

  // Switching to a different test point clears any stale panel row selection so
  // the Delete target always follows what's actually on screen.
  useEffect(() => {
    setSelectedUutIds([]);
    setSelectedTmdeIds([]);
    setSelectedRangeIds({});
    setLastSelectionTarget(null);
  }, [testPointData?.id]);

  // Delete/Backspace removes the selected panel rows (UUT/TMDE). Runs in the
  // CAPTURE phase and stops propagation when it handles the key, so it pre-empts
  // the app-level point-delete handler: once you've clicked a UUT/TMDE row,
  // Delete removes THAT, not the open measurement point. With no panel row
  // selected it does nothing and the app's point delete proceeds as before.
  useEffect(() => {
    if (!keyboardShortcutsEnabled) return undefined;
    const onKey = (e) => {
      if (e.key !== "Delete" && e.key !== "Backspace") return;
      if (isEditingInstrumentText(e.target) || isEditingInstrumentText(document.activeElement)) return;
      const tag = document.activeElement?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA") return;
      const target = getDeleteSelectionTarget({
        lastSelectionTarget,
        selectedRangeIds,
        selectedUutIds,
        selectedTmdeIds,
      });
      if (target === "range") return;
      if (target === "uut") {
        e.preventDefault();
        e.stopImmediatePropagation();
        handleDeleteSelectedUuts();
      } else if (target === "tmde") {
        e.preventDefault();
        e.stopImmediatePropagation();
        handleDeleteSelectedTmdes();
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    keyboardShortcutsEnabled,
    lastSelectionTarget,
    selectedRangeIds,
    selectedUutIds,
    selectedTmdeIds,
  ]);

  useEffect(() => {
    function handleClickOutside(event) {
      if (
        symbolMenuRef.current &&
        !symbolMenuRef.current.contains(event.target) &&
        symbolButtonRef.current &&
        !symbolButtonRef.current.contains(event.target)
      ) {
        setIsSymbolMenuOpen(false);
      }
      if (
        libraryMenuRef.current &&
        !libraryMenuRef.current.contains(event.target) &&
        libraryButtonRef.current &&
        !libraryButtonRef.current.contains(event.target)
      ) {
        setIsLibraryOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  useEffect(() => {
    if (!isSymbolMenuOpen && !isLibraryOpen) return;
    const closeEquationMenu = event => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      setIsSymbolMenuOpen(false);
      setIsLibraryOpen(false);
      (isLibraryOpen ? libraryButtonRef : symbolButtonRef).current?.focus();
    };
    document.addEventListener("keydown", closeEquationMenu);
    return () => document.removeEventListener("keydown", closeEquationMenu);
  }, [isSymbolMenuOpen, isLibraryOpen]);

  const uutToleranceData = useMemo(() => {
    const isUnassigned =
      !testPointData.associatedUutIds ||
      testPointData.associatedUutIds.length === 0;
    if (isUnassigned) return {};
    return propUutToleranceData || {};
  }, [propUutToleranceData, testPointData.associatedUutIds]);

  const associatedUutIds = testPointData.associatedUutIds || [];
  const activePointUutId =
    testPointData.activeUutId || associatedUutIds[0] || null;
  const activePointFunctionKey = measurementAreaKeyOf(testPointData);
  const isPointRelevantFunction = useCallback(
    fn => !activePointFunctionKey || fn?.key === activePointFunctionKey,
    [activePointFunctionKey],
  );
  const pointFunctionMatchesRow = useCallback(
    (functionKey = null) =>
      !functionKey ||
      !activePointFunctionKey ||
      functionKey === activePointFunctionKey,
    [activePointFunctionKey],
  );
  const isActivePointUutForFunction = useCallback(
    (uut, functionKey = null) =>
      activePointUutId !== null &&
      String(activePointUutId) === String(uut?.id) &&
      pointFunctionMatchesRow(functionKey),
    [activePointUutId, pointFunctionMatchesRow],
  );
  const detailFunctionColorByKey = useMemo(
    () =>
      new Map(
        resolveSessionMeasurementAreas(sessionData).map((fn) => [fn.key, fn.color]),
      ),
    [sessionData],
  );
  const functionBadgeStyle = useCallback(
    (functionKey) => ({
      "--instrument-function-color":
        measurementAreaAccent(detailFunctionColorByKey.get(functionKey)) || "var(--primary-color)",
    }),
    [detailFunctionColorByKey],
  );
  const getTmdeBudgetUsageCount = useCallback(
    (masterTmde) => {
      const calculatedCount = countTmdeBudgetUses(
        calcResults?.calculatedBudgetComponents || [],
        masterTmde,
      );
      const savedComponentCount = countTmdeBudgetUses(
        testPointData.components || [],
        masterTmde,
      );
      const assignedCount = (tmdeTolerancesData || [])
        .filter((instance) => tmdeInstanceMatchesMaster(instance, masterTmde))
        .reduce((count, instance) => {
          const quantity = Number(instance?.quantity);
          return count + (Number.isFinite(quantity) && quantity > 0 ? quantity : 1);
        }, 0);
      return Math.max(calculatedCount, savedComponentCount, assignedCount);
    },
    [
      calcResults?.calculatedBudgetComponents,
      testPointData.components,
      tmdeTolerancesData,
    ],
  );

  const resolveUutRange = useCallback(
    (uut, functionKey = null, rangeIndexOverride) => {
      const isActivePointUut = isActivePointUutForFunction(uut, functionKey);
      // For the active point, its own saved tolerance governs the range — the
      // UUT-keyed activeRangeIndices map is deliberately ignored so a range
      // change on one point never leaks onto sibling points sharing the UUT.
      const resolution = resolveUutRangeHelper(
        uut,
        isActivePointUut
          ? {}
          : rangeIndexOverride !== undefined
            ? { [uut.id]: rangeIndexOverride }
            : activeRangeIndices,
        isActivePointUut ? uutToleranceData : null,
        uutNominal,
        null,
      );
      return resolution;
    },
    [activeRangeIndices, isActivePointUutForFunction, uutToleranceData, uutNominal],
  );

  // --- Function subsections (detail view parity with the Session Overview) ---

  const upsertFunctionGroupDetail = (fnKey, patch) => {
    const existing = Array.isArray(sessionData.measurementAreaGroups)
      ? sessionData.measurementAreaGroups
      : [];
    const patchKind = patch.kind || null;
    let found = false;
    const next = existing.map((fg) => {
      if (
        makeFunctionKey(fg.name, fg.unit) === fnKey &&
        (!patchKind || !fg.kind || fg.kind === patchKind)
      ) {
        found = true;
        return { ...fg, ...patch };
      }
      return fg;
    });
    if (!found) next.push(patch);
    return next;
  };

  const handleFunctionColorChange = (fn, color) => {
    if (onSessionSave) onSessionSave(setMeasurementAreaColor(latestSessionDataRef.current, fn, color));
  };

  const handleFunctionRename = (fn, rawName) => {
    const name = String(rawName || "").trim();
    if (onSessionSave && name && name !== fn.name)
      onSessionSave(renameMeasurementArea(sessionData, fn, name));
  };

  const handleAddFunction = ({ name, unit }) => {
    if (!onSessionSave) return;
    const clean = String(name || "").trim();
    if (!clean) return;
    const kind = null;
    const key = makeFunctionKey(clean, unit);
    const existing = Array.isArray(sessionData.measurementAreaGroups)
      ? sessionData.measurementAreaGroups
      : [];
    if (
      existing.some(
        (fg) =>
          makeFunctionKey(fg.name, fg.unit) === key &&
          (!kind || !fg.kind || fg.kind === kind),
      )
    ) {
      return;
    }
    onSessionSave({
      ...sessionData,
      measurementAreaGroups: [
        ...existing,
        { name: clean, unit: String(unit || "").trim(), color: newMeasurementAreaColor(sessionData), ...(kind ? { kind } : {}) },
      ],
    });
  };

  const handleAddInstrumentToFunction = (kind, fn) => {
    if (!onSessionSave) return;
    const item = {
      id: uuidv4(), name: "", description: "", measurementAreaNames: [fn.name],
      ...(kind === "tmde" ? { quantity: 1, assetId: "", isInstrumentBased: false } : {}),
      instrument: { id: uuidv4(), scope: "session", manufacturer: "", model: "", description: "",
        functions: [{ name: "", unit: "", ranges: [{ id: uuidv4(), min: "", max: "", unit: "", resolution: "", tolerances: {} }] }] },
    };
    const key = kind === "uut" ? "uuts" : "tmdes";
    rememberBlankInstrument(key, item);
    onSessionSave({ ...sessionData, [key]: [...(sessionData[key] || []), item] });
  };

  const handleDeleteFunction = (fn) => {
    if (!onSessionSave) return;
    const dependencies = getMeasurementAreaDependencies(sessionData, fn);
    confirmViaNotification(setNotification, {
      title: `Delete ${fn.name || "Function"}`,
      message: getMeasurementAreaDeletionConfirmationMessage(dependencies, fn),
      confirmText: "Delete",
      onConfirm: () => onSessionSave(deleteMeasurementArea(sessionData, fn)),
    });
  };

  const renderFunctionColorSwatch = (fn) => {
    const color =
      typeof fn.color === "string" && fn.color.startsWith("#") ? fn.color : "#888888";
    const dotStyle = {
      display: "inline-block",
      width: "12px",
      height: "12px",
      borderRadius: "3px",
      marginRight: "8px",
      verticalAlign: "middle",
      backgroundColor: measurementAreaAccent(fn.color) || "#888888",
    };
    if (!onSessionSave) return <span style={dotStyle} />;
    return (
      <label
        title="Change measurement area color"
        onClick={(e) => e.stopPropagation()}
        style={{
          ...dotStyle,
          position: "relative",
          cursor: "pointer",
          border: "1px solid rgba(127,127,127,0.5)",
          overflow: "hidden",
          pointerEvents: "auto",
        }}
      >
        <input
          type="color"
          value={color}
          aria-label={`Color for ${fn.name} measurement area`}
          onInput={(e) => handleFunctionColorChange(fn, e.target.value)}
          onChange={(e) => handleFunctionColorChange(fn, e.target.value)}
          style={{
            position: "absolute",
            top: 0,
            left: 0,
            width: "100%",
            height: "100%",
            opacity: 0,
            cursor: "pointer",
            padding: 0,
            border: "none",
          }}
        />
      </label>
    );
  };

  const renderFunctionNameEditor = (fn) => {
    if (!onSessionSave) return <span style={{ color: measurementAreaAccent(fn.color) }}>{fn.name}</span>;
    return (
      <span
        className="inline-area-header-input function-header-name"
        contentEditable
        suppressContentEditableWarning
        tabIndex={0}
        onMouseDown={(e) => e.stopPropagation()}
        onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            e.currentTarget.blur();
          }
          if (e.key === "Escape") {
            e.currentTarget.textContent = fn.name;
            e.currentTarget.blur();
          }
        }}
        onBlur={(e) => handleFunctionRename(fn, e.currentTarget.textContent)}
        title="Edit measurement area name"
        aria-label="Measurement area subsection name"
        role="textbox"
        style={{ color: measurementAreaAccent(fn.color) }}
      >
        {fn.name}
      </span>
    );
  };

  const renderFunctionUnitChip = (fn) => {
    const unitLabels = getUniqueUnitDisplayLabels(fn.activeUnits || []);
    return unitLabels.length > 0 ? (
      <span className="function-header-unit-chip">
        {unitLabels.join(", ")}
      </span>
    ) : null;
  };

  const renderFunctionAddButton = (kind, fn) =>
    onSessionSave ? (
      <button
        type="button"
        className="btn-add-item btn-add-column function-header-action-btn"
        data-tour={`${kind}-add-instrument`}
        title={`Add ${kind === "uut" ? "UUT" : "TMDE"} to this measurement area`}
        aria-label={`Add ${kind === "uut" ? "UUT" : "TMDE"} to this measurement area`}
        onClick={(e) => {
          e.stopPropagation();
          handleAddInstrumentToFunction(kind, fn);
        }}
      >
        <FontAwesomeIcon icon={faPlus} />
        <FontAwesomeIcon icon={faTools} />
      </button>
    ) : null;

  const renderInstrumentDeleteButton = (kind, item, measurementArea) => {
    if (!onSessionSave) return null;
    const label = "Delete Instrument";
    return (
      <InstrumentDeleteAction instrumentId={item.id} measurementArea={measurementArea}>
        <SymbolButton
          type="button"
          className="range-header-action-btn range-header-action-btn--delete instrument-row-delete"
          title={label}
          aria-label={label}
          onClick={(event) => {
            event.stopPropagation();
            if (kind === "uut") onDeleteUut?.([item.id]);
            else onDeleteTmdeDefinition?.([item.id]);
          }}
         />
      </InstrumentDeleteAction>
    );
  };

  const renderSpecificationsButton = (kind, item) => <InstrumentSpecificationsButton
    name={formatInstrumentIdentity(item, "Untitled instrument")}
    expanded={specificationsExpanded(kind, item)}
    onClick={event => {
      event.stopPropagation(); document.activeElement?.blur?.();
      const key = itemStateKey(kind, item.id);
      setExpandedSpecifications(current => {
        const next = new Set(current);
        if (next.has(key)) next.delete(key); else next.add(key);
        return next;
      });
    }} />;

  const renderSimplifiedInstrument = (kind, item, rowKey, functionKey) => {
    const selected = (kind === "uut" ? selectedUutIds : selectedTmdeIds).includes(item.id);
    const activeUut = kind === "uut" && isActivePointUutForFunction(item, null);
    const usageCount = kind === "tmde" ? getTmdeBudgetUsageCount(item) : 0;
    const columns = kind === "uut" ? uutTableColumns : tmdeTableColumns;
    return <React.Fragment key={rowKey}>
      {renderInstrumentDeleteButton(kind, item, functionKey)}
      <tr className={`instrument-function-row instrument-simplified-row${selected ? " instrument-selected" : ""}${activeUut ? " active-point-uut-row" : ""}`}
        data-instrument-id={item.id} data-measurement-area={functionKey}
        data-selection-key={itemStateKey(kind, item.id)}
        style={functionBadgeStyle(functionKey)}
        onClick={event => (kind === "uut" ? handleUutClick : handleTmdeClick)(event, item.id)}
        onContextMenu={event => openInstrumentRowMenu(event, kind, item)}
        draggable={false} onDragStart={handleDetailInstrumentDragStart(kind, item, functionKey)} onDragEnd={handleDetailInstrumentDragEnd}
        onDragOverCapture={event => { event.preventDefault(); event.dataTransfer.dropEffect = event.dataTransfer.types?.includes(BUDGET_COMPONENT_MIME) ? "copy" : "move"; }}
        onDropCapture={event => { const area = resolveSessionMeasurementAreas(latestSessionDataRef.current).find(area => area.key === functionKey); if (area) handleDetailInstrumentDropOnFunction(kind, area, item.id)(event); }}
        onPointerDownCapture={event => { if (event.button === 0) instrumentDragSelectionRef.current = selectedInstrumentEntries(latestSessionDataRef.current, selectedUutIds, selectedTmdeIds, kind, item, functionKey, selectedInstrumentAreasRef.current); }}>
        <td className="cell-description has-order-controls" colSpan={columns.keys.length - 1}>
          <InstrumentOrderControls instruments={sessionData[kind === "uut" ? "uuts" : "tmdes"] || []} functionKey={functionKey} onMoveUp={() => moveInstrument(kind, item.id, functionKey, -1)} onMoveDown={() => moveInstrument(kind, item.id, functionKey, 1)} />
          <div className="instrument-simplified-description">
            <div className="uut-description-content instrument-simplified-name">
              <span>{formatInstrumentIdentity(item, "Untitled instrument")}</span>
              <InstrumentRangeMenu item={item} functionKey={functionKey} contextKey={testPointData.id} referencePoint={uutNominal}
                savedTolerance={activeUut ? testPointData.uutTolerance : kind === "tmde" ? tmdeTolerancesData.find(instance => tmdeInstanceMatchesMaster(instance, item)) : null}
                qualifierNames={sessionData.qualifierColumnNames?.[kind]} />
              {activeUut && <span className="active-uut-badge instrument-usage-badge" style={functionBadgeStyle(functionKey)}>Active UUT</span>}
              {usageCount > 0 && <span className="instrument-usage-badge" style={functionBadgeStyle(functionKey)}>In Budget{usageCount > 1 ? ` ×${usageCount}` : ""}</span>}
            </div>
            {renderSpecificationsButton(kind, item)}
          </div>
        </td>
        <td className="cell-sync"><SyncBadge canDemoteSharedInstruments={canDemoteSharedInstruments} item={item} onSync={() => handleSyncItem(kind, item)} onDemote={() => handleDemoteItem(kind, item)} /></td>
      </tr>
    </React.Fragment>;
  };

  const renderFunctionDeleteButton = (fn) =>
    onSessionSave ? (
      <SymbolButton
        type="button"
        className="range-header-action-btn range-header-action-btn--delete function-header-action-btn"
        title="Delete Measurement Area"
        aria-label="Delete Measurement Area"
        onClick={(e) => {
          e.stopPropagation();
          handleDeleteFunction(fn);
        }}
       />
    ) : null;

  const toggleFunctionCollapseDetail = (kind, fn) => {
    setCollapsedFunctionKeys((prev) => {
      const next = new Set(prev);
      const key = functionCollapseStateKey(kind, fn);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const renderFunctionCollapseButton = (kind, fn) => {
    if (!fn.instrumentCount) return null;
    const collapsed = isFunctionGroupCollapsed(
      collapsedFunctionKeys,
      kind,
      fn,
    );
    return (
      <button
        type="button"
        className="function-header-collapse-btn"
        title={collapsed ? "Expand measurement area instruments" : "Collapse measurement area instruments"}
        aria-label={collapsed ? "Expand measurement area instruments" : "Collapse measurement area instruments"}
        aria-expanded={!collapsed}
        onClick={(e) => {
          e.stopPropagation();
          toggleFunctionCollapseDetail(kind, fn);
        }}
      >
        <FontAwesomeIcon icon={collapsed ? faChevronRight : faChevronDown} size="xs" />
      </button>
    );
  };

  const renderFunctionHeaderRow = (kind, fn, colSpan) => (
    <tr
      key={`${kind}-fn-${fn.key}`}
      className={`instrument-area-section-row${
        detailDragOverFunctionTarget === `${kind}:${fn.key}`
          ? " is-function-drop-target"
          : ""
      }`}
      data-measurement-area={fn.key}
      tabIndex={0}
      data-area-selected={selectedInstrumentArea === `${kind}:${fn.key}`}
      onClick={event => {
        if (event.target.closest('button, input, [contenteditable="true"]')) return;
        selectInstrumentArea(event, kind, fn);
      }}
      onContextMenuCapture={(e) => openAreaRowMenu(e, kind, fn)}
      style={functionBadgeStyle(fn.key)}
      onDragOver={(event) => {
        event.preventDefault();
        event.dataTransfer.dropEffect = event.dataTransfer.types?.includes(BUDGET_COMPONENT_MIME) ? "copy" : "move";
        setDetailDragOverFunctionTarget(`${kind}:${fn.key}`);
      }}
      onDragLeave={() => setDetailDragOverFunctionTarget(null)}
      onDrop={handleDetailInstrumentDropOnFunction(kind, fn)}
    >
      <td colSpan={colSpan}>
        <div className="function-header-row">
          <div className="function-header-leading">
            {renderFunctionCollapseButton(kind, fn)}
          </div>
          <div className="function-header-identity">
            {renderFunctionColorSwatch(fn)}
            {renderFunctionNameEditor(fn)}
            {renderFunctionUnitChip(fn)}
          </div>
          <div className="function-header-actions">
            {renderFunctionDeleteButton(fn)}
            {renderFunctionAddButton(kind, fn)}
          </div>
        </div>
        {showFirstInstrumentHint(sessionData, kind, fn.key, (kind === "uut" ? visibleDetailUutRows : visibleDetailTmdeRows).filter(row => row.type === "function").map(row => row.fn.key)) && (
          <div className="instrument-first-hint">Click <FontAwesomeIcon icon={faPlus} /> <FontAwesomeIcon icon={faTools} /> to add an instrument <span aria-hidden="true">↑</span></div>
        )}
      </td>
    </tr>
  );



  const groupedUnitOptions = useMemo(() => {
    const allSupportedUnits = getUniqueUnits(Object.keys(unitSystem.units));
    const options = [];
    const usedUnits = new Set();

    Object.entries(unitCategories).forEach(([category, units]) => {
      const validUnits = getUniqueUnits(units).filter((u) =>
        allSupportedUnits.includes(u),
      );
      if (validUnits.length > 0) {
        options.push({
          label: category,
          options: validUnits.map((u) => {
            usedUnits.add(u);
            return { value: u, label: getUnitDisplayLabel(u) };
          }),
        });
      }
    });

    const leftovers = allSupportedUnits
      .filter((u) => !usedUnits.has(u))
      .sort()
      .map((u) => ({ value: u, label: getUnitDisplayLabel(u) }));

    if (leftovers.length > 0) {
      options.push({ label: "Other", options: leftovers });
    }

    return options;
  }, []);

  const activeMeasurementAreaId = resolvePointAreaId(
    testPointData,
    sessionData.uuts,
    sessionData.measurementAreas,
    activePointUutId,
  );
  const activeMeasurementArea = sessionData.measurementAreas?.find(
    (area) => area.id === activeMeasurementAreaId,
  );
  const isDerived = testPointData.measurementType === "derived";

  useEffect(() => {
    setIsEquationEditorOpen(false);
  }, [isDerived, testPointData?.id]);

  // Budget rows can come from either instrument table; labels read both.
  const budgetInstruments = useMemo(
    () => [...(sessionData.tmdes || []), ...(sessionData.uuts || [])],
    [sessionData.tmdes, sessionData.uuts],
  );
  const relevantTmdes = useMemo(() => {
    // Detail view exposes the same TMDE inventory as Session Overview.
    return sessionData.tmdes || [];
  }, [sessionData.tmdes]);

  const budgetRangeWarningsByGroup = useMemo(
    () =>
      getBudgetRangeWarnings({
        components: testPointData.components || [],
        measurementType: testPointData.measurementType,
        directNominal: uutNominal,
        groups: calcResults?.calculatedBudgetGroups || [],
        tmdes: [...relevantTmdes, ...(tmdeTolerancesData || [])],
      }),
    [
      calcResults?.calculatedBudgetGroups,
      relevantTmdes,
      testPointData.components,
      testPointData.measurementType,
      tmdeTolerancesData,
      uutNominal,
    ],
  );

  // The Detailed View lists the SAME instruments as the Session Overview —
  // the full session inventory grouped by function — and simply flags the
  // point's active UUT. It is deliberately NOT scoped to the point's
  // function/area: that scoping was the source of the two views disagreeing
  // (e.g. a point hiding a UUT that a stale association had stranded in another
  // area). Empty user-added function groups are included so a function added
  // from this view is immediately visible with its add-instrument row.
  const buildFullDetailRows = useCallback(
    (items, kind) => {
      const mapped = (items || []).map((item, index) => ({
        type: "item",
        item,
        index,
      }));
      return buildFunctionGroupedRows(mapped, sessionData, kind, {
        includeEmptyGroups: true,
      });
    },
    [sessionData],
  );

  const detailUutRows = useMemo(
    () => buildFullDetailRows(sessionData.uuts || [], "uut"),
    [buildFullDetailRows, sessionData.uuts],
  );

  const detailTmdeRows = useMemo(
    () => buildFullDetailRows(relevantTmdes, "tmde"),
    [buildFullDetailRows, relevantTmdes],
  );

  useEffect(() => {
    setExpandedSpecifications(current => current.size ? new Set() : current);
  }, [sessionData.id, testPointData?.id]);

  const visibleDetailUutRows = useMemo(
    () =>
      filterCollapsedFunctionRows(
        showIrrelevantUutFunctions
          ? detailUutRows
          : filterFunctionRows(detailUutRows, isPointRelevantFunction),
        collapsedFunctionKeys,
        "uut",
      ),
    [
      collapsedFunctionKeys,
      detailUutRows,
      isPointRelevantFunction,
      showIrrelevantUutFunctions,
    ],
  );

  const visibleDetailTmdeRows = useMemo(
    () =>
      filterCollapsedFunctionRows(
        showIrrelevantTmdeFunctions
          ? detailTmdeRows
          : filterFunctionRows(detailTmdeRows, isPointRelevantFunction),
        collapsedFunctionKeys,
        "tmde",
      ),
    [
      collapsedFunctionKeys,
      detailTmdeRows,
      isPointRelevantFunction,
      showIrrelevantTmdeFunctions,
    ],
  );

  // --- HANDLERS ---
  const handleUutCheckboxChange = (uutId) => {
    onToggleUut(uutId);
  };

  const handleRangeChange = (
    uutId,
    newIndex,
    ranges,
    isActivePointUut = false,
  ) => {
    const selectedRange = ranges[newIndex];
    if (isActivePointUut && selectedRange) {
      // Persist the chosen range on THIS point only. Writing the tolerance
      // directly (rather than the UUT-keyed activeRangeIndices map) keeps the
      // selection point-specific — sibling points sharing the UUT are untouched.
      if (onUpdateTestPoint) {
        onUpdateTestPoint({ uutTolerance: choosePointRange(selectedRange, uutToleranceData) });
      }
    } else if (onRangeSelectionChange) {
      // Non-active UUTs only set the shared default used when defining new points.
      onRangeSelectionChange((prev) => ({ ...prev, [uutId]: newIndex }));
    }
  };

  const handleEquationChange = (newEquationString) => {
    let expressionToParse = (newEquationString || "").trim();
    const equalsIndex = expressionToParse.indexOf("=");
    if (equalsIndex !== -1) {
      expressionToParse = expressionToParse.substring(equalsIndex + 1).trim();
    }

    // null = the expression doesn't parse (yet). Mid-edit states like "w*l+"
    // land here; keep the existing mappings instead of wiping them so the
    // user's variable names and TMDE assignments survive the edit.
    let variables = null;
    if (!expressionToParse) {
      variables = [];
    } else {
      try {
        variables = extractEquationVariables(expressionToParse);
      } catch {
        variables = null;
      }
    }

    const patch = { equationString: newEquationString };
    if (variables !== null) {
      const currentMappings = testPointData.variableMappings || {};
      const currentNominals = testPointData.variableNominals || {};
      const reconciled = reconcileEquationVariableState({
        variables,
        currentMappings,
        currentNominals,
        rememberedMappings: rememberedVariableNamesRef.current,
      });
      patch.variableMappings = reconciled.mappings;
      patch.variableNominals = reconciled.nominals;
      // A committed deletion ends that variable's lifetime. Invalid partial
      // expressions retain mappings above; re-added variables start unnamed.
      rememberedVariableNamesRef.current = { ...reconciled.mappings };
      if (reconciled.simpleRename && reconciled.mappings[reconciled.simpleRename.to]) {
        rememberedVariableNamesRef.current[reconciled.simpleRename.to] =
          reconciled.mappings[reconciled.simpleRename.to];
      }
    }

    if (onUpdateTestPoint) {
      onUpdateTestPoint(patch);
    }
  };

  equationCommitRef.current = value => {
    if (value !== (testPointData.equationString || "")) handleEquationChange(value);
  };

  const handleSymbolMenuToggle = () => {
    setIsEquationEditorOpen(true);
    setIsLibraryOpen(false);
    positionEquationMenu(symbolButtonRef, setSymbolMenuPosition);
    setIsSymbolMenuOpen((open) => !open);
  };

  const handleLibraryMenuToggle = () => {
    setIsEquationEditorOpen(true);
    setIsSymbolMenuOpen(false);
    positionEquationMenu(libraryButtonRef, setLibraryMenuPosition);
    setIsLibraryOpen((open) => !open);
  };

  const positionEquationMenu = useCallback((buttonRef, setPosition) => {
    const rect = buttonRef.current?.getBoundingClientRect();
    if (!rect) return;
    setPosition(getAnchoredMenuPlacement({
      anchorRect: rect,
      viewportWidth: window.innerWidth,
      viewportHeight: window.innerHeight,
      preferredWidth: 360,
      preferredMaxHeight: window.innerHeight * 0.6,
    }));
  }, []);

  useEffect(() => {
    if (!isSymbolMenuOpen && !isLibraryOpen) return undefined;

    const updateOpenMenuPosition = () => {
      if (isSymbolMenuOpen) {
        positionEquationMenu(symbolButtonRef, setSymbolMenuPosition);
      }
      if (isLibraryOpen) {
        positionEquationMenu(libraryButtonRef, setLibraryMenuPosition);
      }
    };

    updateOpenMenuPosition();
    window.addEventListener("scroll", updateOpenMenuPosition, true);
    window.addEventListener("resize", updateOpenMenuPosition);
    return () => {
      window.removeEventListener("scroll", updateOpenMenuPosition, true);
      window.removeEventListener("resize", updateOpenMenuPosition);
    };
  }, [isSymbolMenuOpen, isLibraryOpen, positionEquationMenu]);

  // Apply a library equation while preserving existing/remembered variable
  // names so TMDE assignments survive swapping equations.
  const applyLibraryEquation = (equation) => {
    const currentMappings = testPointData.variableMappings || {};
    const newMappings = {};
    Object.entries(equation.variables).forEach(([symbol, suggestedName]) => {
      newMappings[symbol] =
        currentMappings[symbol] ??
        rememberedVariableNamesRef.current[symbol] ??
        suggestedName;
    });
    rememberedVariableNamesRef.current = {
      ...rememberedVariableNamesRef.current,
      ...newMappings,
    };
    onUpdateTestPoint?.({
      equationString: equation.expression,
      variableMappings: newMappings,
    });
  };

  const handleLibrarySelect = (equation) => {
    setIsLibraryOpen(false);
    const current = (testPointData.equationString || "").trim();
    if (current && current !== equation.expression) {
      setNotification({
        title: "Replace Equation",
        message: `Replace the current equation with "${equation.name}" (${equation.expression})?`,
        confirmText: "Replace",
        secondaryText: "Cancel",
        onConfirm: () => {
          applyLibraryEquation(equation);
          setNotification(null);
        },
        onSecondary: () => setNotification(null),
      });
      return;
    }
    applyLibraryEquation(equation);
  };

  const handleSymbolClick = (symbol) => {
    const input = equationInputRef.current;
    if (!input) return;

    input.focus();
    const start = input.selectionStart;
    const end = input.selectionEnd;
    const currentValue = input.value;
    const selectedText = currentValue.substring(start, end);

    let newValue;
    let newCursorPos;

    const isFunction = symbol.endsWith("()");

    if (isFunction) {
      const funcName = symbol.slice(0, -2);
      const textToInsert = `${funcName}(${selectedText})`;
      newValue =
        currentValue.substring(0, start) +
        textToInsert +
        currentValue.substring(end);
      newCursorPos = selectedText
        ? start + textToInsert.length
        : start + funcName.length + 1;
    } else {
      newValue =
        currentValue.substring(0, start) + symbol + currentValue.substring(end);
      newCursorPos = start + symbol.length;
    }

    changeEquationDraft(newValue);

    setTimeout(() => {
      if (input) {
        input.focus();
        input.setSelectionRange(newCursorPos, newCursorPos);
      }
    }, 0);
  };

  const symbolMenu = isSymbolMenuOpen
    ? ReactDOM.createPortal(
        <div
          className="add-point-symbol-popover"
          ref={symbolMenuRef}
          style={symbolMenuPosition}
        >
          {Object.entries(symbolCategories).map(([category, symbols]) => (
            <div key={category} className="add-point-symbol-category">
              <h5>{category}</h5>
              <div className="add-point-symbol-grid">
                {symbols.map((item) => (
                  <EquationSymbolButton
                    key={item.symbol}
                    symbol={item.symbol}
                    title={item.title}
                    onSymbolClick={handleSymbolClick}
                  />
                ))}
              </div>
            </div>
          ))}
        </div>,
        document.body,
      )
    : null;

  const handleVariableMappingChange = (symbol, newName) => {
    const currentMappings = testPointData.variableMappings || {};
    // Fall back to the remembered name so clearing the field and retyping
    // still counts as a rename of the same variable.
    const oldName =
      String(currentMappings[symbol] || "").trim() ||
      String(rememberedVariableNamesRef.current[symbol] || "").trim();
    const trimmedNewName = String(newName || "").trim();

    // Store the raw text so multi-word names ("Applied Weight") can be typed;
    // comparisons elsewhere always trim.
    const newMappings = { ...currentMappings, [symbol]: newName };
    // Explicit clears remain authoritative after removing/readding the symbol.
    rememberedVariableNamesRef.current[symbol] = trimmedNewName;

    const patch = { variableMappings: newMappings,
      components: (testPointData.components || []).map(component => inputSymbol(component, currentMappings) === symbol
        ? { ...component, variableSymbol: symbol, variableType: newName } : component),
    };
    // Renaming a variable should carry its TMDE assignments along. Only do so
    // when this symbol exclusively owns the old name (another symbol mapped to
    // the same name keeps its assignments).
    const oldNameStillUsed = Object.entries(currentMappings).some(
      ([otherSymbol, name]) =>
        otherSymbol !== symbol && String(name || "").trim() === oldName,
    );
    if (oldName && trimmedNewName && oldName !== trimmedNewName && !oldNameStillUsed) {
      const retargeted = tmdeTolerancesData.map((tmde) =>
        String(tmde.variableType || "").trim() === oldName
          ? { ...tmde, variableType: trimmedNewName }
          : tmde,
      );
      if (retargeted.some((tmde, i) => tmde !== tmdeTolerancesData[i])) {
        patch.tmdeTolerances = retargeted;
      }
    }

    if (onUpdateTestPoint) {
      onUpdateTestPoint(patch);
    }
  };

  const handleVariableSymbolChange = (oldSymbol, rawNewSymbol) => {
    const newSymbol = String(rawNewSymbol || "").trim();
    if (newSymbol === oldSymbol) return;
    const activeSymbols = equationDisplayData?.variables.map((item) => item.symbol) || [];
    if (
      !isValidEquationVariableSymbol(newSymbol) ||
      activeSymbols.some((symbol) => symbol !== oldSymbol && symbol === newSymbol)
    ) {
      setNotification?.({
        title: "Variable name not available",
        message:
          "Use a unique variable beginning with a letter or underscore and containing only letters, numbers, or underscores.",
      });
      return;
    }

    const nextEquation = renameEquationVariable(
      testPointData.equationString || "",
      oldSymbol,
      newSymbol,
    );
    if (nextEquation === testPointData.equationString) return;

    const currentMappings = testPointData.variableMappings || {};
    const currentNominals = testPointData.variableNominals || {};
    const nextMappings = { ...currentMappings };
    const nextNominals = { ...currentNominals };
    nextMappings[newSymbol] = currentMappings[oldSymbol] || "";
    delete nextMappings[oldSymbol];
    if (currentNominals[oldSymbol] !== undefined) {
      nextNominals[newSymbol] = currentNominals[oldSymbol];
      delete nextNominals[oldSymbol];
    }
    if (rememberedVariableNamesRef.current[oldSymbol]) {
      rememberedVariableNamesRef.current[newSymbol] =
        rememberedVariableNamesRef.current[oldSymbol];
      delete rememberedVariableNamesRef.current[oldSymbol];
    }

    onUpdateTestPoint?.({
      equationString: nextEquation,
      variableMappings: nextMappings,
      variableNominals: nextNominals,
      components: (testPointData.components || []).map(component => inputSymbol(component, currentMappings) === oldSymbol
        ? { ...component, variableSymbol: newSymbol } : component),
      tmdeTolerances: tmdeTolerancesData.map(component => inputSymbol(component, currentMappings) === oldSymbol
        ? { ...component, variableSymbol: newSymbol } : component),
    });
  };

  // Write a distribution divisor (e.g. "1.960") onto every tolerance
  // sub-component of a TMDE instance. getBudgetComponentsFromTolerance reads
  // `.distribution` off these sub-components, so this re-derives the budget and
  // (via the tmdeTolerances dependency) the risk metrics.
  const applyDistributionToTmde = (
    tmdeInstance,
    divisor,
    compKeys = ["reading", "readings_iv", "range", "floor"],
  ) => {
    // Preserve the instrument's originally-specced distribution the first time
    // it is overridden, so the override warning can always reference the true
    // spec value (and reverting to it is recognised as "back to spec").
    const writeComp = (comp) => ({
      ...comp,
      specDistribution: comp.specDistribution ?? comp.distribution,
      distribution: divisor,
    });
    const writeOn = (obj) => {
      const next = { ...obj };
      compKeys.forEach((k) => {
        if (next[k] && typeof next[k] === "object") {
          next[k] = writeComp(next[k]);
        }
      });
      return next;
    };

    const next = { ...tmdeInstance };
    if (next.tolerance && typeof next.tolerance === "object") {
      next.tolerance = writeOn(next.tolerance);
    } else if (
      next.tolerances &&
      typeof next.tolerances === "object" &&
      !Array.isArray(next.tolerances)
    ) {
      next.tolerances = writeOn(next.tolerances);
    } else {
      // Flattened instance: sub-components live directly on the instance.
      compKeys.forEach((k) => {
        if (next[k] && typeof next[k] === "object") {
          next[k] = writeComp(next[k]);
        }
      });
    }
    return next;
  };

  // Budget rows normally point at the per-point instance id, but legacy
  // derived snapshots can expose only the linked master/source instrument id.
  // Keep this scalar matcher in one place so a budget edit always reaches the
  // instance that produced the row, regardless of which identity form the
  // imported session used.
  const tmdeInstanceMatchesTarget = (instance, targetId) =>
    [
      instance?.id,
      instance?.sourceId,
      instance?.definitionId,
      instance?.sourceInstrumentId,
      instance?.instrumentId,
      instance?.sourceInstrument?.id,
      instance?.instrument?.id,
    ].some(
      (candidate) =>
        candidate !== undefined &&
        candidate !== null &&
        String(candidate) === String(targetId),
    );

  // Apply a transform to one TMDE instance, scoped either to the active point
  // or to every session point that carries that TMDE. "session" leaves the
  // saved instrument/library spec untouched — it only patches existing points.
  const applyTmdeInstanceChange = (targetId, transformInstance, scope) => {
    const matches = (t) => tmdeInstanceMatchesTarget(t, targetId);
    if (scope === "session" && onApplyToSessionPoints) {
      onApplyToSessionPoints((tp) => {
        const tols = tp.tmdeTolerances || [];
        if (!tols.some(matches)) return tp;
        return {
          ...tp,
          tmdeTolerances: tols.map((t) => (matches(t) ? transformInstance(t) : t)),
        };
      });
      return;
    }
    onUpdateTestPoint({
      tmdeTolerances: tmdeTolerancesData.map((t) =>
        matches(t) ? transformInstance(t) : t,
      ),
    });
  };

  // Two-choice override prompt: keep the change for this point or push it to the
  // whole session. Both leave the instrument's found spec on file (the row's
  // deviation flag is what surfaces the difference).
  const promptSpecOverride = ({ title, message, targetId, transformInstance }) => {
    setNotification({
      title,
      message,
      confirmText: "This Point",
      secondaryText: "Whole Session",
      onConfirm: () => {
        applyTmdeInstanceChange(targetId, transformInstance, "point");
        setNotification(null);
      },
      onSecondary: () => {
        applyTmdeInstanceChange(targetId, transformInstance, "session");
        setNotification(null);
      },
    });
  };

  // Patch the manual Type-B entry inside a TMDE instance, mirroring the
  // normalization getBudgetComponentsFromTolerance uses to locate
  // manualComponents (top-level, `.tolerance`, or `.tolerances`).
  const patchInstanceManualComponent = (instance, manualId, patchMc) => {
    const patchList = (obj) => {
      if (!obj || !Array.isArray(obj.manualComponents)) return obj;
      return {
        ...obj,
        manualComponents: obj.manualComponents.map((mc, i) =>
          String(mc.id ?? i) === String(manualId) ? patchMc(mc) : mc,
        ),
      };
    };
    const next = { ...instance };
    if (next.tolerance && Array.isArray(next.tolerance.manualComponents)) {
      next.tolerance = patchList(next.tolerance);
    } else if (
      next.tolerances &&
      typeof next.tolerances === "object" &&
      !Array.isArray(next.tolerances) &&
      Array.isArray(next.tolerances.manualComponents)
    ) {
      next.tolerances = patchList(next.tolerances);
    } else {
      return patchList(next);
    }
    return next;
  };

  const handleComponentUpdate = (id, updates, component) => {
    if (updates.uncertaintyKind) {
      const saved = (testPointData.components || []).find(row => row.id === id);
      if (!saved) return;
      const next = switchBudgetUncertaintyKind({ ...saved, dynamicDefinition: component.dynamicDefinition || saved.dynamicDefinition },
        updates.uncertaintyKind, updates.referencePoint || uutNominal, updates.typeDraft);
      onUpdateTestPoint({ components: (testPointData.components || []).map(row => row.id === id ? next : row) });
      return;
    }
    if (updates.selectedBudgetRange) {
      const range = updates.selectedBudgetRange;
      const rangeId = range.rangeId ?? range.id ?? "";
      if (component.tmdeBudgetSourceId) {
        onUpdateTestPoint({ components: (testPointData.components || []).map(row => String(row.id) === String(id) ? {
          ...row, tmdeBudgetRangeId: rangeId, tmdeBudgetRange: budgetRangeSnapshot(range),
          tmdeBudgetFunctionId: range.functionId || "", tmdeBudgetFunctionName: range.functionName || "",
        } : row) });
      } else if (component.sourceTmdeId) {
        onUpdateTestPoint({ tmdeTolerances: tmdeTolerancesData.map(row => String(row.id) === String(component.sourceTmdeId) ? {
          ...row, tolerance: range, rangeId, functionId: range.functionId || "", functionName: range.functionName || "",
        } : row) });
      }
      return;
    }
    if (component?.tmdeUncertaintySourceId && (updates.dynamicDefinition || updates.distribution !== undefined)) {
      const override = { ...(component.tmdeUncertaintyOverride || {}), ...updates, componentKind: component.tmdeUncertaintyComponentKind };
      if (component.tmdeBudgetSourceId) {
        onUpdateTestPoint({ components: (testPointData.components || []).map(row => row.id === id
          ? { ...row, tmdeUncertaintySourceId: component.tmdeUncertaintySourceId, tmdeUncertaintyComponentKind: component.tmdeUncertaintyComponentKind, tmdeUncertaintyOverride: override } : row) });
      } else {
        applyTmdeInstanceChange(component.sourceTmdeId, instance => ({ ...instance,
          tmdeUncertaintyOverrides: { ...(instance.tmdeUncertaintyOverrides || {}), [component.tmdeUncertaintySourceId]: override },
        }), "point");
      }
      return;
    }
    if (component?.dynamicDefinitionId && updates.dynamicDefinition) {
      onSessionSave?.(updateSharedDynamicDefinition(latestSessionDataRef.current, updates.dynamicDefinition));
      return;
    }
    // Manual Type-B value edit from the budget table. The entered magnitude
    // (toleranceLimit / standardUncertainty) deviates from the instrument's
    // found spec, so warn and let the user keep it on this point or the whole
    // session. The original spec figure is snapshotted the first time so the
    // deviation flag and tooltip can always reference it.
    if (
      updates.manualValue !== undefined &&
      component?.isManual &&
      component?.sourceTmdeId
    ) {
      const targetId = component.sourceTmdeId;
      const manualId = component.manualSourceId;
      const isStandard = component.manualInputMode === "standard";
      const valueKey = isStandard ? "standardUncertainty" : "toleranceLimit";
      const specKey = isStandard
        ? "specStandardUncertainty"
        : "specToleranceLimit";
      const newValue = updates.manualValue;
      const transformInstance = (t) =>
        patchInstanceManualComponent(t, manualId, (mc) => ({
          ...mc,
          [specKey]: mc[specKey] ?? mc[valueKey],
          [valueKey]: newValue,
        }));
      const specRef =
        component.specBaseline?.value ?? component.manualRawValue;
      promptSpecOverride({
        title: "Override Component Value — Warning",
        message: `This component is specced at ${specRef}${
          component.manualUnit ? ` ${component.manualUnit}` : ""
        } from the instrument's found spec. Changing it to ${newValue}${
          component.manualUnit ? ` ${component.manualUnit}` : ""
        } overrides that value (the instrument spec itself is unchanged). Apply this override to just this point, or to every point in the session that uses this device?`,
        targetId,
        transformInstance,
      });
      return;
    }

    // Distribution change on an instrument-attached manual Type-B component.
    // Route it to that component (NOT the accuracy band, which the generic
    // sourceTmdeId branch below would otherwise corrupt) and prompt the same
    // point/session override choice as the value edit.
    if (
      updates.distribution !== undefined &&
      component?.isManual &&
      component?.sourceTmdeId
    ) {
      const targetId = component.sourceTmdeId;
      const manualId = component.manualSourceId;
      const newDist = String(updates.distribution);
      const distLabel = (d) =>
        errorDistributions.find((e) => e.value === String(d))?.label ||
        `k=${d}`;
      const transformInstance = (t) =>
        patchInstanceManualComponent(t, manualId, (mc) => ({
          ...mc,
          specDistribution: mc.specDistribution ?? mc.distribution,
          distribution: newDist,
        }));
      promptSpecOverride({
        title: "Override Component Distribution — Warning",
        message: `This component is specced with a ${
          component.specBaseline?.distributionLabel ||
          distLabel(component.distributionDivisor)
        } distribution. Changing it to ${distLabel(
          newDist,
        )} overrides that (the instrument spec itself is unchanged). Apply this override to just this point, or to every point in the session that uses this device?`,
        targetId,
        transformInstance,
      });
      return;
    }

    // Distribution change on the UUT's own resolution row. This component is
    // synthesized from the UUT tolerance (it has no sourceTmdeId and isn't a
    // manual or TMDE component), so without this branch the change fell through
    // and the dropdown appeared frozen. Route the divisor back to the UUT
    // tolerance's resolution distribution so the budget + risk recompute.
    if (
      updates.distribution !== undefined &&
      (component?.componentId === "UUT Resolution" || id === "uut_resolution")
    ) {
      onUpdateTestPoint({
        uutTolerance: {
          ...uutToleranceData,
          measuringResolutionDistribution: updates.distribution,
        },
      });
      return;
    }

    // Distribution change on a TMDE-derived accuracy row: route the divisor
    // back to the originating TMDE instance so the budget + risk recompute (#6).
    if (updates.distribution !== undefined && component?.sourceTmdeId) {
      const divisor = updates.distribution;
      const targetId = component.sourceTmdeId;
      // The dB term is its own budget line item with its own distribution, so a
      // change there must not bleed into the accuracy band (and vice versa).
      const ident = String(component?.name || component?.id || "");
      const isDbRow = /-\s*dB$/i.test(ident.trim()) || /_db_/i.test(ident);

      const transformInstance = (t) => {
        // A Resolution row targets the resolution's own divisor, not the
        // accuracy sub-components (otherwise it would corrupt the accuracy
        // distribution with this value).
        if (component.isResolution)
          return { ...t, measuringResolutionDistribution: divisor };
        return isDbRow
          ? applyDistributionToTmde(t, divisor, ["db"])
          : applyDistributionToTmde(t, divisor);
      };
      const applyChange = () =>
        applyTmdeInstanceChange(targetId, transformInstance, "point");

      // The instrument's specced distribution lives on the budget row as
      // `distributionDivisor`. Overriding it here (the accuracy band or dB term,
      // not the resolution rounding model) deviates from how the instrument was
      // specified, so make the user confirm. The spec form is where you *define*
      // the distribution; this table is where you can *override* it.
      const distLabel = (d) =>
        errorDistributions.find((e) => e.value === String(d))?.label ||
        `k=${d}`;
      // Original specced value: the preserved snapshot if this point has been
      // overridden before, otherwise the value currently on the spec.
      const targetTmde = tmdeTolerancesData.find(
        (t) => tmdeInstanceMatchesTarget(t, targetId),
      );
      const specSrc =
        targetTmde?.tolerance && typeof targetTmde.tolerance === "object"
          ? targetTmde.tolerance
          : targetTmde?.tolerances &&
              typeof targetTmde.tolerances === "object" &&
              !Array.isArray(targetTmde.tolerances)
            ? targetTmde.tolerances
            : targetTmde || {};
      const specSub = isDbRow
        ? specSrc.db
        : ["reading", "readings_iv", "range", "floor"]
            .map((k) => specSrc[k])
            .find((c) => c && typeof c === "object");
      const specDivisor =
        specSub?.specDistribution ??
        specSub?.distribution ??
        component?.distributionDivisor;
      const isSpecOverride =
        !component.isResolution &&
        specDivisor != null &&
        String(specDivisor) !== String(divisor);

      if (isSpecOverride) {
        promptSpecOverride({
          title: "Override Spec Distribution — Warning",
          message: `This measurement is specced with a ${distLabel(
            specDivisor,
          )} distribution. Changing it to ${distLabel(
            divisor,
          )} overrides the instrument's specified distribution (the instrument spec itself is unchanged). Apply this override to just this point, or to every point in the session that uses this device?`,
          targetId,
          transformInstance,
        });
        return;
      }

      applyChange();
      return;
    }

    // 1. Try Manual Components
    const currentManualComponents = testPointData.components || [];
    const manualComp = currentManualComponents.find((c) => c.id === id);

    // Standalone manual rows are authored directly in the budget table. The
    // table sends one atomic draft when its expanded row loses focus; normalize
    // it here so tolerance-limit and directly-entered standard-uncertainty
    // modes both feed the calculation engine in its canonical component shape.
    if (updates.inlineManualDraft && manualComp) {
      const updated = normalizeInlineManualComponent({
        component: manualComp,
        draft: updates.inlineManualDraft,
        referencePoint:
          updates.referencePoint ||
          ((manualComp.variableSymbol || manualComp.variableType)
            ? testPointData.variableNominals?.[inputSymbol(manualComp, testPointData.variableMappings)]
            : uutNominal),
      });
      onUpdateTestPoint({
        components: currentManualComponents.map((componentItem) =>
          componentItem.id === id ? updated : componentItem,
        ),
      });
      return;
    }

    // 1a. Distribution change on a manual Type B / Resolution component. Its
    // standard uncertainty was precomputed as (input / divisor), so changing
    // the divisor must recompute the value — it scales as 1/divisor. (Type A
    // has no divisor; its distribution is fixed Normal.)
    if (
      updates.distribution !== undefined &&
      manualComp &&
      manualComp.originalInput &&
      manualComp.type !== "A"
    ) {
      const oldDiv =
        parseFloat(manualComp.originalInput.errorDistributionDivisor) || 1;
      const newDivStr = String(updates.distribution);
      const newDiv = parseFloat(newDivStr);
      if (!isNaN(newDiv) && newDiv > 0 && oldDiv > 0) {
        const scale = oldDiv / newDiv;
        const baseLabel =
          oldErrorDistributions.find((d) => d.value === newDivStr)?.label ||
          newDivStr;
        const updated = {
          ...manualComp,
          value:
            typeof manualComp.value === "number"
              ? manualComp.value * scale
              : manualComp.value,
          value_native:
            typeof manualComp.value_native === "number"
              ? manualComp.value_native * scale
              : manualComp.value_native,
          distribution: manualComp.originalInput.isResolution
            ? `${baseLabel} (Res)`
            : baseLabel,
          originalInput: {
            ...manualComp.originalInput,
            errorDistributionDivisor: newDivStr,
          },
        };
        const updatedComponents = currentManualComponents.map((c) =>
          c.id === id ? updated : c,
        );
        onUpdateTestPoint({ components: updatedComponents });
      }
      return;
    }

    if (manualComp) {
      const updatedComponents = currentManualComponents.map((c) =>
        c.id === id ? { ...c, ...updates } : c,
      );
      onUpdateTestPoint({ components: updatedComponents });
      return;
    }
    // 2. Try TMDE Components
    if (tmdeTolerancesData.some((t) => t.id === id)) {
      const updatedTmdes = tmdeTolerancesData.map((t) =>
        t.id === id ? { ...t, ...updates } : t,
      );
      onUpdateTestPoint({ tmdeTolerances: updatedTmdes });
    }
  };

  const moveBudgetComponent = useCallback((componentId, direction, visibleIds = []) => {
    const order = visibleIds.map(String);
    const index = order.indexOf(String(componentId));
    const target = index + direction;
    if (index < 0 || target < 0 || target >= order.length) return;
    [order[index], order[target]] = [order[target], order[index]];
    const otherIds = (testPointData.budgetComponentOrder || []).filter(id => !order.includes(String(id)));
    onUpdateTestPoint?.({ budgetComponentOrder: [...otherIds, ...order] });
  }, [onUpdateTestPoint, testPointData.budgetComponentOrder]);

  const inferVariableUnit = useCallback(
    (variableName) => {
      const targetName = String(variableName || "").trim().toLowerCase();
      if (!targetName) return "";

      for (const tmde of relevantTmdes) {
        const match = instrumentFunctions(tmde).find(
          (fn) => String(fn.name || "").trim().toLowerCase() === targetName,
        );
        if (match?.unit) return match.unit;
      }
      return "";
    },
    [relevantTmdes, sessionData],
  );

  const getVariableNominal = useCallback(
    (symbol, variableName = "") => {
      const saved = testPointData.variableNominals?.[symbol] || {};
      return {
        value: saved.value ?? "",
        unit: saved.unit ?? "",
      };
    },
    [testPointData.variableNominals],
  );

  const handleVariableNominalUpdate = (symbol, field, value, variableName = "") => {
    const current = getVariableNominal(symbol, variableName);
    const varType = String(variableName || "").trim();
    const prevValue = current.value ?? "";
    const prevUnit = current.unit ?? "";

    // Keep the measurement point of any TMDE instances assigned to this variable
    // in step with the nominal as the user types it. Without this, an instance
    // assigned before the nominal existed keeps an empty measurementPoint, so its
    // input budget reads N/A until the TMDE is reassigned. Only refresh instances
    // that still track the variable nominal (an empty point, or one still equal to
    // the previous nominal) so manually-entered additive per-source values on a
    // multi-source variable are preserved.
    let nextTmdeTolerances = tmdeTolerancesData;
    if (varType) {
      let changed = false;
      const patched = tmdeTolerancesData.map((tmde) => {
        if (String(tmde.variableType || "").trim() !== varType) return tmde;
        const mp = tmde.measurementPoint || { value: "", unit: "" };
        const mpValue = mp.value ?? "";
        const mpUnit = mp.unit ?? "";
        if (field === "value") {
          const tracks = mpValue === "" || String(mpValue) === String(prevValue);
          if (!tracks) return tmde;
        } else if (field === "unit") {
          const tracks = mpUnit === "" || String(mpUnit) === String(prevUnit);
          if (!tracks) return tmde;
        } else {
          return tmde;
        }
        changed = true;
        return { ...tmde, measurementPoint: { ...mp, [field]: value } };
      });
      if (changed) nextTmdeTolerances = patched;
    }

    onUpdateTestPoint?.({
      variableNominals: {
        ...(testPointData.variableNominals || {}),
        [symbol]: {
          ...current,
          [field]: value,
        },
      },
      ...(nextTmdeTolerances !== tmdeTolerancesData
        ? { tmdeTolerances: nextTmdeTolerances }
        : {}),
    });
  };

  const getNominalForVariableType = useCallback(
    (variableType) => {
      const mappings = testPointData.variableMappings || {};
      const symbol = Object.entries(mappings).find(
        ([, name]) =>
          String(name || "").trim() === String(variableType || "").trim(),
      )?.[0];
      return symbol ? getVariableNominal(symbol, variableType) : null;
    },
    [getVariableNominal, testPointData.variableMappings],
  );

  const getInstrumentToleranceNominal = (kind, instrument, range) => {
    if (kind === "uut" || !isDerived) return uutNominal;
    const sourceId = instrument.sourceId ?? instrument.id;
    const linked = [...(testPointData.components || []), ...tmdeTolerancesData]
      .filter(item => String(item.tmdeBudgetSourceId ?? item.sourceTmdeId ?? item.sourceId ?? item.id) === String(sourceId));
    const names = [...new Set(linked.map(item => item.variableType).filter(Boolean))];
    const candidates = (names.length ? names.map(getNominalForVariableType)
      : Object.values(testPointData.variableNominals || {}))
      .filter(point => point && point.value !== "" && point.value != null &&
        unitSystem.getQuantity(point.unit) === unitSystem.getQuantity(range?.unit || range?.functionUnit));
    const unique = [...new Map(candidates.map(point => [`${point.value}:${point.unit}`, point])).values()];
    return unique.length === 1 ? unique[0] : null;
  };

  const tmdeMasterIdOf = (tmde) => tmde?.sourceId ?? tmde?.id;
  const sameTmdeMaster = (tmde, masterTmde) =>
    String(tmdeMasterIdOf(tmde) ?? "") === String(masterTmde?.id ?? "");
  const sameVariableType = (tmde, variableType) =>
    String(tmde?.variableType || "").trim() === String(variableType || "").trim();
  const derivedTmdeInstanceId = (masterId, variableType) =>
    `${String(masterId)}::${String(variableType || "input").trim() || "input"}`;

  const handleAssignTmdeToInput = (
    masterTmde,
    variableType,
    functionKey = null,
    options = {},
  ) => {
    const variableSymbol = Object.entries(testPointData.variableMappings || {}).find(
      ([, name]) =>
        String(name || "").trim() === String(variableType || "").trim(),
    )?.[0];
    const savedVariableNominal =
      (variableSymbol && testPointData.variableNominals?.[variableSymbol]) || {};
    const inferredVariableUnit = inferVariableUnit(variableType);
    const existing = tmdeTolerancesData.find(
      (tmde) =>
        sameTmdeMaster(tmde, masterTmde) &&
        sameVariableType(tmde, variableType),
    );
    const variableNominal = getNominalForVariableType(variableType);
    const rangeNominal =
      variableNominal?.value !== "" && variableNominal?.unit
        ? variableNominal
        : null;
    const shouldApplyTmdeUnitDefault = (previousInstance = null) => {
      const previousUnit = previousInstance?.measurementPoint?.unit || "";
      const currentSavedUnit = savedVariableNominal.unit || "";
      return (
        !currentSavedUnit ||
        currentSavedUnit === previousUnit ||
        currentSavedUnit === inferredVariableUnit
      );
    };
    const buildAssignedInstance = (baseInstance = null, previousInstance = null) => {
      const resolution = resolveUutRangeHelper(
        masterTmde,
        tmdeRangeIndices,
        baseInstance,
        rangeNominal,
        null,
      );
      const activeRange = resolution.activeRange || {};
      const rangeSpecs = { ...activeRange };
      delete rangeSpecs.id;
      const sibling = tmdeTolerancesData.find(
        (t) => t.variableType === variableType && t.measurementPoint?.unit,
      );
      const tmdeDefaultUnit =
        activeRange.unit ||
        activeRange.functionUnit ||
        masterTmde.instrument?.functions?.[0]?.unit ||
        instrumentFunctions(masterTmde)[0]?.unit ||
        "";
      const defaultUnit =
        (shouldApplyTmdeUnitDefault(previousInstance) && tmdeDefaultUnit) ||
        savedVariableNominal.unit ||
        tmdeDefaultUnit ||
        sibling?.measurementPoint?.unit ||
        variableNominal?.unit ||
        "";
      const nominalHasValue =
        variableNominal?.value !== "" &&
        variableNominal?.value !== null &&
        variableNominal?.value !== undefined;

      return {
        ...masterTmde,
        ...rangeSpecs,
        id:
          baseInstance?.id ||
          derivedTmdeInstanceId(masterTmde.id, variableType),
        sourceId: masterTmde.id,
        tolerance: rangeSpecs,
        variableType,
        quantity: baseInstance?.quantity ?? 1,
        measurementPoint:
          nominalHasValue
            ? { value: variableNominal.value, unit: defaultUnit }
            : baseInstance?.measurementPoint ||
              (masterTmde.measurementPoint?.value
                ? masterTmde.measurementPoint
                : { value: "", unit: defaultUnit }),
      };
    };
    const variableNominalPatchFor = (assignedInstance, previousInstance = null) => {
      if (!variableSymbol) return {};
      const nextUnit = assignedInstance?.measurementPoint?.unit || "";
      if (!nextUnit) return {};
      if (!shouldApplyTmdeUnitDefault(previousInstance)) return {};
      return {
        variableNominals: {
          ...(testPointData.variableNominals || {}),
          [variableSymbol]: {
            ...savedVariableNominal,
            value: savedVariableNominal.value ?? variableNominal?.value ?? "",
            unit: nextUnit,
          },
        },
      };
    };

    if (!variableType) {
      onUpdateTestPoint({
        tmdeTolerances: tmdeTolerancesData.filter(
          (tmde) =>
            String(tmde.id) !== String(masterTmde.id) &&
            String(tmde.sourceId) !== String(masterTmde.id),
        ),
      });
      return;
    }

    if (existing) {
      const updatedInstance = buildAssignedInstance(existing, existing);
      onUpdateTestPoint({
        tmdeTolerances: tmdeTolerancesData.map((tmde) =>
          tmde.id === existing.id
            ? updatedInstance
            : tmde,
        ),
        ...variableNominalPatchFor(updatedInstance, existing),
      });
      return updatedInstance.id;
    }

    const replaceInstance = options.replaceInstanceId
      ? tmdeTolerancesData.find(
          (tmde) => String(tmde.id) === String(options.replaceInstanceId),
        )
      : null;
    const newInstance = buildAssignedInstance(null, replaceInstance);

    if (replaceInstance) {
      onUpdateTestPoint({
        tmdeTolerances: tmdeTolerancesData.map((tmde) =>
          tmde.id === replaceInstance.id ? newInstance : tmde,
        ),
        ...variableNominalPatchFor(newInstance, replaceInstance),
      });
      return newInstance.id;
    }

    onUpdateTestPoint({
      tmdeTolerances: [
        ...tmdeTolerancesData,
        newInstance,
      ],
      ...variableNominalPatchFor(newInstance),
    });
    return newInstance.id;
  };

  // Per-SOURCE measurement point update (additive composition): each source on a
  // variable carries its own value, and the variable is their sum. Edits one
  // source by id rather than broadcasting to every source of the variable type.
  const handleSourceNominalUpdate = (tmdeId, field, value) => {
    const nextTolerances = tmdeTolerancesData.map((tmde) =>
      tmde.id === tmdeId
        ? {
            ...tmde,
            measurementPoint: {
              ...(tmde.measurementPoint || { value: "", unit: "" }),
              [field]: value,
            },
          }
        : tmde,
    );
    onUpdateTestPoint({ tmdeTolerances: nextTolerances });
  };

  const warnIfTmdeAccuracyIncomplete = (activeRange) => {
    const readiness = getTmdeAccuracyReadiness(activeRange);
    if (readiness.ready || readiness.reason === "distribution") return false;
    setNotification?.({
      title:
        readiness.reason === "distribution"
          ? "Distribution Not Set"
          : "Tolerance Not Set",
      message:
        readiness.reason === "distribution"
          ? "Set a distribution for this TMDE accuracy before adding it to the budget. The distribution is required to convert the tolerance limit into standard uncertainty."
          : "Set a tolerance for this TMDE range before adding its accuracy to the budget. Without a tolerance, uncertainty and risk cannot be calculated.",
    });
    return true;
  };

  const handleToggleTmdeUsage = (tmdeId, isChecked, functionKey = null) => {
    if (isChecked) {
      const sourceTmde = sessionData.tmdes.find((t) => t.id === tmdeId);
      if (sourceTmde) {
        // Auto-select the range that covers this point (Priority C) rather than
        // defaulting to range 0 — otherwise a multi-range TMDE whose first range
        // doesn't cover the point would be rejected as "Incompatible".
        const resolution = resolveUutRangeHelper(
          sourceTmde,
          tmdeRangeIndices,
          null,
          isDerived ? null : uutNominal,
          null,
        );
        const activeRange = resolution.activeRange || {};
        if (warnIfTmdeAccuracyIncomplete(activeRange)) return;
        const { id: rangeId, ...rangeSpecs } = activeRange;

        const newInstance = {
          ...sourceTmde,
          ...rangeSpecs,
          id: sourceTmde.id,
          sourceId: sourceTmde.id,
          tolerance: rangeSpecs,
          quantity: 1,
        };

        const newTolerances = [...tmdeTolerancesData, newInstance];
        onUpdateTestPoint({ tmdeTolerances: newTolerances });
      }
    } else {
      const newTolerances = tmdeTolerancesData.filter(
        (t) => t.id !== tmdeId && t.sourceId !== tmdeId,
      );
      onUpdateTestPoint({ tmdeTolerances: newTolerances });
    }
  };

  const handleTmdeRangeChange = (tmde, newIndex, ranges, instance = null) => {
    const targetId = instance?.id || tmde.id;
    const activeInstance =
      instance ||
      tmdeTolerancesData.find(
        (t) =>
          String(t.id) === String(tmde.id) ||
          (!isDerived && String(t.sourceId) === String(tmde.id)),
      );
    const selectedRange = ranges[newIndex] || {};

    setTmdeRangeIndices((prev) => ({ ...prev, [targetId]: newIndex }));

    if (activeInstance && onUpdateTestPoint) {
      const { id: rangeId, ...rangeSpecs } = selectedRange;

      const updatedInstance = {
        ...activeInstance,
        ...rangeSpecs,
        id: activeInstance.id,
        tolerance: rangeSpecs,
      };

      const updatedTolerances = tmdeTolerancesData.map((t) =>
        t.id === activeInstance.id ? updatedInstance : t,
      );
      onUpdateTestPoint({ tmdeTolerances: updatedTolerances });
    }
  };

  const equationDisplayData = useMemo(() => {
    if (!isDerived) return null;

    const currentMappings = testPointData.variableMappings || {};
    let equationOrder = [];
    try {
      equationOrder = extractEquationVariables(
        testPointData.equationString?.split("=").slice(-1)[0] || "",
      );
    } catch {
      // Keep existing input rows while the equation editor holds partial text.
    }
    const vars = Object.keys(currentMappings)
      .sort((a, b) =>
        (equationOrder.indexOf(a) < 0 ? Infinity : equationOrder.indexOf(a)) -
        (equationOrder.indexOf(b) < 0 ? Infinity : equationOrder.indexOf(b)))
      .map((symbol) => {
        const name = currentMappings[symbol];
        const assignedTmdes = tmdeTolerancesData.filter(
          (t) =>
            t.variableType &&
            name &&
            String(t.variableType).trim() === String(name).trim(),
        );
        const assignedTmde = assignedTmdes[0];
        const nominal = getVariableNominal(symbol, name);

        return {
          symbol,
          name,
          isAssigned: assignedTmdes.length > 0,
          assignedTmdes,
          value: nominal.value,
          unit: nominal.unit,
        };
      });

    return {
      equation: testPointData.equationString || "",
      variables: vars,
    };
  }, [getVariableNominal, isDerived, testPointData, tmdeTolerancesData]);

  // Keep a presentation-only representation of the expression beside the
  // editor. The input remains plain text (so it is always easy to edit),
  // while KaTeX gives users an immediately readable view of fractions,
  // exponents, roots, and multiplication as they type. Invalid/incomplete
  // intermediate text is expected during editing, so it simply shows a
  // small status message instead of throwing a render error.
  const equationPreview = useMemo(() => {
    const source = String(equationDisplayData?.equation || "").trim();
    if (!source) return { status: "empty", tex: "" };

    try {
      const tex = math.parse(source).toTex(equationTexOptions);
      const markup = katex.renderToString(tex, {
        displayMode: true,
        throwOnError: false,
        strict: false,
        trust: false,
      });
      return { status: "ok", tex, markup };
    } catch {
      return { status: "invalid", tex: "" };
    }
  }, [equationDisplayData?.equation]);

  const getEquationTmdeLabel = (tmde) => {
    // Resolve the LIVE master by its link id so a rename in the TMDE table shows
    // up immediately here — the per-point instance carries a snapshot name that
    // would otherwise stay stale. Prefer the (session-level) TMDE name, matching
    // how the TMDE table labels the row; fall back to the instrument identity.
    const masterId = tmde?.sourceId ?? tmde?.id;
    const master = (sessionData.tmdes || []).find((m) => m.id === masterId);
    const name = String(
      master?.nickname || tmde?.nickname || master?.tag || tmde?.tag || "",
    ).trim();
    const source = master || tmde;
    const instrument = source.instrument || source;
    const identity = [instrument.model || source.model, source.description || instrument.description || source.name].filter(Boolean).join(" ");
    return [name ? `(${name})` : "", identity].filter(Boolean).join(" ") || "Unnamed TMDE";
  };

  const getBudgetTmdeDetail = (tmde, requestedRange = null) => {
    if (!budgetTmdePicker) return "";
    const referencePoint = isDerived ? budgetTmdePicker.scope?.nominalPoint : uutNominal;
    if (requestedRange) return formatRangeToleranceDetail(requestedRange, referencePoint, sessionData.qualifierColumnNames?.tmde);
    const rowKey = `${budgetTmdePicker.functionKey || "single"}::${tmde.id}`;
    const rangeNominal = isDerived
      ? budgetTmdePicker.scope?.nominalPoint || null
      : null;
    const resolution = resolveUutRangeHelper(
      tmde,
      tmdeRangeIndices,
      null,
      rangeNominal,
      budgetTmdePicker.functionKey,
    );
    const activeIndex =
      tmdeRangeIndices[rowKey] ??
      tmdeRangeIndices[tmde.id] ??
      resolution.activeIndex;
    const activeRange =
      resolution.ranges?.[activeIndex] ||
      resolution.activeRange ||
      findRangeForFunction(tmde, budgetTmdePicker.functionKey);
    return formatRangeToleranceDetail(activeRange, referencePoint, sessionData.qualifierColumnNames?.tmde);
  };

  const budgetFunctionKey = useCallback(
    (scope = null) => {
      if (isDerived) {
        return makeFunctionKey(
          scope?.variableType || scope?.label || "",
          scope?.nominalPoint?.unit || "",
        );
      }
      return makeFunctionKey(testPointData.testPointInfo?.parameter?.name);
    },
    [isDerived, testPointData],
  );

  // Derived-variable relevance: an equation variable is identified by its
  // user-chosen NAME (e.g. "V_in"), which almost never equals a TMDE's
  // function name ("DC Voltage") — so name-keyed function matching can't work
  // here. What actually links them is the physical quantity: a TMDE is a
  // sensible suggestion when any of its functions/ranges measures in a unit
  // of the same dimension as the variable's nominal unit.
  const tmdeMatchesUnit = useCallback((tmde, unit) => {
    if (!unit) return true;
    const targetQuantity = unitSystem.getQuantity?.(unit) || null;
    const unitMatches = (candidate) => {
      if (!candidate) return false;
      if (normalizeUnitToken(candidate) === normalizeUnitToken(unit)) return true;
      if (!targetQuantity) return false;
      return unitSystem.getQuantity?.(candidate) === targetQuantity;
    };
    if (instrumentFunctions(tmde).some((fn) => unitMatches(fn.unit))) return true;
    return getInstrumentRangeRows(tmde).some((range) =>
      unitMatches(range.functionUnit || range.unit),
    );
  }, []);

  const openBudgetTmdePicker = useCallback(
    (scope, event = null, pickerOptions = {}) => {
      const anchor = event?.currentTarget || null;
      if (anchor && budgetTmdePicker?.anchor === anchor) {
        setBudgetTmdePicker(null);
        return;
      }
      const functionKey = budgetFunctionKey(scope);
      // The derived FINAL budget scope carries no variableType (input-variable
      // scopes always do). The UUT's own measuring resolution belongs to that
      // final budget — not to any single equation input — and equation TMDEs are
      // assigned per input, so the final scope offers ONLY resolution sources.
      const isDerivedFinalScope = isDerived && scope?.kind !== "input";
      const byLabel = (a, b) =>
        getEquationTmdeLabel(a).localeCompare(getEquationTmdeLabel(b));
      // Match the inventory shown for this Measurement Area, then select
      // usable functions by physical units rather than user-authored names.
      const areaTmdes = relevantTmdes.filter(tmde =>
        instrumentHasMeasurementArea(tmde, activePointFunctionKey),
      );
      const isMatch = (tmde) => tmdeMatchesUnit(tmde, isDerived ? scope?.nominalPoint?.unit || "" : uutNominal?.unit || "");
      const budgetNominal = isDerived ? scope?.nominalPoint || null : uutNominal;
      const options = isDerivedFinalScope
        ? []
        : areaTmdes
            .filter(
              (tmde) =>
                getUsableBudgetRangeChoices(tmde, budgetNominal, {
                  functionKey,
                  requireFunctionMatch: false,
                }).length > 0,
            )
            .sort((a, b) => Number(isMatch(b)) - Number(isMatch(a)) || byLabel(a, b));
      // The UUT's measuring resolution is offered for direct points AND for the
      // derived final budget (where the derived UUT's rounding lives). Modeling
      // it as a proper resolution component keeps it absolute (LSD/2/divisor,
      // nominal-independent) rather than a nominal-scaling manual PPM value.
      const resolutionDetail =
        isDerived && !isDerivedFinalScope
          ? null
          : getPointResolutionDetail(uutToleranceData);
      // Keep the source available after its first use. Every subsequent click
      // creates an independent budget component instead of being suppressed or
      // folded into a quantity on the original row.
      const resolutionOption = resolutionDetail || null;

      // A TMDE's own measuring resolution can also feed the budget. Offer it for
      // each TMDE already contributing to THIS scope (the whole point for a
      // direct measurement; just this variable for a derived one, so a TMDE's
      // resolution lands in that variable's own budget table — e.g. L's). Only
      // TMDEs with a usable resolution that isn't already opted in are listed.
      const scopeVariableType =
        scope?.variableType || scope?.label || null;
      const contributingTmdeInstances = isDerived
        ? tmdeTolerancesData.filter(
            (t) => t.variableType === scopeVariableType,
          )
        : tmdeTolerancesData;
      const resolutionNominal = isDerived ? scope?.nominalPoint || uutNominal : uutNominal;
      const tmdeResolutionOptions = getBudgetTmdeResolutionOptions(areaTmdes, resolutionNominal);

      // Instrument-associated Type B uncertainties (e.g. head pressure) are
      // offered from the live TMDE masters. Derived budgets no longer require a
      // TMDE assignment to an equation variable, so use the same unit-matched
      // master list as the primary accuracy choices.
      const typeBInstruments = [
        ...areaTmdes.map(item => ({ item, kind: "tmde" })),
        ...(sessionData.uuts || []).filter(item => instrumentHasMeasurementArea(item, activePointFunctionKey))
          .map(item => ({ item, kind: "uut" })),
      ];
      const typeBHasMagnitude = (comp) => {
        const raw =
          comp?.inputMode === "standard"
            ? comp?.standardUncertainty
            : comp?.toleranceLimit;
        const n = parseFloat(raw);
        return !isNaN(n) && n > 0;
      };
      const typeBOptions = typeBInstruments.flatMap(({ item: tmde, kind }) =>
        associatedTypeBRecords(tmde, instruments)
          .filter(
            (comp) =>
              comp.budgetComponent ? canUseInstrumentBudgetComponent(comp, budgetNominal) : typeBHasMagnitude(comp) &&
              getBudgetComponentsFromTolerance(
                { name: comp.name || "Type B" },
                budgetNominal,
                [comp],
              ).length > 0,
          )
          .flatMap(comp => comp.budgetComponent?.dynamicDefinition?.columns?.length > 1
            ? comp.budgetComponent.dynamicDefinition.columns.map(column => ({ tmde, kind, comp: { ...comp,
              name: `${comp.name || "Type B"} — ${column.name}`, budgetComponent: { ...comp.budgetComponent, dynamicOutputId: column.id } } }))
            : [{ tmde, kind, comp }]),
      );

      // A UUT's additional uncertainties belong to the measurement result, so
      // they go in the final budget rather than an equation input's.
      const uutSourceOptions = isDerived && !isDerivedFinalScope ? []
        : (sessionData.uuts || []).filter(item => instrumentHasMeasurementArea(item, activePointFunctionKey)
          && instrumentUncertaintySources(item).length > 0);

      // Manual components and repeatability are always addable to an input/final
      // budget (the scope carries the flags), so the menu opens for those even
      // when there's no TMDE / resolution / Type B source to offer.
      const canAddManual = Boolean(scope?.canAddManual);
      const canAddRepeatability = Boolean(scope?.canAddRepeatability);
      if (
        options.length === 0 &&
        !resolutionOption &&
        tmdeResolutionOptions.length === 0 &&
        typeBOptions.length === 0 &&
        uutSourceOptions.length === 0 &&
        !canAddManual &&
        !canAddRepeatability
      ) {
        setNotification?.({
          title: "Nothing to Add",
          message: resolutionDetail
            ? "The UUT resolution is already in this budget. Add a TMDE in Instrument Overview to add more sources."
            : "Add a TMDE in Instrument Overview (or enter a UUT resolution) before adding to this budget.",
        });
        return;
      }
      const rect = event?.currentTarget?.getBoundingClientRect?.() || null;
      setBudgetTmdePicker({
        anchor,
        scope,
        functionKey,
        options,
        resolutionOption,
        tmdeResolutionOptions,
        typeBOptions,
        uutSourceOptions,
        canAddManual,
        canAddRepeatability,
        rect,
        mode: pickerOptions.mode || "add",
        replaceInstanceId: pickerOptions.replaceInstanceId || null,
      });
    },
    [
      budgetTmdePicker,
      budgetFunctionKey,
      relevantTmdes,
      activePointFunctionKey,
      setNotification,
      tmdeMatchesUnit,
      isDerived,
      uutToleranceData,
      uutNominal,
      tmdeTolerancesData,
      tmdeRangeIndices,
      instruments,
      sessionData,
    ],
  );

  const addBudgetTmde = (tmde, requestedRange = null, sourceId = "primary", instrumentKind = "tmde") => {
    if (!budgetTmdePicker) return;

    {
      const scope = budgetTmdePicker.scope || {};
      const variableType = scope.variableType || scope.label || "";
      const nominalPoint = isDerived && instrumentKind === "tmde" ? scope.nominalPoint || null : uutNominal;
      // Budget usage is independent from an instrument assignment. Every click
      // creates a uniquely-addressable component instead of incrementing a
      // quantity on an earlier row.
      const sourceTmde = tmde;
      const resolution = resolveUutRangeHelper(
        sourceTmde,
        tmdeRangeIndices,
        null,
        nominalPoint,
        budgetTmdePicker.functionKey,
      );
      const activeRange =
        requestedRange ||
        (resolution.activeRange && Object.keys(resolution.activeRange).length > 0
          ? resolution.activeRange
          : null) ||
        findRangeForFunction(sourceTmde, budgetTmdePicker.functionKey) ||
        {};
      // Keep a linked pending row when the source is incomplete. Its stable
      // range provenance lets resolvePointBudgetComponents resolve later edits.
      const resolvedComponents = getBudgetComponentsFromTolerance(
        activeRange, nominalPoint || {},
      ).filter(component => !component.isResolution && (component.tmdeUncertaintySourceId || "primary") === sourceId);
      const selectedSource = instrumentUncertaintySources(sourceTmde).find(source => source.id === sourceId);
      if (!resolvedComponents.length) resolvedComponents.push({
        ...(selectedSource ? { tmdeUncertaintySourceId: sourceId, tmdeUncertaintySourceName: selectedSource.name, tmdeUncertaintyComponentKind: "Accuracy" } : {}),
        name: selectedSource?.name || "TMDE - Error Limit", value: null, value_native: null,
        unit_native: activeRange.unit || nominalPoint?.unit || "",
        pendingReason: "Set an error limit for the selected TMDE range.",
      });

      const sourceName = formatErrorSourceDescription(sourceTmde);
      const nominalLabel = [nominalPoint?.value, nominalPoint?.unit]
        .filter((part) => part !== undefined && part !== null && part !== "")
        .join(" ");
      const addedAt = Date.now();
      const tmdeComponents = resolvedComponents.map((component, index) => {
        const componentName = String(component.name || "Accuracy");
        const suffix = component.tmdeUncertaintySourceName || (componentName.includes(" - ")
          ? componentName.split(" - ").slice(1).join(" - ")
          : componentName);
        const divisor = component.distributionDivisor;
        const numericDivisor = Number(divisor);
        const toleranceLimit =
          component.value_native != null && Number.isFinite(numericDivisor) && Number.isFinite(Number(component.value_native))
            ? Math.abs(Number(component.value_native) * numericDivisor)
            : "";
        const instanceId = `tmde_budget_${tmde.id ?? tmde.sourceId}_${addedAt}_${uuidv4()}_${index}`;
        return {
          ...component,
          id: instanceId,
          componentId: instanceId,
          name: formatTmdeBudgetLabel(sourceTmde, component, suffix),
          // sourceTmdeId is reserved for TMDEs: point limits, TAR and bias read it.
          ...(instrumentKind === "uut" ? { budgetSourceKind: "uut" } : { sourceTmdeId: sourceTmde.id ?? sourceTmde.sourceId }),
          tmdeBudgetSourceId: tmde.id ?? tmde.sourceId,
          tmdeBudgetRangeId: activeRange.rangeId ?? activeRange.id ?? "",
          tmdeBudgetRange: budgetRangeSnapshot(activeRange),
          tmdeBudgetFunctionId: activeRange.functionId ?? "",
          tmdeBudgetFunctionName: activeRange.functionName ?? "",
          tmdeBudgetComponentKind: suffix,
          tmdeIdentity: sourceName,
          isBudgetInstance: true,
          quantity: 1,
          sourcePointLabel: nominalLabel
            ? `${sourceName} · ${nominalLabel}`
            : sourceName,
          ...inputBinding(scope),
          isCore: true,
          originalInput: {
            inputMode: "tolerance",
            toleranceLimit,
            errorDistributionDivisor: divisor,
            unit: component.unit_native || nominalPoint?.unit || "",
            useFiniteDof: false,
          },
        };
      });
      onUpdateTestPoint?.({
        components: [...(testPointData.components || []), ...tmdeComponents],
      });
    }
    // Keep the picker open so several ranges/components can be added in one pass.
  };

  // Add the UUT's measuring resolution to this point's budget by opting it in on
  // the point's tolerance — getUutResolutionComponent then folds it into the math.
  const addBudgetResolution = () => {
    if (!budgetTmdePicker) return;
    const source = enableResolutionBudgetSource(uutToleranceData);
    const resolved = getUutResolutionComponent(source, uutNominal);
    if (resolved) {
      const id = `uut_resolution_${Date.now()}_${uuidv4()}`;
      onUpdateTestPoint?.({
        components: [
          ...(testPointData.components || []),
          {
            ...resolved,
            id,
            componentId: id,
            isCore: false,
            isBudgetInstance: true,
            uutResolutionBudgetSource: true,
            quantity: 1,
          },
        ],
      });
    }
    // Keep the picker open for consecutive component additions.
  };

  // Add a TMDE's measuring resolution to this budget by opting it in on that
  // TMDE instance — getBudgetComponentsFromTolerance then emits a "Resolution –
  // <TMDE>" component into the same budget table the TMDE's accuracy feeds
  // (the point's budget for a direct measurement; the variable's budget for a
  // derived one, since the instance is scoped to that variable).
  const addBudgetTmdeResolution = (option) => {
    const tmde = option?.tmde || option;
    if (!budgetTmdePicker || !tmde) return;
    const scope = budgetTmdePicker.scope || {};
    const nominalPoint = isDerived ? scope.nominalPoint || null : uutNominal;
    const selectedRange =
      option?.resolutionSource ||
      resolveUutRangeHelper(
        tmde,
        tmdeRangeIndices,
        null,
        nominalPoint,
        budgetTmdePicker.functionKey,
      ).activeRange ||
      tmde;
    const source = {
      ...selectedRange,
      measuringResolution: option.value,
      measuringResolutionUnit: option.unit,
      includeResolutionInBudget: true,
      ...(selectedRange?.tolerance &&
      typeof selectedRange.tolerance === "object"
        ? {
            tolerance: {
              ...selectedRange.tolerance,
              includeResolutionInBudget: true,
            },
          }
        : {}),
      ...(selectedRange?.tolerances &&
      typeof selectedRange.tolerances === "object"
        ? {
            tolerances: {
              ...selectedRange.tolerances,
              includeResolutionInBudget: true,
            },
          }
        : {}),
    };
    const resolutionComponent = getBudgetComponentsFromTolerance(
      source,
      nominalPoint,
    ).find((component) => component.isResolution);
    if (resolutionComponent) {
      const sourceName = formatErrorSourceDescription(tmde);
      const id = `tmde_resolution_${tmde.id ?? tmde.sourceId}_${Date.now()}_${uuidv4()}`;
      onUpdateTestPoint?.({
        components: [
          ...(testPointData.components || []),
          {
            ...resolutionComponent,
            id,
            componentId: id,
            name: `Resolution – ${sourceName}`,
            sourceTmdeId: tmde.id ?? tmde.sourceId,
            tmdeBudgetSourceId: tmde.sourceId ?? tmde.id,
            tmdeBudgetRangeId:
              selectedRange.rangeId ?? selectedRange.id ?? "",
            tmdeBudgetFunctionId: selectedRange.functionId ?? "",
            tmdeBudgetFunctionName: selectedRange.functionName ?? "",
            tmdeBudgetComponentKind: "Resolution",
            tmdeIdentity: sourceName,
            isCore: false,
            isBudgetInstance: true,
            quantity: 1,
            ...inputBinding(scope),
          },
        ],
      });
    }
    // Keep the picker open for consecutive component additions.
  };

  // Add an instrument-associated Type B (e.g. head pressure) to this budget as a
  // named manual component. Resolved against the scope's nominal with the same
  // math as any manual Type B, and stored under the user-set Error Source Name.
  const addBudgetTypeB = (tmde, comp) => {
    if (!budgetTmdePicker || !tmde || !comp) return;
    const scope = budgetTmdePicker.scope;
    if (comp.budgetComponent) {
      const component = instantiateInstrumentBudgetComponent(comp, scope);
      onUpdateTestPoint?.({ components: [...(testPointData.components || []), component] });
      return;
    }
    const nominal =
      (isDerived ? scope?.nominalPoint : uutNominal) ||
      tmde.measurementPoint ||
      uutNominal;
    const [resolved] = getBudgetComponentsFromTolerance(
      { name: comp.name || "Type B" },
      nominal,
      [comp],
    );
    if (!resolved) {
      setNotification?.({
        title: "Nothing to Add",
        message:
          "This Type B has no usable value at the current nominal. Enter a nominal for this budget first.",
      });
      setBudgetTmdePicker(null);
      return;
    }
    const name =
      (comp.name && String(comp.name).trim()) ||
      `${libraryLabel(itemInstrumentForLibrary("tmde", tmde))} - Type B`;
    const divisor = String(resolved.distributionDivisor || comp.distribution || "1.732");
    const pointComponent = {
      id: `instrTypeB_${tmde.id ?? tmde.sourceId}_${comp.id}_${Date.now()}_${uuidv4()}`,
      name,
      type: "B",
      value: resolved.value,
      isBaseUnitValue: resolved.isBaseUnitValue,
      value_native: resolved.value_native,
      unit_native: resolved.unit_native,
      dof: Infinity,
      distribution: resolved.distribution,
      // Source linkage so the Add-to picker can hide an already-added Type B and
      // so it round-trips. NOTE: deliberately NOT `sourceTmdeId` — that key makes
      // the remove action delete the whole TMDE. This is a standalone component.
      typeBSourceId: comp.id,
      typeBSourceTmdeId: tmde.id ?? tmde.sourceId,
      ...inputBinding(scope),
      ...(isDerived && scope?.variableType
        ? {
            variableType: scope.variableType,
            sourcePointLabel: `${scope.label || scope.variableType} - ${name}`,
          }
        : { sourcePointLabel: name }),
      originalInput: {
        inputMode: comp.inputMode === "standard" ? "standard" : "tolerance",
        standardUncertainty: comp.standardUncertainty || "",
        toleranceLimit: comp.toleranceLimit || "",
        errorDistributionDivisor: divisor,
        unit: comp.unit,
        useFiniteDof: false,
      },
    };
    onUpdateTestPoint?.({
      components: [...(testPointData.components || []), pointComponent],
    });
    // Keep the picker open for consecutive component additions.
  };

  const renderBudgetTmdePicker = () => {
    if (!budgetTmdePicker) return null;
    const scopeLabel = budgetTmdePicker.scope?.tableLabel || budgetTmdePicker.scope?.label || "Budget";
    const unnamedInput = budgetTmdePicker.scope?.kind === "input" && !budgetTmdePicker.scope.variableType;
    const itemStyle = {
      display: "flex",
      alignItems: "center",
      gap: "8px",
      width: "100%",
      minWidth: 0,
      boxSizing: "border-box",
      overflow: "hidden",
      textAlign: "left",
      padding: "7px 10px",
      background: "transparent",
      border: "none",
      borderRadius: "4px",
      color: "var(--text-color)",
      cursor: "pointer",
      fontSize: "0.85em",
    };
    return ReactDOM.createPortal(
      <>
        <div
          ref={budgetTmdeMenuRef}
          role="dialog"
          aria-label="Add component to budget"
          className="budget-settings-menu budget-tmde-picker-menu"
          data-tour="budget-component-menu"
          style={{
            "--budget-picker-accent": measurementAreaAccent(detailFunctionColorByKey.get(activePointFunctionKey)) || "var(--primary-color)",
            position: "fixed",
            inset: "auto",
            minWidth: 0,
            margin: 0,
            boxSizing: "border-box",
            display: "flex",
            flexDirection: "column",
            overflowY: "auto",
            overflowX: "hidden",
            background: "var(--component-bg)",
            border: "1px solid var(--border-color)",
            borderRadius: "8px",
            boxShadow: "0 8px 24px rgba(0,0,0,0.35)",
            zIndex: 4001,
            padding: "8px",
          }}
          onClick={(e) => e.stopPropagation()}
        >
          <div
            style={{
              fontSize: "0.7rem",
              fontWeight: 700,
              textTransform: "uppercase",
              opacity: 0.6,
              padding: "2px 6px 6px",
            }}
            className="budget-picker-heading"
          >
            {budgetTmdePicker.mode === "assign" ? "Assign" : "Add to"} {unnamedInput
              ? <><span style={{ textTransform: "none" }}>{formatEquationVariableSymbol(scopeLabel.replace(/\s+Uncertainty Budget$/i, ""))}</span>{scopeLabel.match(/\s+Uncertainty Budget$/i)?.[0]}</>
              : scopeLabel}
          </div>
          {/* Directly-entered budget terms — the old settings-cog actions, now
              folded into this single "Add component to budget" menu. */}
          {(budgetTmdePicker.canAddManual ||
            budgetTmdePicker.canAddRepeatability) && (
            <div className="budget-picker-section budget-picker-section--this">
              {(budgetTmdePicker.canAddManual ||
                budgetTmdePicker.canAddRepeatability) && (
                <div className="budget-tmde-picker-category">Manual</div>
              )}
              {budgetTmdePicker.canAddManual && (
                <button
                  type="button"
                  style={itemStyle}
                  onClick={() => {
                    const s = budgetTmdePicker.scope;
                    onAddManualComponent?.(s || null);
                  }}
                  onMouseEnter={(e) =>
                    (e.currentTarget.style.background = "var(--input-background)")
                  }
                  onMouseLeave={(e) =>
                    (e.currentTarget.style.background = "transparent")
                  }
                >
                  <FontAwesomeIcon icon={faPlus} style={{ marginTop: "2px" }} />
                  <span
                    style={{
                      display: "flex",
                      flexDirection: "column",
                      gap: "2px",
                      minWidth: 0,
                    }}
                  >
                    <span>Add manual component</span>
                    <span
                      style={{
                        fontSize: "0.72rem",
                        color: "var(--text-color-muted)",
                      }}
                    >
                      A Type A or Type B term you enter directly
                    </span>
                  </span>
                </button>
              )}
              {budgetTmdePicker.canAddManual && <>
                {availableDynamicDefinitions(sessionData).flatMap((definition, definitionIndex) => {
                  const nominal = budgetTmdePicker.scope?.kind === "input" ? budgetTmdePicker.scope.nominalPoint : uutNominal;
                  if (!canUseDynamicDefinition(definition, nominal)) return [];
                  const name = dynamicDefinitionLabel(definition, definitionIndex);
                  return <div className="budget-dynamic-picker-entry" key={definition.id}>
                    <div className="budget-dynamic-picker-choices">{definition.columns.map(column => <button type="button" key={column.id} style={itemStyle}
                    onClick={() => { onAddManualComponent?.(budgetTmdePicker.scope || null, definition.kind, definition, column.id); setBudgetTmdePicker(null); }}>
                    <FontAwesomeIcon icon={faPlus}/><span>{name}{definition.columns.length > 1 ? ` — ${column.name}` : ''}</span>
                  </button>)}</div>
                    {onSessionSave && <SymbolButton type="button" className="budget-dynamic-picker-delete" aria-label={`Delete ${name}`}
                      title="Remove from the picker; existing budgets are preserved"
                      onClick={event => { event.stopPropagation(); onSessionSave(removeDynamicDefinitionFromPicker(latestSessionDataRef.current, definition.id)); }} />}
                  </div>;
                })}
              </>}
              {budgetTmdePicker.canAddRepeatability && (
                <button
                  type="button"
                  style={itemStyle}
                  onClick={(event) => {
                    const s = budgetTmdePicker.scope;
                    if (s?.kind === "input") onOpenRepeatability?.(event, s);
                    else onOpenRepeatability?.(event);
                    setBudgetTmdePicker(null);
                  }}
                  onMouseEnter={(e) =>
                    (e.currentTarget.style.background = "var(--input-background)")
                  }
                  onMouseLeave={(e) =>
                    (e.currentTarget.style.background = "transparent")
                  }
                >
                  <FontAwesomeIcon icon={faRedo} style={{ marginTop: "2px" }} />
                  <span
                    style={{
                      display: "flex",
                      flexDirection: "column",
                      gap: "2px",
                      minWidth: 0,
                    }}
                  >
                    <span>Repeatability</span>
                    <span
                      style={{
                        fontSize: "0.72rem",
                        color: "var(--text-color-muted)",
                      }}
                    >
                      Type A from repeated readings (respects DOF)
                    </span>
                  </span>
                </button>
              )}
            </div>
          )}
          {/* Grouped by the TYPE of uncertainty source so the user knows exactly
              what they're adding to the budget. */}
          {(() => {
            const renderSourceChoices = (tmde, nominalPoint, instrumentKind = "tmde") => instrumentUncertaintySources(tmde).map(source => {
                const type = source.kind === "table" ? "Table" : source.kind === "equation" ? "Equation" : "Manual";
                const tolerance = source.kind === "table" || source.kind === "equation"
                  ? { tmdeUncertaintyDefinition: source.dynamicDefinition } : source.tolerance || {};
                const uncertainty = getCollapsedSpecRows(tolerance, nominalPoint).join("; ") || "Not Set";
                const distribution = getBandDistLabel(tolerance);
                const detail = `${source.name || "Uncertainty"} (${type}) | ${uncertainty} | ${distribution === "—" ? "Not Set" : distribution}`;
                return <button key={source.id} type="button" className="budget-tmde-picker-range budget-tmde-picker-source"
                  style={itemStyle} title={detail} onClick={() => addBudgetTmde(tmde, null, source.id, instrumentKind)}
                  onMouseEnter={event => { event.currentTarget.style.background = "var(--input-background)"; }}
                  onMouseLeave={event => { event.currentTarget.style.background = "transparent"; }}>
                  <span className="budget-tmde-picker-range-mark" aria-hidden="true" />
                  <span className="budget-tmde-picker-detail">{detail}</span>
                </button>;
              });
            const renderTmdeOption = (tmde) => {
              const scope = budgetTmdePicker.scope || {};
              const choices = getUsableBudgetRangeChoices(
                tmde,
                isDerived ? scope.nominalPoint || null : uutNominal,
                {
                  functionKey: budgetTmdePicker.functionKey,
                  requireFunctionMatch: false,
                },
              );
              const nominalPoint = isDerived ? scope.nominalPoint || null : uutNominal;
              // A one-choice instrument is one click target, with its range
              // description inside the same tile. Multiple choices retain the
              // instrument heading and indented children so scope stays clear.
              if (choices.length === 1) {
                const range = choices[0];
                const detail = getBudgetTmdeDetail(tmde, range);
                const unitWarning = budgetUnitMismatch(range.unit || range.functionUnit, (isDerived ? scope.nominalPoint : uutNominal)?.unit, unitSystem);
                return <div key={`tmde-group-${tmde.id ?? tmde.sourceId}`}>
                <button type="button" className="budget-tmde-picker-single" title={unitWarning || detail}
                  onClick={() => addBudgetTmde(tmde, range)}>
                  <span className="budget-tmde-picker-single-name"><FontAwesomeIcon icon={faTools} />{getEquationTmdeLabel(tmde)}</span>
                  <span className="budget-tmde-picker-detail">
                    {unitWarning && <FontAwesomeIcon icon={faExclamationTriangle} role="img" aria-label={unitWarning} />}{detail}
                  </span>
                </button>
                {renderSourceChoices(tmde, nominalPoint)}
                </div>;
              }
              return (
                <div
                  key={`tmde-group-${tmde.id ?? tmde.sourceId}`}
                  className="budget-tmde-picker-instrument"
                >
                  <button type="button" className="budget-tmde-picker-instrument-name"
                    disabled={choices.length !== 1}
                    onClick={() => choices.length === 1 && addBudgetTmde(tmde, choices[0])}>
                    <FontAwesomeIcon icon={faTools} />
                    <span>{getEquationTmdeLabel(tmde)}</span>
                  </button>
                  {choices.map((range, rangeIndex) => {
                const detail = getBudgetTmdeDetail(tmde, range);
                const unitWarning = budgetUnitMismatch(range.unit || range.functionUnit, (isDerived ? scope.nominalPoint : uutNominal)?.unit, unitSystem);

                return (
                <div key={`${tmde.id}:${rangeIdOf(range || {}) || rangeIndex}`}>
                <button type="button"
                  className="budget-tmde-picker-range"
                  title={unitWarning || detail}
                  style={itemStyle}
                  onClick={() => addBudgetTmde(tmde, range)}
                  onMouseEnter={(e) =>
                    (e.currentTarget.style.background = "var(--input-background)")
                  }
                  onMouseLeave={(e) =>
                    (e.currentTarget.style.background = "transparent")
                  }
                >
                  <span className="budget-tmde-picker-range-mark" aria-hidden="true" />
                  <span
                    style={{
                      display: "flex",
                      flexDirection: "column",
                      gap: "2px",
                      minWidth: 0,
                    }}
                  >
                    {detail && (
                      <span className="budget-tmde-picker-detail">
                        {unitWarning && <FontAwesomeIcon icon={faExclamationTriangle} role="img" aria-label={unitWarning} className="budget-picker-warning" style={{ color: "var(--status-warning, #b58100)", marginRight: 8 }} />}{detail}
                      </span>
                    )}
                  </span>
                </button>
                </div>
                );
                  })}
                  {renderSourceChoices(tmde, nominalPoint)}
                </div>
              );
            };
            return (
              <>
                {budgetTmdePicker.options.length > 0 && (
                  <div className="budget-picker-section budget-picker-section--primary">
                    <div className="budget-tmde-picker-category">
                      TMDEs
                    </div>
                    {budgetTmdePicker.options.map(renderTmdeOption)}
                  </div>
                )}
                {(budgetTmdePicker.uutSourceOptions || []).length > 0 && (
                  <div className="budget-picker-section budget-picker-section--uut-uncertainty">
                    <div className="budget-tmde-picker-category">UUT additional uncertainties</div>
                    {budgetTmdePicker.uutSourceOptions.map(uut => (
                      <div key={`uut-group-${uut.id}`} className="budget-tmde-picker-instrument">
                        <button type="button" className="budget-tmde-picker-instrument-name" disabled>
                          <FontAwesomeIcon icon={faTools} />
                          <span>{getEquationTmdeLabel(uut)}</span>
                        </button>
                        {renderSourceChoices(uut, uutNominal, "uut")}
                      </div>
                    ))}
                  </div>
                )}
              </>
            );
          })()}
          {budgetTmdePicker.resolutionOption && (
            <div className="budget-picker-section budget-picker-section--uut-resolution">
              <div className="budget-tmde-picker-category">UUT resolution</div>
              <button
                type="button"
                style={itemStyle}
                onClick={addBudgetResolution}
                onMouseEnter={(e) =>
                  (e.currentTarget.style.background = "var(--input-background)")
                }
                onMouseLeave={(e) =>
                  (e.currentTarget.style.background = "transparent")
                }
              >
                <FontAwesomeIcon icon={faRulerCombined} style={{ marginTop: "2px" }} />
                <span
                  style={{
                    display: "flex",
                    flexDirection: "column",
                    gap: "2px",
                    minWidth: 0,
                  }}
                >
                  <span>Measuring resolution</span>
                  <span
                    style={{
                      fontSize: "0.72rem",
                      color: "var(--text-color-muted)",
                    }}
                  >
                    {`${budgetTmdePicker.resolutionOption.value}${
                      getUnitDisplayLabel(budgetTmdePicker.resolutionOption.unit)
                        ? ` ${getUnitDisplayLabel(budgetTmdePicker.resolutionOption.unit)}`
                        : ""
                    }`}
                  </span>
                </span>
              </button>
            </div>
          )}
          {(budgetTmdePicker.tmdeResolutionOptions || []).length > 0 && (
            <div className="budget-picker-section budget-picker-section--tmde-resolution">
              <div className="budget-tmde-picker-category">TMDE resolution</div>
              {budgetTmdePicker.tmdeResolutionOptions.map((option) => {
                const resUnitLabel = getUnitDisplayLabel(option.unit);
                return (
                  <button
                    key={`tmde-res-${option.tmde.id ?? option.tmde.sourceId}-${option.rangeKey}`}
                    type="button"
                    style={itemStyle}
                    onClick={() => addBudgetTmdeResolution(option)}
                    onMouseEnter={(e) =>
                      (e.currentTarget.style.background = "var(--input-background)")
                    }
                    onMouseLeave={(e) =>
                      (e.currentTarget.style.background = "transparent")
                    }
                  >
                    <FontAwesomeIcon icon={faRulerCombined} style={{ marginTop: "2px" }} />
                    <span
                      style={{
                        display: "flex",
                        flexDirection: "column",
                        gap: "2px",
                        minWidth: 0,
                      }}
                    >
                      <span
                        style={{
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                          whiteSpace: "nowrap",
                        }}
                      >
                        {getEquationTmdeLabel(option.tmde)} resolution
                      </span>
                      <span
                        style={{
                          fontSize: "0.72rem",
                          color: "var(--text-color-muted)",
                        }}
                      >
                        {`${option.value}${resUnitLabel ? ` ${resUnitLabel}` : ""} · ${option.resolutionSource.functionName || ""} ${formatRangeToleranceDetail(option.resolutionSource)}`}
                      </span>
                    </span>
                  </button>
                );
              })}
            </div>
          )}
          {(budgetTmdePicker.typeBOptions || []).length > 0 && (
            <div className="budget-picker-section budget-picker-section--typeb">
              <div className="budget-tmde-picker-category">
                Associated Type B
              </div>
              {budgetTmdePicker.typeBOptions.map(({ tmde, kind, comp }) => {
                const unitLabel = getUnitDisplayLabel(comp.unit);
                const magnitude =
                  comp.inputMode === "standard"
                    ? comp.standardUncertainty
                    : comp.toleranceLimit;
                return (
                  <div className="budget-typeb-option" key={`typeb-${tmde.id ?? tmde.sourceId}-${comp.id}-${comp.budgetComponent?.dynamicOutputId || ""}`}>
                  <button
                    type="button"
                    style={itemStyle}
                    onClick={() => addBudgetTypeB(tmde, comp)}
                    onMouseEnter={(e) =>
                      (e.currentTarget.style.background = "var(--input-background)")
                    }
                    onMouseLeave={(e) =>
                      (e.currentTarget.style.background = "transparent")
                    }
                  >
                    <FontAwesomeIcon icon={faFlask} style={{ marginTop: "2px" }} />
                    <span
                      style={{
                        display: "flex",
                        flexDirection: "column",
                        gap: "2px",
                        minWidth: 0,
                      }}
                    >
                      <span
                        style={{
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                          whiteSpace: "nowrap",
                        }}
                      >
                        {(comp.name && String(comp.name).trim()) || "Type B"}
                      </span>
                      <span
                        style={{
                          fontSize: "0.72rem",
                          color: "var(--text-color-muted)",
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                          whiteSpace: "nowrap",
                        }}
                      >
                        {`${getEquationTmdeLabel(tmde)}${
                          magnitude
                            ? ` · ${magnitude}${unitLabel ? ` ${unitLabel}` : ""}`
                            : ""
                        }`}
                      </span>
                    </span>
                  </button>
                  {onSessionSave && <button type="button" className="budget-typeb-disassociate"
                    title={`Remove association from ${getEquationTmdeLabel(tmde)}`}
                    aria-label={`Disassociate ${comp.name || "Type B"} from ${getEquationTmdeLabel(tmde)}`}
                    onClick={() => {
                      const list = latestSessionDataRef.current[kind === "uut" ? "uuts" : "tmdes"];
                      const item = list?.find(row => sameId(row.id, tmde.id));
                      if (!item) return;
                      const records = associatedTypeBRecords(item, instruments).filter(record => !sameId(record.id, comp.id));
                      persistInlineItemDetail(kind, { ...item, instrument: { ...item.instrument, typeBComponents: records } });
                      setBudgetTmdePicker(null);
                    }}><FontAwesomeIcon icon={faLinkSlash} /></button>}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </>,
      document.body,
    );
  };

  // Live validation of the equation editor's content: hard errors for
  // constructs the engines can't evaluate, warnings for shadowed mathjs
  // symbols and non-differentiable (Monte Carlo-only) equations.
  const equationValidation = useMemo(
    () =>
      isDerived ? validateEquation(testPointData.equationString || "") : null,
    [isDerived, testPointData.equationString],
  );
  const hasEquationText = Boolean(
    stripEquationPrefix(testPointData.equationString || "").trim(),
  );
  const hasUsableEquation =
    isDerived && hasEquationText && equationValidation?.status === "ok";

  const pointEquationArea = (sessionData.measurementAreas || []).find(
      (area) =>
        area.id ===
        resolvePointAreaId(
          testPointData,
          sessionData.uuts || [],
          sessionData.measurementAreas || [],
        ),
    );

  // Save from the library popover itself so the equation name and measurement
  // area are explicit library metadata, not fields attached to the point.
  const handleSaveCurrentEquation = async ({ name, measurementArea } = {}) => {
    if (!onSaveCustomEquation || equationValidation?.status !== "ok") return false;
    const cleanName = String(name || "").trim();
    const cleanArea = String(measurementArea || "").trim();
    if (!cleanName || !cleanArea) return false;

    const mappings = testPointData.variableMappings || {};
    const variables = {};
    equationValidation.variables.forEach((symbol) => {
      variables[symbol] = mappings[symbol] || symbol;
    });
    const selectedArea = (sessionData.measurementAreas || []).find(
      (area) =>
        String(area.name || "").trim().toLowerCase() === cleanArea.toLowerCase(),
    );
    try { await onSaveCustomEquation({
      id:
        typeof crypto !== "undefined" && crypto.randomUUID
          ? crypto.randomUUID()
          : `eq-${Date.now()}`,
      name: cleanName,
      expression: stripEquationPrefix(testPointData.equationString),
      description: `Saved from the measurement equation editor (${cleanArea}).`,
      measurementArea: cleanArea,
      measurementAreaColor: selectedArea?.color || pointEquationArea?.color || "",
      variables,
    });
    return true;
    } catch (error) {
      setNotification({ title: "Save Failed", message: error.message || "Could not save the custom equation." });
      return false;
    }
  };

  const handleDeleteCustomEquation = async (equation) => {
    if (!onDeleteCustomEquation) return;
    try { await onDeleteCustomEquation(equation.id); }
    catch (error) { setNotification({ title: "Delete Failed", message: error.message || "Could not delete the custom equation." }); }
  };

  const hasMeasurementPoint =
    isDerived ||
    (uutNominal &&
      uutNominal.value !== undefined &&
      uutNominal.value !== "" &&
      uutNominal.value !== null);
  const isBackendMappingError =
    calculationError &&
    (calculationError.includes("Variable mappings are missing") ||
      calculationError.includes("Input data missing") ||
      calculationError.includes("Internal error"));
  // Once an equation defines inputs, users can build their budgets before
  // entering nominals. Incomplete calculations retain their source rows.
  const canShowBudgetSection =
    !isDerived ||
    hasUsableEquation;

  // --- Monte Carlo (GUM-S1) propagation mode ---
  // Linear stays the default (workbook parity); the MC path is offered when
  // the Layer-1 nonlinearity detector flags the operating point.
  const nonlinearityWarnings = useMemo(
    () =>
      (calcResults?.calculatedBudgetComponents || [])
        .filter((c) => c.nonlinearityWarning)
        .map((c) => c.nonlinearityWarning),
    [calcResults],
  );

  const nominalPreview = useMemo(
    () => measurementPreview(testPointData, calcResults?.calculatedNominalValue),
    [testPointData.equationString, testPointData.variableNominals,
      testPointData.testPointInfo?.parameter?.unit, calcResults?.calculatedNominalValue],
  );
  const calculatedNominal = nominalPreview.value;
  const targetNominal = parseFloat(uutNominal?.value);

  const getCalculatedStatus = () => {
    if (calculatedNominal == null || !Number.isFinite(calculatedNominal) || !Number.isFinite(targetNominal)) return "neutral";
    if (!nominalPreview.unitsMatch) return "mismatch";
    const diff = Math.abs(calculatedNominal - targetNominal);
    const tolerance = Math.max(Math.abs(targetNominal * 0.0001), 1e-9);
    return diff <= tolerance ? "match" : "mismatch";
  };

  const calcStatus = getCalculatedStatus();

  const calcStatusStyle = {
    match: {
      borderColor: "var(--status-good)",
      backgroundColor: "rgba(76, 175, 80, 0.1)",
      color: "var(--status-good)",
      icon: faCheckCircle,
    },
    mismatch: {
      borderColor: "var(--status-bad)",
      backgroundColor: "rgba(255, 82, 82, 0.1)",
      color: "var(--status-bad)",
      icon: faTimesCircle,
    },
    neutral: {
      borderColor: "var(--border-color)",
      backgroundColor: "transparent",
      color: "var(--text-color-muted)",
      icon: null,
    },
  }[calcStatus];

  const primaryUutId = activePointUutId;
  const primaryUut = (sessionData.uuts || []).find((u) => u.id === primaryUutId);

  const activeResolvedTolerance = useMemo(() => {
    if (!primaryUut || !Object.keys(uutToleranceData || {}).length || uutToleranceData.rangeSelection === "required" || isManualPointTolerance(uutToleranceData)) return uutToleranceData;
    const { activeRange } = resolveUutRange(primaryUut);
    if (!(activeRange && Object.keys(activeRange).length > 0)) {
      return uutToleranceData;
    }
    // Whether the UUT resolution is in the budget is a PER-POINT choice (set from
    // the budget add menu), not a property of the shared range spec. So when the
    // point tolerance is re-derived from the range, keep the point's own flag —
    // otherwise a legacy range-level includeResolutionInBudget (from the old
    // "use resolution" checkbox) would keep re-adding it and removal wouldn't
    // stick.
    return {
      ...activeRange,
      ...(uutToleranceData?.rangeSelection === "explicit" ? { rangeSelection: "explicit" } : {}),
      includeResolutionInBudget:
        uutToleranceData?.includeResolutionInBudget ?? false,
    };
  }, [primaryUut, resolveUutRange, uutToleranceData]);

  // Auto-Save Effect
  useEffect(() => {
    if (activeResolvedTolerance && uutToleranceData) {
      if (specsDiffer(activeResolvedTolerance, uutToleranceData) && onUpdateTestPoint) {
        onUpdateTestPoint({ uutTolerance: activeResolvedTolerance }, { recordUndo: false });
      }
    }
  }, [activeResolvedTolerance, uutToleranceData, onUpdateTestPoint]);

  const equationVariableInputs =
    hasUsableEquation ? (
      <div
        className="panel-table-container measurement-inputs-table-wrap"
        data-scoped-zoom-key="measurement-inputs"
      >
        <table className="instrument-summary-table industry-table measurement-inputs-table">
          <colgroup>
            <col style={{ width: "12%" }} />
            <col style={{ width: "40%" }} />
            <col style={{ width: "48%" }} />
          </colgroup>
          <thead>
            <tr>
              <th>Symbol</th>
              <th>Name</th>
              <th>Nominal</th>
            </tr>
          </thead>
          <tbody>
            {equationDisplayData.variables.map((variable) => (
              <tr key={variable.symbol}>
                <td>
                  <MeasurementInputSymbolCell
                    symbol={variable.symbol}
                    onCommit={(nextSymbol) =>
                      handleVariableSymbolChange(variable.symbol, nextSymbol)
                    }
                  />
                </td>
                <td>
                  <MeasurementInputNameCell
                    symbol={variable.symbol}
                    value={variable.name || ""}
                    onChange={(value) =>
                      handleVariableMappingChange(variable.symbol, value)
                    }
                  />
                </td>
                <td>
                  <MeasurementInputNominalCell
                    symbol={variable.symbol}
                    name={variable.name || ""}
                    value={variable.value ?? ""}
                    unit={variable.unit || ""}
                    onValueChange={(value) =>
                      handleVariableNominalUpdate(
                        variable.symbol,
                        "value",
                        value,
                        variable.name,
                      )
                    }
                    onUnitChange={(unit) =>
                      handleVariableNominalUpdate(
                        variable.symbol,
                        "unit",
                        unit,
                        variable.name,
                      )
                    }
                  />
                </td>
              </tr>
            ))}
          </tbody>
          {calcStatus === "mismatch" && (
            <tfoot>
              <tr className="measurement-inputs-match-status">
                <td colSpan={3} style={{ color: calcStatusStyle.color, backgroundColor: calcStatusStyle.backgroundColor }}>
                  {calcStatusStyle.icon && <FontAwesomeIcon icon={calcStatusStyle.icon} />}{" "}
                  {nominalPreview.unitsMatch ? "Does not match measurement point value" : "Does not match measurement point unit"}
                </td>
              </tr>
            </tfoot>
          )}
        </table>
      </div>
    ) : (
      <div className="measurement-equation-inputs-empty">
        Add variables to the equation to enter nominal values.
      </div>
    );

  return (
    <div className="configuration-panel">
      <div className="detailed-view-section-layout" ref={detailWorkspaceRef}
        data-budget-instrument-specifications-expanded={hasExpandedSpecifications || undefined}>
      <DetailWorkspaceSectionToggle
        label="Instrument Tables"
        collapsed={collapsedDetailSections.has("instruments")}
        onToggle={() => toggleDetailSection("instruments")}
        style={detailSectionStyle("instruments")}
        {...detailSectionDragProps("instruments")}
        className="detail-workspace-section-toggle--instruments"
      />
      <div
        className={`uut-measurement-grid detail-workspace-content detail-workspace-content--uut${
          collapsedDetailSections.has("instruments") ? " is-collapsed" : ""
        }`}
        style={detailSectionStyle("instruments", 1)}
      >
        {/* 1. UUT INFORMATION */}
        <div className="panel-card uut-detail-card">
        <div className="panel-card-header instrument-panel-card-header">
          <div className="panel-card-title">
            <FontAwesomeIcon icon={faMicroscope} />
            <span>{uutTableTitle(sessionData.uuts?.length)}</span>
          </div>
          <div className="panel-card-actions">
            <InstrumentTableViewMenu kind="uut" value={uutView} onChange={changeUutView} />
            {showIrrelevantUutFunctions && (<MeasurementAreaEntry kind="uut" onAdd={handleAddFunction} />)}
          </div>
        </div>
        <InstrumentTableViewport enabled={Boolean(onSessionSave)}>
        <div
          ref={uutTableHeight.containerRef}
          className="panel-table-container instrument-panel-table-container"
          data-tour="uut-table"
          {...libraryInstrumentDropHandlers(latestSessionDataRef, onSessionSave, "uut", sessionData.id === "instrument-library")}
          style={uutTableHeight.containerStyle}
        >
          <table
            onMouseDownCapture={event => { if (event.shiftKey || event.ctrlKey || event.metaKey) event.preventDefault(); }}
            data-selection-mode={lastSelectionTarget === "range" ? "range" : "instrument"}
            className="instrument-summary-table industry-table instrument-equipment-table"
            style={{
              tableLayout: "fixed",
              width: uutTableColumns.tableWidth,
              minWidth: `${uutTableColumns.minimumTableWidth}px`,
            }}
          >
            <InstrumentTableColgroup
              kind="uut"
              customColumns={customColumnsFor("uut")}
              columns={uutTableColumns}
            />
            <InstrumentTableHeader
              kind="uut"
              qualifierNames={sessionData.qualifierColumnNames?.uut || []}
              onRenameQualifier={(index, name) => { const names = [...(sessionData.qualifierColumnNames?.uut || [])]; names[index] = name; onSessionSave({ ...sessionData, qualifierColumnNames: { ...sessionData.qualifierColumnNames, uut: names } }); }}
              customColumns={customColumnsFor("uut")}
              columns={uutTableColumns}
              renderCustomColumnHeader={renderCustomColumnHeader}
              onInsertAfter={uutNamesOnly ? undefined : (columnKey) => requestCustomColumn("uut", columnKey)}
            />
            <tbody>
              {visibleDetailUutRows.length === 0 ? null : (
                visibleDetailUutRows.map((row) => {
                  if (row.type === "function") {
                    return renderFunctionHeaderRow(
                      "uut",
                      row.fn,
                      uutTableColumns.keys.length,
                    );
                  }
                  const uut = row.item;
                  const uutRowKey = row.rowKey ?? uut.id;
                  const uutFnKey = row.functionKey ?? null;
                  if (uutView.simplified && !specificationsExpanded("uut", uut)) return renderSimplifiedInstrument("uut", uut, uutRowKey, uutFnKey);
                  const { ranges, activeIndex, activeRange } =
                    resolveUutRange(uut, uutFnKey);
                  const isPointFunctionRow = pointFunctionMatchesRow(uutFnKey);
                  const isLinked =
                    testPointData.associatedUutIds &&
                    testPointData.associatedUutIds.includes(uut.id) &&
                    isPointFunctionRow;
                  const isActivePointUut = isActivePointUutForFunction(
                    uut,
                    null,
                  );
                  const specRows = getUutSpecRows(activeRange);
                  const rowSpan = !onSessionSave && specRows.length > 0 ? specRows.length : 1;
                  const isSelected = selectedUutIds.includes(uut.id);
                  const showAllRanges = isShowingAllRangesDetail("uut", uutRowKey) || hasBlankRange(ranges) || instrumentUncertaintySources(uut).length > 0;
                  const visibleRangeRows = getVisibleRangeRows(
                    ranges,
                    activeIndex,
                    activeRange,
                    showAllRanges,
                  );

                  // Expanded "view all ranges": one real <tr> per range so the
                  // columns line up (see the Session-Overview panel for rationale).
                  if (showAllRanges || visibleRangeRows.length > 1 || ranges.length === 1) {
                    const n = visibleRangeRows.length;
                    const spanRows = n + instrumentUncertaintySources(uut).length;
                    const activeRangeIndex = localRangeIndices[uutRowKey] ?? activeIndex;
                    return (
                      <React.Fragment key={uutRowKey}>
                        {renderInstrumentDeleteButton("uut", uut, uutFnKey)}
                        {visibleRangeRows.map(({ range, index, key }, i) => {
                          const isActiveRange = isSelected && index === activeRangeIndex;
                          return (
                            <tr
                              key={key}
                              data-range-group={itemStateKey("uut", uutRowKey)}
                              data-selection-key={itemStateKey("uut", uut.id)}
                              data-range-id={String(rangeIdOf(range))}
                              data-range-selected={selectedRangeIds[itemStateKey("uut", uut.id)] ? selectedRangeIds[itemStateKey("uut", uut.id)].some(id => sameId(id, rangeIdOf(range))) : isSelected}
                              onClickCapture={event => { if (event.ctrlKey || event.metaKey || event.shiftKey) { event.preventDefault(); event.stopPropagation(); } }}
                              className={`instrument-function-row inline-range-row${i === 0 ? " inline-range-row--first" : ""}${isSelected ? " instrument-selected" : ""}${isActiveRange ? " is-active-range" : ""}${isSelected && (selectedRangeIds[itemStateKey("uut", uut.id)] || []).some((id) => sameId(id, rangeIdOf(range))) ? " is-selected-range" : ""}${isActivePointUut ? " active-point-uut-row" : ""} `}
                              onContextMenu={(event) =>
                                openInstrumentRowMenu(event, "uut", uut)
                              }
                              onMouseDownCapture={(e) => {
                                if (e.target.closest(".instrument-library-specifications")) return;
                                if (e.target.closest(INLINE_EDITOR_PORTAL_SELECTOR)) return;
                                    selectRangeRowDetail(e, "uut", uut, index, rangeIdOf(range), uutRowKey);
                                // With the in-cell range switcher removed, clicking a
                                // range row is how the active point picks which range
                                // applies to it (mirrors the old switcher's onSelect).
                                if (index !== activeRangeIndex && (!isActivePointUut || !uutToleranceData.rangeSelection)) {
                                  handleRangeChange(uut.id, index, ranges, isActivePointUut);
                                }
                              }}
                              draggable={false}


                              onDragStart={handleDetailInstrumentDragStart(
                                      "uut",
                                      uut,
                                      uutFnKey,
                                    )}
                              onDragEnd={handleDetailInstrumentDragEnd}
                              data-measurement-area={uutFnKey}
                        onDragOverCapture={event => { event.preventDefault(); event.dataTransfer.dropEffect = event.dataTransfer.types?.includes(BUDGET_COMPONENT_MIME) ? "copy" : "move"; }}
                        data-instrument-id={uut.id}
                        onDropCapture={event => { const area = resolveSessionMeasurementAreas(latestSessionDataRef.current).find(area => area.key === uutFnKey); if (area) handleDetailInstrumentDropOnFunction("uut", area, uut.id)(event); }}
                        onPointerDownCapture={event => { if (event.button === 0) instrumentDragSelectionRef.current = selectedInstrumentEntries(latestSessionDataRef.current, selectedUutIds, selectedTmdeIds, "uut", uut, uutFnKey, selectedInstrumentAreasRef.current); }}
                              style={{
                                ...functionBadgeStyle(uutFnKey),
                                cursor: "pointer",
                              }}
                            >
                              {i === 0 && (
                                <td
                                  rowSpan={spanRows}
                                  className={`cell-description has-order-controls${uutView.simplified ? " instrument-library-expanded-description" : ""}`}
                                  style={{
                                    color: isLinked
                                      ? "var(--primary-color)"
                                      : undefined,
                                  }}
                                >
                                  {uutView.simplified && renderSpecificationsButton("uut", uut)}
                                  <InstrumentOrderControls instruments={sessionData.uuts || []} functionKey={uutFnKey}
                                    onMoveUp={() => moveInstrument("uut", uut.id, uutFnKey, -1)}
                                    onMoveDown={() => moveInstrument("uut", uut.id, uutFnKey, 1)}
                                  />
                                  <div className="uut-description-content">
                                    <EditableDescriptionCell
                                      name={getUutDescription(uut)}
                                      nickname={uut.nickname}
                                      make={uut.instrument?.manufacturer}
                                      model={uut.instrument?.model}

                                      currentDefinitionId={uut.instrument?.id || uut.libraryInstrumentId || uut.id}
                                      instruments={instruments}
                                      onPickLibrary={(inst) =>
                                        promptLibraryPick("uut", uut.id, inst)
                                      }
                                      onCommit={(field, value) =>
                                        handleDetailUutDescEdit(uut.id, field, value)
                                      }
                                    />
                                    {isActivePointUut && (
                                      <span
                                        className="active-uut-badge instrument-usage-badge"
                                        style={functionBadgeStyle(uutFnKey)}
                                      >
                                        Active UUT
                                      </span>
                                    )}
                                  </div>
                                </td>
                              )}
                              {renderCustomCellsAfter("uut", uut, "description", 1, visibleRangeRows, i)}
                              {renderRangeRowCellsDetail("uut", uut, range, {
                                includeDistribution: false,
                                stateId: uutRowKey,
                                cols: { range: 1, tol: 2, res: 3 },
                                canDeleteRange: true,
                                rangeIndex: index,
                                totalRanges: n,
                                nextRange: visibleRangeRows[i + 1]?.range || null,
                                renderCustomAfter: (anchorKey) =>
                                  renderCustomCellsAfter("uut", uut, anchorKey, 1, visibleRangeRows, i),
                              })}
                              {i === 0 && (
                                <td
                                  rowSpan={spanRows}
                                  className="cell-sync"
                                  style={{ textAlign: "center" }}
                                >
                                  <div className="instrument-row-tools">
                                    <SyncBadge canDemoteSharedInstruments={canDemoteSharedInstruments} item={uut} onSync={() => handleSyncItem("uut", uut)} onDemote={() => handleDemoteItem("uut", uut)} />
                                  </div>
                                </td>
                              )}
                            </tr>
                          );
                        })}
                        {renderInstrumentSources("uut", uut, { rowKey: uutRowKey, functionKey: uutFnKey, activeRange, isSelected })}
                      </React.Fragment>
                    );
                  }

                  return (
                    <React.Fragment key={uutRowKey}>
                      {renderInstrumentDeleteButton("uut", uut, uutFnKey)}
                      <tr
                        className={`instrument-function-row ${isSelected ? `selected-row selected-instrument-start ${specRows.length <= 1 ? "selected-instrument-end" : ""}` : ""} ${isActivePointUut ? "active-point-uut-row" : ""} `}
                        onContextMenu={(event) =>
                          openInstrumentRowMenu(event, "uut", uut)
                        }
                        data-measurement-area={uutFnKey}
                        onDragOverCapture={event => { event.preventDefault(); event.dataTransfer.dropEffect = event.dataTransfer.types?.includes(BUDGET_COMPONENT_MIME) ? "copy" : "move"; }}
                        data-instrument-id={uut.id}
                        onDropCapture={event => { const area = resolveSessionMeasurementAreas(latestSessionDataRef.current).find(area => area.key === uutFnKey); if (area) handleDetailInstrumentDropOnFunction("uut", area, uut.id)(event); }}
                        onPointerDownCapture={event => { if (event.button === 0) instrumentDragSelectionRef.current = selectedInstrumentEntries(latestSessionDataRef.current, selectedUutIds, selectedTmdeIds, "uut", uut, uutFnKey, selectedInstrumentAreasRef.current); }}
                        style={{
                          ...functionBadgeStyle(uutFnKey),
                          cursor: "pointer",
                          opacity:
                            detailDraggingInstrumentId === uut.id ? 0.4 : undefined,
                        }}
                        onClickCapture={e => { if (isModifiedInstrumentSelection(e)) { handleUutClick(e, uut.id); e.preventDefault(); e.stopPropagation(); } }}
                        onClick={(e) => handleUutClick(e, uut.id)}
                        draggable={false}


                        onDragStart={handleDetailInstrumentDragStart(
                          "uut",
                          uut,
                          uutFnKey,
                        )}
                        onDragEnd={handleDetailInstrumentDragEnd}
                        title="Select instrument"
                      >
                        <td
                          rowSpan={rowSpan}
                          className={`cell-description has-order-controls${uutView.simplified ? " instrument-library-expanded-description" : ""}`}
                          style={{
                            color: isLinked
                              ? "var(--primary-color)"
                              : undefined,
                          }}
                        >
                          {uutView.simplified && renderSpecificationsButton("uut", uut)}
                          <InstrumentOrderControls instruments={sessionData.uuts || []} functionKey={uutFnKey}
                            onMoveUp={() => moveInstrument("uut", uut.id, uutFnKey, -1)}
                            onMoveDown={() => moveInstrument("uut", uut.id, uutFnKey, 1)}
                          />
                          <div className="uut-description-content">
                            {onSessionSave ? (
                              <EditableDescriptionCell
                                name={getUutDescription(uut)}
                                nickname={uut.nickname}
                                make={uut.instrument?.manufacturer}
                                model={uut.instrument?.model}

                                currentDefinitionId={uut.instrument?.id || uut.libraryInstrumentId || uut.id}
                                instruments={instruments}
                                onPickLibrary={(inst) =>
                                  promptLibraryPick("uut", uut.id, inst)
                                }
                                onCommit={(field, value) =>
                                  handleDetailUutDescEdit(uut.id, field, value)
                                }
                              />
                            ) : (
                              <span>{formatInstrumentIdentity(uut)}</span>
                            )}
                            {isActivePointUut && (
                              <span
                                className="active-uut-badge instrument-usage-badge"
                                style={functionBadgeStyle(uutFnKey)}
                              >
                                Active UUT
                              </span>
                            )}
                          </div>
                        </td>
                        {renderCustomCellsAfter("uut", uut, "description", rowSpan, [{ range: activeRange }])}

                        <td
                          data-range-cell="true"
                          rowSpan={rowSpan}
                          className="cell-value"
                          style={{ verticalAlign: "middle" }}
                          onContextMenu={(event) =>
                            openRangeRowMenu(
                              event,
                              "uut",
                              uut,
                              visibleRangeRows[0]?.range,
                              visibleRangeRows[0]?.index ?? activeIndex,
                              ranges.length,
                            )
                          }
                        >
                          <div className="range-collapsed-cell">
                            {visibleRangeRows.map(({ range, index, key }) => (
                              <div
                                className="range-stack-row"
                                key={showAllRanges ? key : `active-${index}`}
                              >
                                <RangeCell
                                  ranges={showAllRanges ? [range] : ranges}
                                  activeIndex={showAllRanges ? 0 : activeIndex}
                                  activeRange={range}
                                  editable={!!onSessionSave}
                                                      onSelect={(idx) =>
                                    handleRangeChange(
                                      uut.id,
                                      idx,
                                      ranges,
                                      isActivePointUut,
                                    )
                                  }
                                  onEditBound={(field, value) =>
                                    handleEditRangeBoundDetail("uut", uut, rangeIdOf(range), field, value)
                                  }
                                  onEditUnit={(value) =>
                                    setRangeUnitDetail("uut", uut, rangeIdOf(range), value)
                                  }
                                  onPatchRange={(patch) =>
                                    patchRangeDetail("uut", uut, rangeIdOf(range), patch)
                                  }
                                  onClearRange={() =>
                                    handleRemoveRangeDetail(
                                      "uut",
                                      uut,
                                      rangeIdOf(range),
                                    )
                                  }
                                  onEnsureInitialRange={() =>
                                    ensureInitialRangeDetail("uut", uut)
                                  }
                                  onOpenTolerance={() =>
                                    openRangeToleranceDetail("uut", uut, range)
                                  }
                                  onAdvanceRange={() => handleAddBlankRangeDetail("uut", uut, rangeIdOf(range), { focusNew: true })}
                                  actionsVisible={lastSelectionTarget === "range" && (selectedRangeIds[itemStateKey("uut", uut.id)] || []).some(id => sameId(id, rangeKey))}
                                  onAddRange={() => handleAddBlankRangeDetail("uut", uut, rangeIdOf(range))}
                                  onRequestEditAfterExpand={() =>
                                    requestRangeEditAfterExpandDetail("uut", uut, range)
                                  }
                                  onExpandAll={() =>
                                    toggleShowAllRangesDetail(
                                      "uut",
                                      uutRowKey,
                                      uut.id,
                                    )
                                  }
                                />
                              </div>
                            ))}
                          </div>
                        </td>
                        {renderCustomCellsAfter("uut", uut, "range", rowSpan, [{ range: activeRange }])}

                        <td
                          className="cell-tolerance"
                          title={!onSessionSave ? specRows[0] : undefined}
                        >
                          <div className={showAllRanges ? "range-stack" : "range-collapsed-cell"}>
                            {visibleRangeRows.map(({ range, key }) => {
                              const rangeKey = rangeIdOf(range);
                              const tolerance =
                                getItemRangeTolerance(uut, rangeKey) ||
                                range ||
                                {};
                              return (
                                <div className="range-stack-row" key={key}>
                                  {onSessionSave ? (
                                    <InlineToleranceCell biasRole="uut"
                                      referencePoint={getInstrumentToleranceNominal("uut", uut, range)}
                                      tolerance={tolerance}
                                      activeRange={range}
                                      editable={!!onSessionSave}
                                      showMeasurementStatus
                                      onEditingChange={(editing) => {
                                        if (!editing) return;
                                        setRangeEditingKeys((previous) => {
                                          const next = new Set(previous);
                                          next.delete(itemStateKey("uut", uutRowKey));
                                          return next;
                                        });
                                        setPendingToleranceRangeKey(
                                          `${itemStateKey("uut", uut.id)}:${rangeKey}`,
                                        );
                                        setExpandedRangeKeys((previous) =>
                                          new Set(previous).add(
                                            itemStateKey("uut", uutRowKey),
                                          ),
                                        );
                                      }}
                                      openRequested={
                                        pendingToleranceRangeKey ===
                                        `${itemStateKey("uut", uut.id)}:${rangeKey}`
                                      }
                                      onOpenRequest={() =>
                                        openRangeToleranceDetail("uut", uut, range)
                                      }
                                      onOpenRequestHandled={() =>
                                        setPendingToleranceRangeKey(null)
                                      }
                                      onCommit={(nextTypeKey, component) =>
                                        setRangeToleranceComponentDetail(
                                          "uut",
                                          uut,
                                          range,
                                          nextTypeKey,
                                          component,
                                        )
                                      }
                                    />
                                  ) : (
                                    getCollapsedSpecRows(tolerance, getInstrumentToleranceNominal("uut", uut, range), range)[0]
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        </td>
                        {renderCustomCellsAfter("uut", uut, "tolerance", rowSpan, [{ range: activeRange }])}
                        <td
                          rowSpan={rowSpan}
                          className="cell-value"
                          title={formatResolutionLabel(activeRange)}
                        >
                          <div className={showAllRanges ? "range-stack" : "range-collapsed-cell"}>
                            {visibleRangeRows.map(({ range, key }) => (
                              <div className="range-stack-row" key={key}>
                                {onSessionSave ? (
                                  <ResolutionCellInput
                                    value={range?.resolution ?? range?.measuringResolution}
                                    unit={range?.resolutionUnit ?? range?.measuringResolutionUnit}
                                    fallbackUnit={range?.unit}
                                    distribution={range?.resolutionDistribution ?? range?.measuringResolutionDistribution}
                                    openRequested={
                                      pendingResolutionRangeKey ===
                                      `${itemStateKey("uut", uut.id)}:${rangeIdOf(range)}`
                                    }
                                    onOpenRequest={() =>
                                      setPendingResolutionRangeKey(
                                        `${itemStateKey("uut", uut.id)}:${rangeIdOf(range)}`,
                                      )
                                    }
                                    onOpenRequestHandled={() =>
                                      setPendingResolutionRangeKey(null)
                                    }
                                    onCommit={(v) =>
                                      setRangeResolutionDetail("uut", uut, rangeIdOf(range), v)
                                    }
                                    onCommitUnit={(value) =>
                                      setRangeResolutionUnitDetail("uut", uut, rangeIdOf(range), value)
                                    }
                                    onCommitDistribution={(value) =>
                                      setRangeResolutionDistributionDetail("uut", uut, rangeIdOf(range), value)
                                    }
                                  />
                                ) : (
                                  formatResolutionLabel(range)
                                )}
                              </div>
                            ))}
                          </div>
                        </td>
                        {renderCustomCellsAfter("uut", uut, "resolution", rowSpan, [{ range: activeRange }])}
                        <td
                          rowSpan={rowSpan}
                          className="cell-sync"
                          style={{ textAlign: "center" }}
                        >
                          <div className="instrument-row-tools">
                            <SyncBadge canDemoteSharedInstruments={canDemoteSharedInstruments} item={uut} onSync={() => handleSyncItem("uut", uut)} onDemote={() => handleDemoteItem("uut", uut)} />
                          </div>
                        </td>
                      </tr>

                      {!onSessionSave && specRows.slice(1).map((specComp, sIdx) => (
                        <tr
                          key={`${uutRowKey}-spec-${sIdx}`}
                          className={`instrument-function-row spec-row ${isSelected ? `selected-spec-row selected-instrument-continuation ${sIdx === specRows.length - 2 ? "selected-instrument-end" : ""}` : ""} ${isActivePointUut ? "active-point-uut-spec-row" : ""} `}
                          data-measurement-area={uutFnKey}
                        onDragOverCapture={event => { event.preventDefault(); event.dataTransfer.dropEffect = event.dataTransfer.types?.includes(BUDGET_COMPONENT_MIME) ? "copy" : "move"; }}
                        data-instrument-id={uut.id}
                        onDropCapture={event => { const area = resolveSessionMeasurementAreas(latestSessionDataRef.current).find(area => area.key === uutFnKey); if (area) handleDetailInstrumentDropOnFunction("uut", area, uut.id)(event); }}
                        onPointerDownCapture={event => { if (event.button === 0) instrumentDragSelectionRef.current = selectedInstrumentEntries(latestSessionDataRef.current, selectedUutIds, selectedTmdeIds, "uut", uut, uutFnKey, selectedInstrumentAreasRef.current); }}
                          style={{
                            ...functionBadgeStyle(uutFnKey),
                            cursor: "pointer",
                          }}
                        >
                          <td
                            className="cell-spec"
                            style={{
                              borderTop: "1px dashed var(--border-color)",
                            }}
                            title={specComp}
                          >
                            {specComp}
                          </td>
                        </tr>
                      ))}
                    </React.Fragment>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
        </InstrumentTableViewport>
        {visibleDetailUutRows.length === 0 && <MeasurementAreaEmptyHint />}
        <InstrumentTableHeightHandle kind="uut" sizing={uutTableHeight} />
        </div>

      </div>

      {/* --- MIDDLE ROW: EQUATION --- */}
      {isDerived && (
        <DetailWorkspaceSectionToggle
          label="Measurement Equation"
          collapsed={collapsedDetailSections.has("equation")}
          onToggle={() => toggleDetailSection("equation")}
          style={detailSectionStyle("equation")}
          {...detailSectionDragProps("equation")}
          className="detail-workspace-section-toggle--equation"
        />
      )}
      {isDerived && <div
        className={`measurement-equation-section detail-workspace-content detail-workspace-content--equation${
          collapsedDetailSections.has("equation") ? " is-collapsed" : ""
        }`}
        style={detailSectionStyle("equation", 1)}
      >
        {isDerived && equationDisplayData && (
          <div className="measurement-equation-layout">
            <div className="measurement-equation-block">
              <div
                ref={equationEditorSurfaceRef}
                className={`measurement-equation-card measurement-equation-zoom-surface ${
                  isEquationEditorOpen || !hasEquationText || equationValidation?.status === "invalid" ? "is-editor-open" : "is-editor-collapsed"
                }${!hasEquationText ? " is-empty" : ""}`}
              >
              <div className="scoped-zoom-content">
              {isEquationEditorOpen || !hasEquationText || equationValidation?.status === "invalid" ? (
                <>
                <div
                  className="measurement-equation-editor-stack"
                  style={{ width: "min(100%, 42ch)" }}
                >
                  <div className="add-point-equation-input measurement-equation-input-row">
                    <div className="measurement-equation-editor">
                      <input
                        ref={equationInputRef}
                        type="text"
                        className="measurement-equation-input"
                        placeholder="Set measurement equation"
                        aria-label="Measurement equation"
                        onFocus={() => setIsEquationEditorOpen(true)}
                        value={equationDraft}
                        onChange={(e) => changeEquationDraft(e.target.value)}
                        onBlur={(event) => {
                          if (event.relatedTarget?.closest?.(".measurement-equation-actions, .add-point-symbol-popover")) return;
                          commitEquationDraft();
                        }}
                        onKeyDown={(event) => {
                          if (event.key === "Enter") {
                            event.preventDefault();
                            commitEquationDraft();
                            setIsEquationEditorOpen(false);
                            setIsSymbolMenuOpen(false);
                            setIsLibraryOpen(false);
                          }
                        }}
                      />
                      <div className="measurement-equation-actions">
                        <button
                          type="button"
                          className="add-point-fx-button"
                          title="Insert function or symbol"
                          ref={symbolButtonRef}
                          aria-haspopup="dialog"
                          aria-expanded={isSymbolMenuOpen}
                          onClick={handleSymbolMenuToggle}
                        >
                          f(x)
                        </button>
                        <button
                          type="button"
                          className="add-point-fx-button is-library"
                          title="Insert a common metrology equation"
                          ref={libraryButtonRef}
                          aria-haspopup="dialog"
                          aria-expanded={isLibraryOpen}
                          onClick={handleLibraryMenuToggle}
                        >
                          <FontAwesomeIcon icon={faBookOpen} />
                          Library
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              {symbolMenu}
              {isLibraryOpen &&
                ReactDOM.createPortal(
                  <div
                    className="add-point-symbol-popover"
                    ref={libraryMenuRef}
                    style={{
                      ...libraryMenuPosition,
                      overflowY: "auto",
                    }}
                  >
                    <EquationLibraryMenu
                      onSelect={handleLibrarySelect}
                      customEquations={customEquations}
                      onLoad={onLoadCustomEquations}
                      loadState={customEquationsLoadState}
                      onDeleteCustom={
                        onDeleteCustomEquation
                          ? handleDeleteCustomEquation
                          : undefined
                      }
                      onSaveCurrent={
                        onSaveCustomEquation
                          ? handleSaveCurrentEquation
                          : undefined
                      }
                      canSaveCurrent={equationValidation?.status === "ok"}
                      saveDisabledReason={
                        equationValidation?.status === "empty"
                          ? "Enter an equation in the editor first"
                          : equationValidation?.error || ""
                      }
                      measurementAreas={sessionData.measurementAreas || []}
                      defaultMeasurementArea={pointEquationArea?.name || ""}
                    />
                  </div>,
                  document.body,
                )}
                </>
              ) : (
                <button
                  type="button"
                  className="measurement-equation-preview measurement-equation-preview-trigger"
                  onClick={(event) => {
                    event.stopPropagation();
                    event.nativeEvent?.stopImmediatePropagation?.();
                    openEquationEditor();
                  }}
                  onKeyDown={handleEquationPreviewKeyDown}
                  aria-expanded={false}
                  aria-label="Edit measurement equation"
                  title="Edit measurement equation"
                >
                  {equationPreview.status === "ok" ? (
                    <span
                      className="measurement-equation-preview-markup"
                      dangerouslySetInnerHTML={{
                        __html: equationPreview.markup,
                      }}
                    />
                  ) : (
                    <span className="measurement-equation-preview-empty">
                      {equationPreview.status === "empty"
                        ? "Set measurement equation"
                        : testPointData.equationString}
                    </span>
                  )}
                </button>
              )}

              {equationValidation &&
                (equationValidation.status === "invalid" ||
                  equationValidation.warnings.length > 0) && (
                <div
                  className="measurement-equation-validation"
                  role="status"
                  style={{ marginTop: "6px", fontSize: "0.84rem" }}
                >
                  {equationValidation.status === "invalid" ? (
                    <span style={{ color: "var(--status-bad, #dc2626)" }}>
                      <FontAwesomeIcon icon={faExclamationTriangle} />{" "}
                      {equationValidation.error}
                    </span>
                  ) : (
                    equationValidation.warnings.map((warning, idx) => (
                      <span
                        key={idx}
                        style={{ display: "block", color: "#b45309" }}
                      >
                        <FontAwesomeIcon icon={faExclamationTriangle} />{" "}
                        {warning}
                      </span>
                    ))
                  )}
                </div>
              )}
              </div>
            </div>

          </div>
          {hasUsableEquation && (
          <div className="measurement-equation-input-panel panel-card">
            <div className="panel-card-header">
              <div className="panel-card-title">
                <FontAwesomeIcon icon={faFlask} />
                <span>Measurement Inputs</span>
              </div>
            </div>
            <div className="measurement-equation-inputs-card">
                {equationVariableInputs}
                {Number.isFinite(calculatedNominal) && (
                  <div
                    className="measurement-equation-status"
                    style={{ color: calcStatusStyle.color }}
                  >
                    <div className="measurement-equation-status-main">
                      {calcStatusStyle.icon && <FontAwesomeIcon icon={calcStatusStyle.icon} />}
                      <span>
                        Calculated:{" "}
                        <strong>
                          {groupDigits(formatNominal(calculatedNominal))} {nominalPreview.unitsMatch ? getUnitDisplayLabel(uutNominal?.unit || "") : ""}
                        </strong>
                      </span>
                    </div>
                    <div className="measurement-equation-status-target">
                      Target {Number.isFinite(targetNominal) ? groupDigits(formatNominal(targetNominal)) : "Not Set"} {getUnitDisplayLabel(uutNominal?.unit || "")}
                    </div>
                  </div>
                )}
            </div>
          </div>
          )}
        </div>
        )}

      </div>}

      {/* --- BOTTOM ROW: TMDEs (Kept as is) --- */}
      <div
        className={`measurement-tmde-section detail-workspace-content detail-workspace-content--tmde${
          collapsedDetailSections.has("instruments") ? " is-collapsed" : ""
        }`}
        style={detailSectionStyle("instruments", 2)}
      >
        <div className="panel-card">
          <div className="panel-card-header instrument-panel-card-header">
            <div className="panel-card-title">
              <FontAwesomeIcon icon={faTools} />
              <span>Test, Measurement, and Diagnostic Equipment</span>
            </div>
            <div className="panel-card-actions">
              <InstrumentTableViewMenu kind="tmde" value={tmdeView} onChange={changeTmdeView} />
              {showIrrelevantTmdeFunctions && (<MeasurementAreaEntry kind="tmde" onAdd={handleAddFunction} />)}
            </div>
          </div>

          <InstrumentTableViewport enabled={Boolean(onSessionSave)}>
          <div
            ref={tmdeTableHeight.containerRef}
            className="panel-table-container instrument-panel-table-container"
            data-tour="tmde-table"
          {...libraryInstrumentDropHandlers(latestSessionDataRef, onSessionSave, "tmde", sessionData.id === "instrument-library")}
            style={tmdeTableHeight.containerStyle}
          >
            <table
              onMouseDownCapture={event => { if (event.shiftKey || event.ctrlKey || event.metaKey) event.preventDefault(); }}
              data-selection-mode={lastSelectionTarget === "range" ? "range" : "instrument"}
            className="instrument-summary-table industry-table equipment-detail-table instrument-equipment-table"
              style={{
                tableLayout: "fixed",
                width: tmdeTableColumns.tableWidth,
                minWidth: `${tmdeTableColumns.minimumTableWidth}px`,
              }}
            >
              <InstrumentTableColgroup
                kind="tmde"
                customColumns={customColumnsFor("tmde")}
                columns={tmdeTableColumns}
              />
              <InstrumentTableHeader
                kind="tmde"
                qualifierNames={sessionData.qualifierColumnNames?.tmde || []}
              onRenameQualifier={(index, name) => { const names = [...(sessionData.qualifierColumnNames?.tmde || [])]; names[index] = name; onSessionSave({ ...sessionData, qualifierColumnNames: { ...sessionData.qualifierColumnNames, tmde: names } }); }}
              customColumns={customColumnsFor("tmde")}
                columns={tmdeTableColumns}
                renderCustomColumnHeader={renderCustomColumnHeader}
                onInsertAfter={tmdeNamesOnly ? undefined : (columnKey) => requestCustomColumn("tmde", columnKey)}
              />
              <tbody>
                {visibleDetailTmdeRows.length === 0 ? null : (
                  visibleDetailTmdeRows.map((row) => {
                    if (row.type === "function") {
                      return renderFunctionHeaderRow(
                        "tmde",
                        row.fn,
                      tmdeTableColumns.keys.length,
                      );
                    }
                    const masterTmde = row.item;
                    const tmdeRowKey = row.rowKey ?? masterTmde.id;
                    const tmdeFnKey = row.functionKey ?? null;
                  if (tmdeView.simplified && !specificationsExpanded("tmde", masterTmde)) return renderSimplifiedInstrument("tmde", masterTmde, tmdeRowKey, tmdeFnKey);
                    // Check selection state
                    const isSelectedRow = selectedTmdeIds.includes(
                      masterTmde.id,
                    );

                    const activeInstances = tmdeTolerancesData.filter(
                      (t) => tmdeInstanceMatchesMaster(t, masterTmde),
                    );
                    const budgetUsageCount = getTmdeBudgetUsageCount(masterTmde);
                    const displayInstance = activeInstances[0] || masterTmde;
                    const rowsToRender =
                      activeInstances.length > 0 ? [displayInstance] : [masterTmde];

                    return rowsToRender.map((tmdeInstance, idx) => {
                      const isChecked = activeInstances.includes(tmdeInstance);
                      const rangeStateKey = isChecked
                        ? tmdeInstance.id
                        : tmdeRowKey;
                      // const referencePoint = tmdeInstance.measurementPoint || { value: '', unit: '' }; // Removed unused reference

                      const linkedReaderResolution = (testPointData?.components || []).find(component =>
                        component.y5020Resolution && String(component.tmdeBudgetSourceId) === String(masterTmde.id));
                      const readerResolution = linkedReaderResolution
                        ? resolveY5020Resolution(linkedReaderResolution, sessionData, uutNominal) : null;
                      // The voltage reader contributes through an explicit
                      // AC/DC sensitivity, not a direct-current TMDE instance.
                      // Show its actual contributing range without adding a
                      // second, dimensionally incompatible budget source.
                      const savedTolerance = isChecked ? tmdeInstance : readerResolution ? {
                        rangeId: readerResolution.tmdeBudgetRangeId,
                        functionId: readerResolution.tmdeBudgetFunctionId,
                      } : null;
                      // Pass the point's nominal so an unassigned TMDE defaults to
                      // a range that actually covers this measurement point
                      // (resolveUutRangeHelper Priority C) instead of range 0.
                      const resolution = resolveUutRangeHelper(
                        masterTmde,
                        {
                          [masterTmde.id]:
                            tmdeRangeIndices[rangeStateKey] ??
                            tmdeRangeIndices[tmdeRowKey],
                        },
                        savedTolerance,
                        isDerived ? null : uutNominal,
                        null,
                      );
                      const { ranges, activeIndex, activeRange } = resolution;

                      const effectiveTolerance = activeRange;
                      const specRows = getSpecRows(effectiveTolerance);
                      const rowSpan = !onSessionSave && specRows.length > 0 ? specRows.length : 1;
                      const showAllRanges = isShowingAllRangesDetail(
                        "tmde",
                        tmdeRowKey,
                      ) || hasBlankRange(ranges) || instrumentUncertaintySources(masterTmde).length > 0;
                      const visibleRangeRows = getVisibleRangeRows(
                        ranges,
                        activeIndex,
                        activeRange,
                        showAllRanges,
                      );

                      const safeDescription =
                        masterTmde.nickname ||
                        masterTmde.description ||
                        masterTmde.name ||
                        (masterTmde.instrument
                          ? `${masterTmde.instrument.manufacturer} ${masterTmde.instrument.model}`
                          : "Unknown TMDE");

                      // Expanded "view all ranges": one real <tr> per range.
                      // Description and sync span the group via rowSpan on the
                      // first range row.
                      if (showAllRanges || visibleRangeRows.length > 1 || ranges.length === 1) {
                        const n = visibleRangeRows.length;
                        const sources = instrumentUncertaintySources(masterTmde);
                    const spanRows = n + sources.length;
                        const activeRangeIndex =
                          tmdeRangeIndices[rangeStateKey] ?? activeIndex;
                        return (
                          <React.Fragment key={`${tmdeRowKey}-${idx}`}>
                            {renderInstrumentDeleteButton("tmde", masterTmde, tmdeFnKey)}
                            {visibleRangeRows.map(({ range, index, key }, i) => {
                              const isActiveRange = isSelectedRow && index === activeRangeIndex;
                              return (
                                <tr
                                  key={key}
                                  data-range-group={itemStateKey("tmde", tmdeRowKey)}
                              data-selection-key={itemStateKey("tmde", masterTmde.id)}
                              data-range-id={String(rangeIdOf(range))}
                              data-range-selected={selectedRangeIds[itemStateKey("tmde", masterTmde.id)] ? selectedRangeIds[itemStateKey("tmde", masterTmde.id)].some(id => sameId(id, rangeIdOf(range))) : isSelectedRow}
                              onClickCapture={event => { if (event.ctrlKey || event.metaKey || event.shiftKey) { event.preventDefault(); event.stopPropagation(); } }}
                                  className={`instrument-function-row tmde-row inline-range-row${i === 0 ? " inline-range-row--first" : ""}${isSelectedRow ? " instrument-selected" : ""}${isActiveRange ? " is-active-range" : ""}${isSelectedRow && (selectedRangeIds[itemStateKey("tmde", masterTmde.id)] || []).some((id) => sameId(id, rangeIdOf(range))) ? " is-selected-range" : ""} `}
                                  onContextMenu={(event) =>
                                    openInstrumentRowMenu(event, "tmde", masterTmde)
                                  }
                                  onMouseDownCapture={(e) => {
                                    if (e.target.closest(".instrument-library-specifications")) return;
                                    if (e.target.closest(INLINE_EDITOR_PORTAL_SELECTOR)) return;
                                    selectRangeRowDetail(e, "tmde", masterTmde, index, rangeIdOf(range), tmdeRowKey);
                                    // Range switcher removed: activating a range row
                                    // is now how a TMDE's applied range is chosen for
                                    // this point (mirrors the old switcher's onSelect).
                                    if (index !== activeRangeIndex) {
                                      handleTmdeRangeChange(
                                        masterTmde,
                                        index,
                                        ranges,
                                        isChecked ? tmdeInstance : null,
                                      );
                                    }
                                  }}
                                  draggable={false}


                                  onDragStart={handleDetailInstrumentDragStart(
                                          "tmde",
                                          masterTmde,
                                          tmdeFnKey,
                                        )}
                                  onDragEnd={handleDetailInstrumentDragEnd}
                                  data-measurement-area={tmdeFnKey}
                        onDragOverCapture={event => { event.preventDefault(); event.dataTransfer.dropEffect = event.dataTransfer.types?.includes(BUDGET_COMPONENT_MIME) ? "copy" : "move"; }}
                        data-instrument-id={masterTmde.id}
                        onDropCapture={event => { const area = resolveSessionMeasurementAreas(latestSessionDataRef.current).find(area => area.key === tmdeFnKey); if (area) handleDetailInstrumentDropOnFunction("tmde", area, masterTmde.id)(event); }}
                        onPointerDownCapture={event => { if (event.button === 0) instrumentDragSelectionRef.current = selectedInstrumentEntries(latestSessionDataRef.current, selectedUutIds, selectedTmdeIds, "tmde", masterTmde, tmdeFnKey, selectedInstrumentAreasRef.current); }}
                                  style={{
                                    ...functionBadgeStyle(tmdeFnKey),
                                    opacity: isSelectedRow ? 1 : 0.85,
                                    cursor: "pointer",
                                  }}
                                >
                                  {i === 0 && (
                                    <td
                                      rowSpan={spanRows}
                                      className={`cell-description has-order-controls${tmdeView.simplified ? " instrument-library-expanded-description" : ""}`}
                                    >
                                      {tmdeView.simplified && renderSpecificationsButton("tmde", masterTmde)}
                                      <InstrumentOrderControls instruments={sessionData.tmdes || []} functionKey={tmdeFnKey}
                                        onMoveUp={() => moveInstrument("tmde", masterTmde.id, tmdeFnKey, -1)}
                                        onMoveDown={() => moveInstrument("tmde", masterTmde.id, tmdeFnKey, 1)}
                                      />
                                      <div className="uut-description-content">
                                        <EditableDescriptionCell
                                          name={masterTmde.name}
                                          nickname={masterTmde.nickname}
                                          make={masterTmde.instrument?.manufacturer}
                                          model={masterTmde.instrument?.model}

                                          currentDefinitionId={masterTmde.instrument?.id || masterTmde.libraryInstrumentId || masterTmde.id}
                                          instruments={instruments}
                                          onPickLibrary={(inst) =>
                                            promptLibraryPick("tmde", masterTmde.id, inst)
                                          }
                                          onCommit={(field, value) =>
                                            handleDetailTmdeDescEdit(masterTmde.id, field, value)
                                          }
                                        />
                                        {budgetUsageCount > 0 && (
                                          <span
                                            className="instrument-usage-badge"
                                            style={functionBadgeStyle(tmdeFnKey)}
                                          >
                                            In Budget{budgetUsageCount > 1 ? ` ×${budgetUsageCount}` : ""}
                                          </span>
                                        )}
                                      </div>
                                    </td>
                                  )}
                                  {renderCustomCellsAfter("tmde", masterTmde, "description", 1, visibleRangeRows, i)}
                                  {renderRangeRowCellsDetail("tmde", masterTmde, range, {
                                    includeDistribution: true,
                                    stateId: tmdeRowKey,
                                    cols: { range: 1, tol: 2, res: 4 },
                                    canDeleteRange: true,
                                    rangeIndex: index,
                                    totalRanges: n,
                                    nextRange: visibleRangeRows[i + 1]?.range || null,
                                    renderCustomAfter: (anchorKey) =>
                                      renderCustomCellsAfter("tmde", masterTmde, anchorKey, 1, visibleRangeRows, i),
                                  })}
                                  {i === 0 && (
                                    <td
                                      rowSpan={spanRows}
                                      className="cell-sync"
                                      style={{ textAlign: "center" }}
                                    >
                                      <div className="instrument-row-tools">
                                        <SyncBadge canDemoteSharedInstruments={canDemoteSharedInstruments}
                                          item={masterTmde}
                                          onSync={() => handleSyncItem("tmde", masterTmde)} onDemote={() => handleDemoteItem("tmde", masterTmde)}
                                        />
                                      </div>
                                    </td>
                                  )}
                                </tr>
                              );
                            })}
                          {renderInstrumentSources("tmde", masterTmde, { rowKey: tmdeRowKey, functionKey: tmdeFnKey, activeRange, isSelected: isSelectedRow })}
                      </React.Fragment>
                        );
                      }

                      return (
                        <React.Fragment key={`${tmdeRowKey}-${idx}`}>
                          {renderInstrumentDeleteButton("tmde", masterTmde, tmdeFnKey)}
                          <tr
                            className={`instrument-function-row tmde-row ${isSelectedRow ? `selected-row selected-instrument-start ${specRows.length <= 1 ? "selected-instrument-end" : ""}` : ""} `}
                            onContextMenu={(event) =>
                              openInstrumentRowMenu(event, "tmde", masterTmde)
                            }
                            data-measurement-area={tmdeFnKey}
                        onDragOverCapture={event => { event.preventDefault(); event.dataTransfer.dropEffect = event.dataTransfer.types?.includes(BUDGET_COMPONENT_MIME) ? "copy" : "move"; }}
                        data-instrument-id={masterTmde.id}
                        onDropCapture={event => { const area = resolveSessionMeasurementAreas(latestSessionDataRef.current).find(area => area.key === tmdeFnKey); if (area) handleDetailInstrumentDropOnFunction("tmde", area, masterTmde.id)(event); }}
                        onPointerDownCapture={event => { if (event.button === 0) instrumentDragSelectionRef.current = selectedInstrumentEntries(latestSessionDataRef.current, selectedUutIds, selectedTmdeIds, "tmde", masterTmde, tmdeFnKey, selectedInstrumentAreasRef.current); }}
                            style={{
                              ...functionBadgeStyle(tmdeFnKey),
                              opacity: isSelectedRow ? 1 : 0.85,
                              cursor: "pointer",
                            }}
                            onClickCapture={e => { if (isModifiedInstrumentSelection(e)) { handleTmdeClick(e, masterTmde.id); e.preventDefault(); e.stopPropagation(); } }}
                        onClick={(e) => handleTmdeClick(e, masterTmde.id)}
                            draggable={false}


                            onDragStart={handleDetailInstrumentDragStart(
                              "tmde",
                              masterTmde,
                              tmdeFnKey,
                            )}
                            onDragEnd={handleDetailInstrumentDragEnd}
                            title="Select instrument"
                          >
                            <td
                              rowSpan={rowSpan}
                              className={`cell-description has-order-controls${tmdeView.simplified ? " instrument-library-expanded-description" : ""}`}
                            >
                              {tmdeView.simplified && renderSpecificationsButton("tmde", masterTmde)}
                              <InstrumentOrderControls instruments={sessionData.tmdes || []} functionKey={tmdeFnKey}
                                onMoveUp={() => moveInstrument("tmde", masterTmde.id, tmdeFnKey, -1)}
                                onMoveDown={() => moveInstrument("tmde", masterTmde.id, tmdeFnKey, 1)}
                              />
                              <div className="uut-description-content">
                                {onSessionSave ? (
                                  <EditableDescriptionCell
                                    name={masterTmde.name}
                                    nickname={masterTmde.nickname}
                                    make={masterTmde.instrument?.manufacturer}
                                    model={masterTmde.instrument?.model}

                                    currentDefinitionId={masterTmde.instrument?.id || masterTmde.libraryInstrumentId || masterTmde.id}
                                    instruments={instruments}
                                    onPickLibrary={(inst) =>
                                      promptLibraryPick("tmde", masterTmde.id, inst)
                                    }
                                    onCommit={(field, value) =>
                                      handleDetailTmdeDescEdit(
                                        masterTmde.id,
                                        field,
                                        value,
                                      )
                                    }
                                  />
                                ) : (
                                  <div style={{ fontWeight: 600, color: "var(--text-color)" }}>
                                    {safeDescription}
                                  </div>
                                )}
                                {budgetUsageCount > 0 && (
                                  <span
                                    className="instrument-usage-badge"
                                    style={functionBadgeStyle(tmdeFnKey)}
                                  >
                                    In Budget{budgetUsageCount > 1 ? ` ×${budgetUsageCount}` : ""}
                                  </span>
                                )}
                              </div>
                            </td>
                            {renderCustomCellsAfter(
                              "tmde",
                              masterTmde,
                              "description",
                              rowSpan, [{ range: activeRange }],
                            )}

                            <td
                              data-range-cell="true"
                              rowSpan={rowSpan}
                              className="cell-value"
                              style={{ verticalAlign: "middle" }}
                              onContextMenu={(event) =>
                                openRangeRowMenu(
                                  event,
                                  "tmde",
                                  masterTmde,
                                  visibleRangeRows[0]?.range,
                                  visibleRangeRows[0]?.index ?? activeIndex,
                                  ranges.length,
                                )
                              }
                            >
                              <div className="range-collapsed-cell">
                                {visibleRangeRows.map(({ range, index, key }) => {
                                  const rangeKey = rangeIdOf(range);
                                  return (
                                    <div
                                    className="range-stack-row"
                                    key={showAllRanges ? key : `active-${index}`}
                                  >
                                    <RangeCell
                                      ranges={showAllRanges ? [range] : ranges}
                                      activeIndex={showAllRanges ? 0 : activeIndex}
                                      activeRange={range}
                                      editable={!!onSessionSave}
                                                              onSelect={(idx) =>
                                        handleTmdeRangeChange(
                                          masterTmde,
                                          idx,
                                          ranges,
                                          isChecked ? tmdeInstance : null,
                                        )
                                      }
                                      onEditBound={(field, value) =>
                                        handleEditRangeBoundDetail(
                                          "tmde",
                                          masterTmde,
                                          rangeKey,
                                          field,
                                          value,
                                        )
                                      }
                                      onEditUnit={(value) =>
                                        setRangeUnitDetail(
                                          "tmde",
                                          masterTmde,
                                          rangeKey,
                                          value,
                                        )
                                      }
                                      onPatchRange={(patch) =>
                                        patchRangeDetail(
                                          "tmde",
                                          masterTmde,
                                          rangeKey,
                                          patch,
                                        )
                                      }
                                      onClearRange={() =>
                                        handleRemoveRangeDetail(
                                          "tmde",
                                          masterTmde,
                                          rangeKey,
                                        )
                                      }
                                      onEnsureInitialRange={() =>
                                        ensureInitialRangeDetail("tmde", masterTmde)
                                      }
                                      onOpenTolerance={() =>
                                        openRangeToleranceDetail("tmde", masterTmde, range)
                                      }
                                      onAdvanceRange={() => handleAddBlankRangeDetail("tmde", masterTmde, rangeIdOf(range), { focusNew: true })}
                                  actionsVisible={lastSelectionTarget === "range" && (selectedRangeIds[itemStateKey("tmde", masterTmde.id)] || []).some(id => sameId(id, rangeKey))}
                                  onAddRange={() => handleAddBlankRangeDetail("tmde", masterTmde, rangeIdOf(range))}
                                      onRequestEditAfterExpand={() =>
                                        requestRangeEditAfterExpandDetail(
                                          "tmde",
                                          masterTmde,
                                          range,
                                        )
                                      }
                                      onExpandAll={() =>
                                        toggleShowAllRangesDetail(
                                          "tmde",
                                          tmdeRowKey,
                                          masterTmde.id,
                                        )
                                      }
                                    />
                                    </div>
                                  );
                                })}
                              </div>
                            </td>
                            {renderCustomCellsAfter("tmde", masterTmde, "range", rowSpan, [{ range: activeRange }], [{ range: activeRange }])}

                            <td
                              className="cell-tolerance"
                              title={!onSessionSave ? specRows[0] : undefined}
                            >
                              <div className={showAllRanges ? "range-stack" : "range-collapsed-cell"}>
                                {visibleRangeRows.map(({ range, key }) => {
                                  const rangeKey = rangeIdOf(range);
                                  const tolerance =
                                    getItemRangeTolerance(
                                      masterTmde,
                                      rangeKey,
                                    ) ||
                                    range ||
                                    {};
                                  return (
                                    <div className="range-stack-row" key={key}>
                                      {onSessionSave ? (
                                        <InlineToleranceCell biasRole="tmde"
                                          onAddSecondary={type => addInstrumentSource(masterTmde, type, range)}
                                          referencePoint={getInstrumentToleranceNominal("tmde", masterTmde, range)}
                                          tolerance={tolerance}
                                          activeRange={range}
                                          editable={!!onSessionSave}
                                          onEditingChange={(editing) => {
                                            if (!editing) return;
                                            setRangeEditingKeys((previous) => {
                                              const next = new Set(previous);
                                              next.delete(
                                                itemStateKey("tmde", tmdeRowKey),
                                              );
                                              return next;
                                            });
                                            setPendingToleranceRangeKey(
                                              `${itemStateKey("tmde", masterTmde.id)}:${rangeKey}`,
                                            );
                                            setExpandedRangeKeys((previous) =>
                                              new Set(previous).add(
                                                itemStateKey("tmde", tmdeRowKey),
                                              ),
                                            );
                                          }}
                                          openRequested={
                                            pendingToleranceRangeKey ===
                                            `${itemStateKey("tmde", masterTmde.id)}:${rangeKey}`
                                          }
                                          onOpenRequest={() =>
                                            openRangeToleranceDetail(
                                              "tmde",
                                              masterTmde,
                                              range,
                                            )
                                          }
                                          onOpenRequestHandled={() =>
                                            setPendingToleranceRangeKey(null)
                                          }
                                          onCommit={(nextTypeKey, component) =>
                                            setRangeToleranceComponentDetail(
                                              "tmde",
                                              masterTmde,
                                              range,
                                              nextTypeKey,
                                              component,
                                            )
                                          }
                                        />
                                      ) : (
                                        getCollapsedSpecRows(tolerance, getInstrumentToleranceNominal("tmde", masterTmde, range), range)[0]
                                      )}
                                    </div>
                                  );
                                })}
                              </div>
                            </td>
                            {renderCustomCellsAfter(
                              "tmde",
                              masterTmde,
                              "tolerance",
                              rowSpan, [{ range: activeRange }],
                            )}

                            <td
                              rowSpan={rowSpan}
                              className="cell-distribution"
                              title="Spec band distribution"
                              style={{ verticalAlign: "middle" }}
                            >
                              <div className={showAllRanges ? "range-stack" : "range-collapsed-cell"}>
                                {visibleRangeRows.map(({ range, key }) => {
                                  const rangeKey = rangeIdOf(range);
                                  const tolerance =
                                    getItemRangeTolerance(masterTmde, rangeKey) || range;
                                  return (
                                    <div className="range-stack-row" key={key}>
                                      <InlineDistributionCell
                                        divisor={getBandDistDivisor(tolerance)}
                                        editable={!!onSessionSave}
                                        onChange={(value) =>
                                          setRangeBandDistributionDetail(
                                            "tmde",
                                            masterTmde,
                                            rangeKey,
                                            value,
                                          )
                                        }
                                      />
                                    </div>
                                  );
                                })}
                              </div>
                            </td>
                            {renderCustomCellsAfter(
                              "tmde",
                              masterTmde,
                              "distribution",
                              rowSpan, [{ range: activeRange }],
                            )}

                            <td
                              rowSpan={rowSpan}
                              className="cell-value"
                              title={formatResolutionLabel(activeRange)}
                            >
                              <div className={showAllRanges ? "range-stack" : "range-collapsed-cell"}>
                                {visibleRangeRows.map(({ range, key }) => {
                                  const rangeKey = rangeIdOf(range);
                                  return (
                                    <div className="range-stack-row" key={key}>
                                    {onSessionSave ? (
                                      <ResolutionCellInput
                                        value={
                                          range?.resolution ??
                                          range?.measuringResolution
                                        }
                                        unit={
                                          range?.resolutionUnit ??
                                          range?.measuringResolutionUnit
                                        }
                                        fallbackUnit={range?.unit}
                                        distribution={
                                          range?.resolutionDistribution ??
                                          range?.measuringResolutionDistribution
                                        }
                                        openRequested={
                                          pendingResolutionRangeKey ===
                                          `${itemStateKey("tmde", masterTmde.id)}:${rangeKey}`
                                        }
                                        onOpenRequest={() =>
                                          setPendingResolutionRangeKey(
                                            `${itemStateKey("tmde", masterTmde.id)}:${rangeKey}`,
                                          )
                                        }
                                        onOpenRequestHandled={() =>
                                          setPendingResolutionRangeKey(null)
                                        }
                                        onCommit={(v) =>
                                          setRangeResolutionDetail(
                                            "tmde",
                                            masterTmde,
                                            rangeKey,
                                            v,
                                          )
                                        }
                                        onCommitUnit={(value) =>
                                          setRangeResolutionUnitDetail(
                                            "tmde",
                                            masterTmde,
                                            rangeKey,
                                            value,
                                          )
                                        }
                                        onCommitDistribution={(value) =>
                                          setRangeResolutionDistributionDetail(
                                            "tmde",
                                            masterTmde,
                                            rangeKey,
                                            value,
                                          )
                                        }
                                      />
                                    ) : (
                                      formatResolutionLabel(range)
                                    )}
                                    </div>
                                  );
                                })}
                              </div>
                            </td>
                            {renderCustomCellsAfter(
                              "tmde",
                              masterTmde,
                              "resolution",
                              rowSpan, [{ range: activeRange }],
                            )}
                            <td
                              rowSpan={rowSpan}
                              className="cell-sync"
                              style={{ textAlign: "center" }}
                            >
                              <div className="instrument-row-tools">
                                <SyncBadge canDemoteSharedInstruments={canDemoteSharedInstruments} item={masterTmde} onSync={() => handleSyncItem("tmde", masterTmde)} onDemote={() => handleDemoteItem("tmde", masterTmde)} />
                              </div>
                            </td>
                          </tr>

                          {!onSessionSave && specRows.slice(1).map((specComp, sIdx) => (
                            <tr
                              key={`${tmdeRowKey}-${idx}-spec-${sIdx}`}
                              className={`instrument-function-row spec-row ${isSelectedRow ? `selected-spec-row selected-instrument-continuation ${sIdx === specRows.length - 2 ? "selected-instrument-end" : ""}` : ""} `}
                              style={functionBadgeStyle(tmdeFnKey)}
                            >
                              <td
                                className=""
                                style={{
                                  borderTop: "1px dashed var(--border-color)",
                                }}
                                title={specComp}
                              >
                                {specComp}
                              </td>
                            </tr>
                          ))}
                        </React.Fragment>
                      );
                    });
                  })
                )}
              </tbody>
            </table>
          </div>
          </InstrumentTableViewport>
          {visibleDetailTmdeRows.length === 0 && <MeasurementAreaEmptyHint />}
          <InstrumentTableHeightHandle kind="tmde" sizing={tmdeTableHeight} />
        </div>
      </div>

      {canShowBudgetSection && (
      <>
      <DetailWorkspaceSectionToggle
        label="Budget Tables"
        collapsed={collapsedDetailSections.has("budget")}
        onToggle={() => toggleDetailSection("budget")}
        style={detailSectionStyle("budget")}
        {...detailSectionDragProps("budget")}
        className="detail-workspace-section-toggle--budget"
      />
      <div
        className={`measurement-budget-section detail-workspace-content detail-workspace-content--budget${
          collapsedDetailSections.has("budget") ? " is-collapsed" : ""
        }`}
        style={detailSectionStyle("budget", 1)}
      >
      <LegacyPointBiasNotice point={testPointData} session={sessionData}
        netBiasEditable={false}
        calculatedAverage={calcResults?.calculatedNominalValue}
        onChange={onUpdateTestPoint} />
      {calculationError && hasMeasurementPoint && (
          <div className="form-section-warning">
            <p>Calculation Error: {calculationError}</p>
          </div>
        )}
          <>
            <UncertaintyBudgetTable
              measurementAreaColor={resolveSessionMeasurementAreas(sessionData).find(area =>
                area.key === measurementAreaKeyOf(testPointData)
              )?.color}
              budgetInstruments={budgetInstruments}
              budgetUut={(sessionData.uuts || []).find(uut => String(uut.id) === String(testPointData.activeUutId || testPointData.associatedUutIds?.[0]))}
              components={calcResults?.calculatedBudgetComponents || []}
              onRemove={onRemoveComponent}
              onComponentUpdate={handleComponentUpdate}
              onMoveComponent={moveBudgetComponent}
              componentOrder={testPointData.budgetComponentOrder || []}
              ToleranceEditorComponent={InlineToleranceCell}
              UnitSelectComponent={UnitSelect}
              newDynamicComponentId={newDynamicComponentId}
              onDynamicEditorOpened={onDynamicEditorOpened}
              applyToleranceChange={applyToleranceCaseChange}
              formatToleranceSummary={getSpecRows}
              qualifierColumnNames={sessionData.qualifierColumnNames?.tmde || []}
              formatRangeDetail={(range, point, names) => formatRangeToleranceDetail(range, point, names)}
              calcResults={calcResults}
              referencePoint={uutNominal}
              uncertaintyConfidence={getPointRequirements(testPointData, sessionData).uncertaintyConfidence}
              onRowContextMenu={onBudgetRowContextMenu}
              equationString={testPointData.equationString}
              measurementType={testPointData.measurementType}
              riskResults={riskResults}
              riskRequirements={getPointRequirements(testPointData, sessionData)}
              budgetPropagationMethod={
                isDerived &&
                testPointData.budgetPropagationMethod === "montecarlo"
                  ? "montecarlo"
                  : isDerived
                    ? "equation"
                    : "linear"
              }
              monteCarloTrials={testPointData.monteCarloTrials || 10000}
              onPropagationMethodChange={(method) =>
                onUpdateTestPoint({
                  budgetPropagationMethod: method,
                  ...(method === "montecarlo" && !testPointData.monteCarloTrials
                    ? { monteCarloTrials: 10000 }
                    : {}),
                  propagationMode: "linear",
                  mcSummary: null,
                  risk8MonteCarloResult: null,
                })
              }
              onMonteCarloTrialsChange={(trials) =>
                onUpdateTestPoint({ monteCarloTrials: trials })
              }
              onShowDerivedBreakdown={onShowDerivedBreakdown}
              isDerivedBreakdownOpen={isDerivedBreakdownOpen}
              isCorrelationOpen={isCorrelationOpen}
              onShowRiskBreakdown={onShowRiskBreakdown}
              showContribution={showContribution}
              setShowContribution={setShowContribution}
              hasTmde={tmdeTolerancesData.length > 0}
              onAddManualComponent={onAddManualComponent}
              onAddTmdeToBudget={openBudgetTmdePicker}
              openBudgetScope={budgetTmdePicker?.mode === "add" ? budgetTmdePicker.scope : null}
              onEdit={onEditManualComponent}
              onOpenRepeatability={onOpenRepeatability}
              onOpenCorrelation={onOpenCorrelation}
              setNotification={setNotification}
              onBudgetSettingsChange={onUpdateTestPoint}
              uncertaintyDisplayMode={testPointData.testPointInfo?.uncertaintyDisplayMode || 'auto'}
              onUncertaintyDisplayModeChange={uncertaintyDisplayMode => onUpdateTestPoint({
                testPointInfo: { ...testPointData.testPointInfo, uncertaintyDisplayMode },
              })}
              useEffectiveDofByGroup={
                testPointData.useEffectiveDofByGroup || {}
              }
              rangeWarningsByGroup={budgetRangeWarningsByGroup}
              propagationWarnings={isDerived && testPointData.budgetPropagationMethod !== "montecarlo" ? nonlinearityWarnings : []}
            />
          </>
      </div>
      </>
      )}
      {showRiskDistributions && <>
      <DetailWorkspaceSectionToggle
        label="Risk Distributions"
        collapsed={collapsedDetailSections.has("risk-distributions")}
        onToggle={() => toggleDetailSection("risk-distributions")}
        style={detailSectionStyle("risk-distributions")}
        {...detailSectionDragProps("risk-distributions")}
      />
      <div
        ref={riskDistributionsRef}
        className={`detail-workspace-content detail-workspace-content--risk-distributions${collapsedDetailSections.has("risk-distributions") ? " is-collapsed" : ""}`}
        style={detailSectionStyle("risk-distributions", 1)}
      >
        <PointRiskVisualizer key={testPointData.id} riskResults={riskResults} nominal={uutNominal} />
      </div>
      </>}
      </div>
      {renderBudgetTmdePicker()}
      <InstrumentTypeBDialog target={typeBEditor} session={sessionData} library={instruments} onSave={persistInlineItemDetail} onClose={() => setTypeBEditor(null)} />
      <ContextMenu menu={rowMenu} coordinateSpace="viewport" onClose={() => setRowMenu(null)} />
    </div>
  );
}

const UncertaintyPanel = (props) => {
  const {
    testPointData,
    sessionData,
    onDefineTestPoint,
    onDeleteTestPoint,
    onSaveTestPoint,
  } = props;
  const viewMode = testPointData.viewMode || "point";
  // Most callers provide App-owned state so it survives the keyed analysis
  // remount that occurs when changing measurement points/views. Keep a local
  // fallback for isolated embeds and component tests.
  const [localCollapsedFunctionKeys, setLocalCollapsedFunctionKeys] = useState(
    () => new Set(),
  );
  const collapsedFunctionKeys =
    props.collapsedFunctionKeys instanceof Set
      ? props.collapsedFunctionKeys
      : localCollapsedFunctionKeys;
  const setCollapsedFunctionKeys =
    props.setCollapsedFunctionKeys || setLocalCollapsedFunctionKeys;

  if (viewMode !== "point") {
    return (
      <SummaryDashboard
        canDemoteSharedInstruments={props.canDemoteSharedInstruments}
        libraryMode={props.libraryMode}
        libraryReviewMode={props.libraryReviewMode}
        libraryRenderColumnHeader={props.libraryRenderColumnHeader}
        libraryRenderNotes={props.libraryRenderNotes}
        libraryEmptyMessage={props.libraryEmptyMessage}
        libraryToolbar={props.libraryToolbar}
        onReviewSubmission={props.onReviewSubmission}
        libraryRenderSpecifications={props.libraryRenderSpecifications}
        libraryVisibleIds={props.libraryVisibleIds}
        libraryExpandedIds={props.libraryExpandedIds}
        libraryActiveId={props.libraryActiveId}
        onLibraryExpand={props.onLibraryExpand}
        onLibraryDragStart={props.libraryReviewMode ? undefined : props.onLibraryDragStart}
        viewMode={viewMode}
        contextId={testPointData.id}
        rangeData={testPointData.rangeData}
        uutId={testPointData.uutId}
        sessionData={sessionData}
        onDefineTestPoint={onDefineTestPoint}
        onDeleteTestPoint={onDeleteTestPoint}
        onSaveTestPoint={onSaveTestPoint}
        onEditSession={props.handleOpenSessionEditor}
        selectedPointIds={props.selectedTablePointIds || []}
        setSelectedPointIds={props.setSelectedTablePointIds || (() => {})}
        // Global UUT Selection for Sidebar Quick Add
        currentUutSelection={props.currentUutSelection}
        setCurrentUutSelection={props.setCurrentUutSelection}
        currentTmdeSelection={props.currentTmdeSelection}
        setCurrentTmdeSelection={props.setCurrentTmdeSelection}
        // Navigation Handlers
        onSelectUut={props.onSelectUut}
        onSelectTestPoint={props.onSelectTestPoint}
        // New Actions Passed Down
        onDeleteUut={props.onDeleteUut}
        onDeleteTmdeDefinition={props.libraryReviewMode ? undefined : props.onDeleteTmdeDefinition}
        onSessionSave={props.libraryReviewMode ? undefined : props.onSessionSave}
        instruments={props.instruments || []}
        onDeleteLibraryInstrument={props.libraryReviewMode ? undefined : props.onDeleteLibraryInstrument}
        onSaveInstrument={props.libraryReviewMode ? undefined : props.onSaveInstrument}
        onInstrumentSynced={props.onInstrumentSynced}
        showToast={props.showToast}
        setNotification={props.setNotification}
        collapsedFunctionKeys={collapsedFunctionKeys}
        setCollapsedFunctionKeys={setCollapsedFunctionKeys}
        keyboardShortcutsEnabled={props.libraryReviewMode ? false : props.keyboardShortcutsEnabled}
        onInstrumentSelection={props.onInstrumentSelection}
      />
    );
  }

  return (
    <DetailedView
      {...props}
      onDeleteUut={props.onDeleteUut}
      onDeleteTmdeDefinition={props.onDeleteTmdeDefinition}
      collapsedFunctionKeys={collapsedFunctionKeys}
      setCollapsedFunctionKeys={setCollapsedFunctionKeys}
    />
  );
};

export default UncertaintyPanel;
