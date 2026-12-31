import { formatSignificant, groupDigits } from "./utils/digitGrouping";
import { userStorageKey } from "./utils/deviceKey";
import SymbolButton from "./components/common/SymbolButton";
import PointRangeSelect from "./components/common/PointRangeSelect";
import PointQualifierSelect from "./components/common/PointQualifierSelect";
import { formatPointQualifierSelection, getPointQualifierChoices } from "./utils/pointQualifierSelection";
import { pointsToAssign, shareRangeChoice } from "./utils/pointSelectionAssignment";
import { choosePointRange, getPointUutRanges, resolvePointRange, isManualPointTolerance, samePointRangeInputs } from "./utils/pointUutRange";
import { createRiskEvaluationCache } from "./utils/riskEvaluationCache";
import { createIndependentPointCache } from "./utils/independentPointCache";
import { createPerSessionCache } from "./utils/perSessionCache";
import { instrumentForRole } from './utils/acShuntInstrumentRole';
import InstrumentLibraryModal from "./features/instruments/components/InstrumentLibraryModal";
import { buildSidebarCellGroups } from "./utils/sidebarCellGroups";
import { updatePointRowHover } from "./utils/pointRowHover";
import afterRowCommit from "./utils/afterRowCommit";
import SessionLoadWarning from "./components/common/SessionLoadWarning";
import memoizedPointRow from "./components/common/memoizedPointRow";
import { newMeasurementAreaColor } from "./utils/measurementAreaGrouping";
import { measurementAreaAccent, measurementAreaNameColor } from "./utils/measurementAreaColors";
import MeasurementAreaEmptyHint from "./components/common/MeasurementAreaEmptyHint";
import { UnitSelect, getCollapsedSpecRows, formatRangeToleranceDetail } from "./features/analysis/components/UncertaintyPanel";
import { getTmdePointColumns, isTmdePointColumn, availableTmdePointColumns, getPointTmdeSpecifications } from "./utils/pointTmdeColumns";
import { getUutBiasDefault, getPointBiasSources } from "./utils/measurementBias";
import useSidebarAutoWidths from "./hooks/useSidebarAutoWidths";
import { useSessionDefinitions, useStableChoices } from "./hooks/useStableRowInputs";
import usePageExitRecovery from "./hooks/usePageExitRecovery";
import useWorkspaceScrollRecovery from "./hooks/useWorkspaceScrollRecovery";
import { scrollPointViewport } from "./utils/pointViewportScroll";
import { readEditorDraft, saveEditorDraft, clearEditorDraft } from "./utils/editorRecovery";
import { claimWorkspaceClipboard, ownsWorkspaceClipboard, WORKSPACE_CLIPBOARD_EVENT } from "./utils/workspaceClipboard";
import { normalizeSizingPreferences, physicalScopedZoom } from "./utils/scopedZoom";
import useSelectInputText from "./hooks/useSelectInputText";
import useCommaNumberInput from "./hooks/useCommaNumberInput";
import usePointBreakdownCursor from "./hooks/usePointBreakdownCursor";
import { historyShortcut } from "./utils/historyShortcut";
import PointSelectionOutline from "./components/common/PointSelectionOutline";
import PointNumericInput from "./components/common/PointNumericInput";
import PointRequirementCell from "./components/common/PointRequirementCell";
import { commitFocusedPointField, isPointEditorPress } from "./utils/pointEditorHandoff";
import { POINT_REQUIREMENT_FIELDS, requirementColumn, getPointRequirements } from "./utils/pointRequirements";
import { claimWorkspaceSelection, WORKSPACE_SELECTION_EVENT } from "./utils/workspaceSelection";
import { rawDecimal, exposeDecimalOnHover } from "./utils/rawDecimal";
import ToolbarLayoutIcon from "../../shared/ToolbarLayoutIcon";
import { validateEquation } from "./utils/equationValidation";
import { validateBudgetEquation, clearDynamicComponentResults } from "./utils/dynamicBudgetComponents";
import { decisionRiskColor } from "./utils/decisionRiskStatus";
import UiSettings, { isUiScaleLocked } from "../../shared/UiSettings";
import { formatPointLimit, pointDisplayResolution } from "./utils/pointLimitDisplay";
import { BLANK, blankText } from "./utils/blankValue";
import PointColumnMenu from "./components/common/PointColumnMenu";
import { computePointTmdeLimits } from "./utils/pointTmdeLimits";
import { useConfirmRecordDeletes } from "./contexts/RecordDeletePolicy";
import { SessionUnitsProvider } from "./context/SessionUnitsContext";
import { faCircleInfo, faPenToSquare, faRotate } from "@fortawesome/free-solid-svg-icons";
import { getMeasurementAreaUnits } from "./utils/pointUnits";
import { useWorkbenchIssues } from "../../shared/WorkbenchIssuesContext";
/**
 * src/App.jsx
 */
import { formatInstrumentIdentity, instrumentDeleteTarget } from "./utils/instrumentIdentity";
import React, {
  useState,
  useMemo,
  useEffect,
  useLayoutEffect,
  useCallback,
  useRef,
  lazy,
  Suspense,
} from "react";
import { v4 as uuidv4 } from "uuid";

// --- Components ---
import Analysis from "./features/analysis/Analysis";
import NotificationModal from "./components/modals/NotificationModal";
import TestPointDetailView from "./features/testPoints/components/TestPointDetailView";
import ToleranceToolModal from "./features/testPoints/components/ToleranceToolModal";
// OverviewModal Removed
import ContextMenu from "./components/common/ContextMenu";
import FullBreakdownModal from "./features/analysis/components/BreakdownModals/FullBreakdownModal";
import TestPointInfoModal from "./features/testPoints/components/TestPointInfoModal";
import UniversalInstrumentModal from "./features/instruments/components/UniversalInstrumentModal";
import UnresolvedToleranceModal from "./features/testPoints/components/UnresolvedToleranceModal";
import BugReportModal from "./components/modals/BugReportModal";
import { getPointDiagnosticEntries } from "./utils/pointDiagnostics";
import GuidedTutorial from "./components/tutorial/GuidedTutorial";
import MeasurementAreaPopover from "./components/common/MeasurementAreaPopover";
import SidebarColumnPopover from "./components/common/SidebarColumnPopover";
import InlineMenuSelect from "./components/common/InlineMenuSelect";
import SessionExportButton from "./components/common/SessionExportButton";
import { isFirepitHosted } from "../../standalone/sharepoint/spContext";

// --- Brand emblem (shared 3D medallion recipe) ---
import HeaderEmblem from "./components/HeaderEmblem";

// --- Floating Tools ---
import UnitConverter from "./components/tools/UnitConverter";
const ReverseTraceabilityTool = lazy(
  () => import("./components/tools/ReverseTraceabilityTool"),
);

// --- Workbench shared layers (theme + toast live at the shell root) ---
import { useTheme } from "../../shared/ThemeContext";
import { useNotifications } from "../../shared/NotificationContext";

// --- Utils & Hooks ---
import useSessionManager from "./hooks/useSessionManager";
import useInstrumentReviewAccess from "./hooks/useInstrumentReviewAccess";
import usePointerResize from "./hooks/usePointerResize";
import { TableSizeHistoryContext, TABLE_SIZE_RESET_EVENT } from "./hooks/useTableSizeHistory";
import { preserveTableTextSelection } from "./utils/tableTextSelection";
import "./App.css";

import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import {
  faExclamationTriangle,
  faPlus,
  faTools,
  faTrashAlt,
  faBug,
  faQuestionCircle,
  faLayerGroup,
  faBookOpen,
  faHistory,
  faRightLeft,
  faFolderOpen,
  faCopy,
  faCut,
  faPaste,
  faChevronDown,
  faChevronRight,
  faExpandArrowsAlt,
  faCompressArrowsAlt,
  faCog,
  faMoon,
  faSun,
} from "@fortawesome/free-solid-svg-icons";

import ThemeContext from "./context/ThemeContext";

import {
  getToleranceErrorSummary,
  getAbsoluteLimits,
  getTmdeAbsoluteLimits,
  getTmdeAbsoluteLimitEntries,
  getUnitDisplayLabel,
} from "./utils/uncertaintyMath";
import {
  getInstrumentRangeRows,
  resolveInstrumentSelection,
} from "./utils/instrumentFunctionSelection";
import { mergeSessionInstrumentEdit } from "./utils/sessionInstrumentEdit";
import { rebindTmdeInstancesToMaster } from "./utils/tmdeReconcile";
import {
  recalculatePointUncertaintyFields,
} from "./utils/riskCompute";
import {
  associateUutWithPoint,
  resolvePointAreaId,
} from "./utils/areaWorkspace";
import {
  MITIGATION_INPUT_FIELDS,
  RISK_INPUT_FIELDS,
} from "./constants/constants";
import {
  getRemainingCutPoints,
  hasDerivedNominalMismatch,
  pointHomeInSession,
  preparePointForPaste,
} from "./utils/pointClipboard";
import {
  getSidebarPointRange,
  getVisibleSidebarPointOrder,
  pointToShow,
} from "./utils/sidebarPointSelection";
import {
  makeMeasurementAreaKey,
  setMeasurementAreaColor,
  renameMeasurementArea,
  getMeasurementAreaDependencies,
  getMeasurementAreaDeletionConfirmationMessage,
  deleteMeasurementArea,
  measurementAreaKeyOf,
  measurementAreaLabelOf,
  resolveSessionMeasurementAreas,
  instrumentMeasurementAreas,
} from "./utils/measurementAreaGrouping";
import {
  instrumentFunctions,
  makeFunctionKey,
} from "./utils/functionGrouping";
import { formatRangeLabel } from "./utils/rangeFormatting";
import {
  formatSidebarUncertainty,
  formatSidebarUncertaintyFull,
} from "./utils/sidebarUncertainty";
import { ZOOM_TOAST_EVENT } from "../../shared/ZoomToast";

// Synthetic ids for the top-level "Unassigned Points" bucket (points whose
// owning UUT no longer exists), modeled as a pseudo function/UUT so every
// consumer can treat the sidebar uniformly.
const UNASSIGNED_FUNCTION_ID = "__unassigned_function__";
const UNASSIGNED_UUT_ID = "__unassigned_uut__";
// Keep the sidebar table compact and deterministic. The surrounding scroller
// handles genuinely wide column sets; flexible `1fr` tracks made short values
// appear detached from their headers and changed spacing with viewport width.
const SIDEBAR_UNCERTAINTY_COLUMN = "110px";

const DEFAULT_FUNCTION_POINT_SETTINGS = Object.freeze({
  mode: "direct",
  reuseEquation: false,
  reuseBudget: false,
});

const clonePointSettingValue = (value) => {
  if (Array.isArray(value)) return value.map(clonePointSettingValue);
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value).map(([key, nested]) => [
        key,
        clonePointSettingValue(nested),
      ]),
    );
  }
  return value;
};

const POINT_BUDGET_FIELDS = [
  // Copy the system-bias MODEL (source keys/overrides or manual net), never its
  // evaluated total. Destination nominals drive percentages and sensitivities.
  // uutBias is intentionally absent: the destination UUT owns that property.
  "measurementBias",
  "components",
  "tmdeTolerances",
  "inputCorrelations",
  "coverageFactorMode",
  "coverageFactorOverride",
  "budgetPropagationMethod",
  "monteCarloTrials",
  "useEffectiveDofByGroup",
];

const POINT_DERIVED_BUDGET_FIELDS = [
  // A derived point's equation is part of the budget definition. Copy its
  // expression and input metadata with the component rows so the pasted
  // budget can be evaluated immediately.
  "equationString",
  "outputQuantityName",
  "variableMappings",
  "variableNominals",
];

export const copyPointBudget = (point = {}) => {
  const fields = [...POINT_BUDGET_FIELDS];
  if (
    point.measurementType === "derived" ||
    String(point.equationString || "").trim()
  ) {
    fields.push(...POINT_DERIVED_BUDGET_FIELDS);
  }
  return Object.fromEntries(
    fields.filter((field) =>
      Object.prototype.hasOwnProperty.call(point, field),
    ).map((field) => [field, clonePointSettingValue(point[field])]),
  );
};

export const pastePointBudget = (point = {}, budget = {}) => {
  const next = { ...point };
  POINT_BUDGET_FIELDS.forEach((field) => {
    if (Object.prototype.hasOwnProperty.call(budget, field)) {
      next[field] = clonePointSettingValue(budget[field]);
    } else {
      delete next[field];
    }
  });
  POINT_DERIVED_BUDGET_FIELDS.forEach((field) => {
    // A direct-source budget must not erase an existing derived equation.
    // Equation metadata is only replaced when it was explicitly copied.
    if (Object.prototype.hasOwnProperty.call(budget, field)) {
      next[field] = clonePointSettingValue(budget[field]);
    }
  });
  // A budget brings its equation and shared sources, but existing destination
  // nominals belong to that point. Match by variable name when symbols differ.
  if (point.measurementType === "derived" && budget.variableMappings) {
    const nominals = { ...(next.variableNominals || {}) };
    for (const [symbol, name] of Object.entries(budget.variableMappings)) {
      const destinationSymbol = Object.keys(point.variableMappings || {}).find(key =>
        name ? point.variableMappings[key] === name : key === symbol);
      if (destinationSymbol && point.variableNominals?.[destinationSymbol]) {
        nominals[symbol] = clonePointSettingValue(point.variableNominals[destinationSymbol]);
      }
    }
    next.variableNominals = nominals;
  }
  if (next.components) next.components = next.components.map(clearDynamicComponentResults);
  return next;
};

const normalizedGroupedCellValue = (value) => {
  if (value === undefined || value === null) return "";
  return String(value).trim();
};

export const formatPointQualifier = formatPointQualifierSelection;

export const getConsecutiveSidebarCellGroup = (
  points = [],
  index,
  valueForPoint,
  groupEmpty = false,
) => {
  const value = normalizedGroupedCellValue(valueForPoint(points[index]));
  if (!groupEmpty && value === "") {
    return { isStart: true, isEnd: true, span: 1, pointIds: [points[index].id] };
  }
  let start = index;
  let end = index;
  while (
    start > 0 &&
    normalizedGroupedCellValue(valueForPoint(points[start - 1])) === value
  ) {
    start -= 1;
  }
  while (
    end + 1 < points.length &&
    normalizedGroupedCellValue(valueForPoint(points[end + 1])) === value
  ) {
    end += 1;
  }
  return {
    isStart: start === index,
    isEnd: end === index,
    span: end - start + 1,
    pointIds: points.slice(start, end + 1).map((point) => point.id),
  };
};

// While one member of a merged Section/Qualifier run is being edited, treat
// that point as its own temporary value. This removes the old spanning label
// from behind the editor and leaves the points on either side grouped exactly
// as they will be after the edited value is saved.
export const getConsecutiveSidebarCellGroupDuringEdit = (
  points = [],
  index,
  valueForPoint,
  field,
  pendingEdit,
) =>
  getConsecutiveSidebarCellGroup(points, index, (candidate) => {
    const isEditedMember =
      pendingEdit?.field === field &&
      String(pendingEdit?.pointId ?? "") === String(candidate?.id ?? "");
    return isEditedMember
      ? `\u0000sidebar-edit-member:${field}:${candidate?.id}`
      : valueForPoint(candidate);
  });

const getFunctionPointSettings = (sessionData, functionId) => {
  const stored = (sessionData?.measurementAreaGroups || []).find(
    (group) =>
      makeFunctionKey(group.name) === functionId && group.kind !== "tmde",
  )?.pointCreationSettings;
  return {
    ...DEFAULT_FUNCTION_POINT_SETTINGS,
    ...(stored || {}),
    mode: stored?.mode === "derived" ? "derived" : "direct",
  };
};

// Matches the DOM order of the fixed cells in SidebarPointItem.
const SIDEBAR_ROW_COLUMNS = [
  "uut", "section", "value", "qualifier", "tolerance",
  "lowLimit", "highLimit", "standardUncertainty", "measurementUncertainty",
  "tmdeLow", "tmdeHigh", "uutBias", "tmdeBias", "tur", "tar",
  "observedReop", "pfa", "pfr", "maxReop", "trueReop",
  "gbMult", "gbLow", "gbHigh", "gbPfa", "gbPfr", "gbCalInt", "gbMeasRel",
  "noGbPfa", "noGbPfr", "noGbCalInt", "noGbMeasRel",
  ...POINT_REQUIREMENT_FIELDS.map(requirementColumn),
];

const INITIAL_SIDEBAR_COLUMNS = [
  "section", "uut", "value", "lowLimit", "highLimit",
  "measurementUncertainty", "tur", "pfa", "pfr", "gbMult", "gbLow", "gbHigh",
  "gbPfa", "gbPfr", "gbCalInt", "noGbCalInt", "noGbMeasRel",
];
export const DEFAULT_SIDEBAR_COLUMN_ORDER = [...INITIAL_SIDEBAR_COLUMNS,
  ...SIDEBAR_ROW_COLUMNS.filter(key => !INITIAL_SIDEBAR_COLUMNS.includes(key)),
];

const SIDEBAR_COLUMN_TRACKS = {
  uut: "minmax(200px, 1.35fr)",
  section: "50px",
  value: "80px",
  qualifier: "80px",
  tolerance: "minmax(80px, 1fr)",
  lowLimit: "minmax(82px, 0.8fr)",
  highLimit: "minmax(82px, 0.8fr)",
  standardUncertainty: SIDEBAR_UNCERTAINTY_COLUMN,
  measurementUncertainty: SIDEBAR_UNCERTAINTY_COLUMN,
  tmdeLow: "minmax(90px, 1fr)",
  tmdeHigh: "minmax(90px, 1fr)",
  uutBias: "100px",
  tmdeBias: "100px",
  tur: "55px",
  tar: "55px",
  observedReop: "78px",
  pfa: "55px",
  pfr: "55px",
  maxReop: "70px",
  trueReop: "70px",
  gbMult: "60px",
  gbLow: "minmax(60px, 0.8fr)",
  gbHigh: "minmax(60px, 0.8fr)",
  gbPfa: "60px",
  gbPfr: "60px",
  gbCalInt: "84px",
  gbMeasRel: "98px",
  noGbPfa: "64px",
  noGbPfr: "64px",
  noGbCalInt: "90px",
  noGbMeasRel: "102px",
};

const SIDEBAR_COLUMN_LABELS = {
  uut: "UUT",
  section: "Section",
  value: "Value",
  qualifier: "Qualifier",
  tolerance: "Tolerance (±)",
  lowLimit: "UUT Low Limit",
  highLimit: "UUT High Limit",
  standardUncertainty: "Comb. Uncertainty",
  measurementUncertainty: "Exp. Uncertainty",
  tmdeLow: "TMDE Low Limit",
  tmdeHigh: "TMDE High Limit",
  uutBias: "UUT Bias",
  tmdeBias: "TMDE Bias",
  tur: "TUR",
  tar: "TAR",
  observedReop: "REOP @ test pt TUR",
  pfa: "PFA",
  pfr: "PFR",
  maxReop: "Max REOP",
  trueReop: "R_meas",
  gbMult: "GB Mult",
  gbLow: "GB Lower Limit",
  gbHigh: "GB Upper Limit",
  gbPfa: "PFA with GB",
  gbPfr: "PFR with GB",
  gbCalInt: "Cal Int with GB",
  gbMeasRel: "Targeted REOP w/ GB",
  noGbPfa: "PFA w/o GB",
  noGbPfr: "PFR w/o GB",
  noGbCalInt: "Cal Int w/o GB",
  noGbMeasRel: "Targeted REOP w/o GB",
};

POINT_REQUIREMENT_FIELDS.forEach(field => { SIDEBAR_COLUMN_TRACKS[requirementColumn(field)] = "110px"; SIDEBAR_COLUMN_LABELS[requirementColumn(field)] = field.sidebarLabel; });

export const normalizeSidebarColumnOrder = (order) => {
  const valid = new Set(DEFAULT_SIDEBAR_COLUMN_ORDER);
  const normalized = [];
  (Array.isArray(order) ? order : []).forEach((key) => {
    if ((valid.has(key) || isTmdePointColumn(key)) && !normalized.includes(key)) normalized.push(key);
  });
  DEFAULT_SIDEBAR_COLUMN_ORDER.forEach((key) => {
    if (!normalized.includes(key)) normalized.push(key);
  });
  return normalized;
};

// Point diagnostics now belong to Value. Keep them accessible when restoring
// an older layout that showed Info but hid Value, and retire the empty track.
const normalizeSidebarColumns = ({ warningIcons, ...columns } = {}) =>
  warningIcons && !columns.value ? { ...columns, value: true } : columns;

export const getSessionPointColumns = (session, defaults = {}, preferences = {}) => {
  const isAcShunt = session?.testPoints?.some(point => point.testPointInfo?.acShuntSource);
  const order = normalizeSidebarColumnOrder(defaults.order);
  if (isAcShunt) {
    order.splice(order.indexOf('qualifier'), 1);
    order.splice(order.indexOf('value') + 1, 0, 'qualifier');
  }
  const tmdeColumns = getTmdePointColumns(session?.tmdes);
  const previous = { ...defaults.columns, ...preferences.sidebarColumns };
  const migrateLimits = previous.tmdeLow || previous.tmdeHigh;
  return {
    columns: { ...DEFAULT_SIDEBAR_COLUMNS, ...normalizeSidebarColumns(defaults.columns),
      ...Object.fromEntries(tmdeColumns.filter(column => column.kind === "limits").map(column => [column.key, Boolean(previous[column.key] ?? migrateLimits)])),
      ...(isAcShunt ? { section: false, value: true, qualifier: true } : {}),
      ...normalizeSidebarColumns(preferences.sidebarColumns), tmdeLow: false, tmdeHigh: false },
    order: normalizeSidebarColumnOrder([...(preferences.sidebarColumnOrder || order), ...tmdeColumns.map(column => column.key)]),
  };
};

const getVisibleSidebarColumnOrder = (visibleColumns, columnOrder) => {
  const columns = normalizeSidebarColumns(visibleColumns);
  return normalizeSidebarColumnOrder([...(columnOrder || []), ...Object.keys(columns)])
    .filter(key => Boolean(columns[key]));
};

// A column the user has dragged is pinned to that exact width; everything else
// keeps its default track sizing.
export const SIDEBAR_COLUMN_MIN_WIDTH = 44;
const SIDEBAR_COLUMN_MIN_WIDTHS = {};

export const getSidebarColumnMinWidth = (key) =>
  SIDEBAR_COLUMN_MIN_WIDTHS[key] || SIDEBAR_COLUMN_MIN_WIDTH;

export const getSidebarRiskColumnWidths = (columnWidths = {}) => columnWidths;

export const getSidebarGridTemplate = (
  visibleColumns,
  valueColumnWidth = "80px",
  columnWidths = {},
  columnOrder = DEFAULT_SIDEBAR_COLUMN_ORDER,
  fillWidth = false,
  authoredWidths = null,
) => {
  const tracks = {
    ...SIDEBAR_COLUMN_TRACKS,
    value: valueColumnWidth,
  };
  const visible = getVisibleSidebarColumnOrder(visibleColumns, columnOrder);
  const hasAutomaticColumn = visible.some(key => !(Number(authoredWidths?.[key]) > 0));
  const parts = visible.map((key, index) => {
    const custom = Number(columnWidths?.[key]);
    const track = Number.isFinite(custom) && custom > 0
      ? `${Math.max(getSidebarColumnMinWidth(key), Math.round(custom))}px`
      : tracks[key] || "minmax(160px, 1fr)";
    if (authoredWidths !== null) {
      // Split and auto-fit views use only the measured content width. Explicit
      // full-width mode can distribute spare space to unpinned columns.
      if (!fillWidth) return custom > 0 ? track : `${getSidebarColumnMinWidth(key)}px`;
      // Content-sized columns share spare space in proportion to their widths.
      // Manual widths stay fixed; if every column is pinned, the final column
      // keeps its authored minimum and extends to the viewport's right edge.
      if (Number(authoredWidths[key]) > 0 && (hasAutomaticColumn || index !== visible.length - 1)) return track;
      const minimum = track.startsWith("minmax(") ? track.slice(7, track.indexOf(",")) : track;
      return `minmax(${minimum}, ${parseFloat(minimum) || 1}fr)`;
    }
    return fillWidth ? (key === "value" ? `minmax(${track}, 1fr)` : "minmax(0, 1fr)") : track;
  });

  if (parts.length === 0) return "1fr";
  return parts.join(" ");
};



const SCOPED_ZOOM_SURFACE_SELECTOR = [
  ".app-chrome-zoom-surface",
  ".sidebar-session-info-zoom-surface",
  ".measurement-points-zoom-surface",
  ".measurement-equation-zoom-surface",
  ".budget-results-zoom-surface",
  ".budget-decision-zoom-surface",
  ".panel-table-container",
  ".instrument-table-container",
  ".budget-section-table-wrap",
  ".lookup-table-container",
  ".ranges-table-container",
].join(", ");

const UNCERTAINTY_UI_PREFERENCES_PREFIX = "uncertalytics.uiPreferences.v1";
const UNCERTAINTY_UI_SIZING_KEY = "uncertalytics.uiSizing.v1";
const DEFAULT_SIDEBAR_COLUMNS = Object.fromEntries(
  DEFAULT_SIDEBAR_COLUMN_ORDER.map(key => [key, INITIAL_SIDEBAR_COLUMNS.includes(key)]),
);
const POINT_COLUMN_DEFAULTS_KEY = "uncertalytics.pointColumnDefaults.v1";
const readPointColumnDefaults = () => {
  try { const saved = JSON.parse(window.localStorage.getItem(POINT_COLUMN_DEFAULTS_KEY) || "{}"); return saved && typeof saved === "object" && !Array.isArray(saved) ? saved : {}; }
  catch { return {}; }
};
const getUiPreferencesStorageKey = (sessionId) =>
  `${UNCERTAINTY_UI_PREFERENCES_PREFIX}:${sessionId}`;

const readUiPreferences = (sessionId) => {
  if (!sessionId) return {};
  try {
    return JSON.parse(
      window.localStorage.getItem(getUiPreferencesStorageKey(sessionId)) || "{}",
    );
  } catch (error) {
    console.warn("Unable to read uncertainty UI preferences", error);
    return {};
  }
};

const getScopedZoomKey = (surface) => {
  if (surface.dataset.scopedZoomKey) {
    // Budget/result scaling belongs to the family, including future variables.
    const key = surface.dataset.scopedZoomKey;
    return /^(budget-table|budget-results):/.test(key) ? key.split(":")[0] : key;
  }
  if (surface.classList.contains("app-chrome-zoom-surface")) {
    return "app-header";
  }
  if (surface.classList.contains("sidebar-session-info-zoom-surface")) {
    return "session-info";
  }
  if (surface.classList.contains("measurement-points-zoom-surface")) {
    return "measurement-points";
  }
  if (surface.classList.contains("measurement-equation-zoom-surface")) {
    return "measurement-equation";
  }

  const surfaceClass = [
    "panel-table-container",
    "instrument-table-container",
    "budget-section-table-wrap",
    "lookup-table-container",
    "ranges-table-container",
  ].find((className) => surface.classList.contains(className));
  if (!surfaceClass) return null;

  const matchingSurfaces = Array.from(
    document.querySelectorAll(`.${surfaceClass}`),
  );
  return `${surfaceClass}:${matchingSurfaces.indexOf(surface)}`;
};

// Friendly labels for the zoom toast, keyed by the scoped surface class.
const SCOPED_ZOOM_LABELS = {
  "app-header": "Header",
  "session-info": "Session info",
  "measurement-points": "Point list",
  "measurement-equation": "Equation",
  "measurement-inputs": "Measurement inputs",
  "budget-results": "Results tables",
  "budget-decision": "PFA / PFR",
  "budget-table": "Budget table",
  "instrument-library": "Instrument library",
  "panel-table-container": "Table",
  "instrument-table-container": "Instrument table",
  "budget-section-table-wrap": "Budget table",
  "lookup-table-container": "Lookup table",
  "ranges-table-container": "Ranges table",
};

const getScopedZoomLabel = (zoomKey) => {
  if (!zoomKey) return "Zoom";
  return SCOPED_ZOOM_LABELS[zoomKey.split(":")[0]] || "Zoom";
};

// Default scoped-zoom level (when the user hasn't set one) keyed by surface
// class. Surfaces omitted here default to 100%.
const SCOPED_ZOOM_DEFAULTS = {};
const getDefaultScopedZoom = (zoomKey) => {
  if (!zoomKey) return 1;
  return SCOPED_ZOOM_DEFAULTS[zoomKey.split(":")[0]] ?? 1;
};

const getScopedZoomTarget = (eventTarget) => {
  if (!(eventTarget instanceof Element)) return null;

  let surface = eventTarget.closest('.instrument-library-window') || eventTarget.closest(SCOPED_ZOOM_SURFACE_SELECTOR);
  if (!surface) {
    const header = eventTarget.closest(
      ".panel-card-header, .budget-section-title-row",
    );
    if (header?.classList.contains("budget-section-title-row")) {
      surface = header.parentElement?.querySelector(
        ":scope > .budget-section-table-wrap",
      );
    } else if (header) {
      surface = header.parentElement?.querySelector(
        ":scope > .panel-table-container, :scope > * > .panel-table-container",
      );
    }
  }
  if (!surface) return null;

  if (
    surface.classList.contains("instrument-library-window") ||
    surface.classList.contains("app-chrome-zoom-surface") ||
    surface.classList.contains("sidebar-session-info-zoom-surface") ||
    surface.classList.contains("measurement-points-zoom-surface") ||
    surface.classList.contains("measurement-equation-zoom-surface") ||
    surface.classList.contains("budget-results-zoom-surface") ||
    surface.classList.contains("budget-decision-zoom-surface")
  ) {
    const content = surface.querySelector(":scope > .scoped-zoom-content");
    return content ? { surface, content } : null;
  }

  const table = surface.querySelector(":scope > table");
  if (!table) return null;
  const panelHeader = surface
    .closest(".panel-card")
    ?.querySelector(":scope > .panel-card-header");
  const budgetHeader = surface
    .closest(".budget-stack-section")
    ?.querySelector(":scope > .budget-section-title-row");
  const linkedContents = [panelHeader, budgetHeader].filter(Boolean);
  return { surface, content: table, linkedContents };
};

const getScopedZoomContents = (surface) => {
  if (
    surface.classList.contains("app-chrome-zoom-surface") ||
    surface.classList.contains("sidebar-session-info-zoom-surface") ||
    surface.classList.contains("measurement-points-zoom-surface") ||
    surface.classList.contains("measurement-equation-zoom-surface") ||
    surface.classList.contains("budget-results-zoom-surface") ||
    surface.classList.contains("budget-decision-zoom-surface")
  ) {
    const content = surface.querySelector(":scope > .scoped-zoom-content");
    return content ? [content] : [];
  }

  const table = surface.querySelector(":scope > table");
  if (!table) return [];
  const panelHeader = surface
    .closest(".panel-card")
    ?.querySelector(":scope > .panel-card-header");
  const budgetHeader = surface
    .closest(".budget-stack-section")
    ?.querySelector(":scope > .budget-section-title-row");
  return [table, panelHeader, budgetHeader].filter(Boolean);
};

// Keep the value column wide enough for the longest saved measurement point.
// This must be an absolute pixel track: `ch` is resolved against each grid's
// own font, so the smaller header font and bold selected-row font produced
// different physical column widths from the exact same template string.
const getSidebarValueColumnWidth = (points = []) => {
  const numberWidth = Math.max(3, ...points.map(point => String(point?.testPointInfo?.parameter?.value ?? "").length)) * 8 + 14;
  const unitWidth = Math.max(2, ...points.map(point => getUnitDisplayLabel(point?.testPointInfo?.parameter?.unit || "Units").length)) * 13 + 22;
  return `${Math.max(128, numberWidth + unitWidth + 86)}px`;
};

export const readUiSizingPreferences = () => {
  try {
    const key = userStorageKey(UNCERTAINTY_UI_SIZING_KEY);
    let value = window.localStorage.getItem(key);
    if (value === null && key !== UNCERTAINTY_UI_SIZING_KEY) {
      // Older SharePoint versions stored one layout for this browser. Migrate
      // it to the first returning account before other accounts get defaults.
      value = window.localStorage.getItem(UNCERTAINTY_UI_SIZING_KEY);
      if (value !== null) {
        window.localStorage.setItem(key, value);
        window.localStorage.removeItem(UNCERTAINTY_UI_SIZING_KEY);
      }
    }
    return normalizeSizingPreferences(JSON.parse(value || "{}"));
  } catch (error) {
    console.warn("Unable to read uncertainty sizing preferences", error);
    return {};
  }
};

const hasStoredUiSizingPreferences = () => {
  try {
    return window.localStorage.getItem(userStorageKey(UNCERTAINTY_UI_SIZING_KEY)) !== null ||
      window.localStorage.getItem(UNCERTAINTY_UI_SIZING_KEY) !== null;
  } catch {
    return false;
  }
};

export const getUutReassignmentPointIds = ({
  selectedPointIds = [],
  currentPointId,
}) => {
  const currentId = String(currentPointId);
  const selectedIds = selectedPointIds.map(String);
  return selectedIds.includes(currentId) ? selectedIds : [currentId];
};

// --- HELPER COMPONENT: Sidebar Point Item (Supports Inline Editing) ---
const getPointRowGridTemplate = ({ visibleColumns, valueColumnWidth, columnWidths, columnOrder, fillWidth, authoredColumnWidths }) =>
  getSidebarGridTemplate(normalizeSidebarColumns(visibleColumns), valueColumnWidth, columnWidths, columnOrder, fillWidth, authoredColumnWidths);

export const SidebarPointItem = ({
  point,
  rowRef,
  uutName = "Unassigned",
  currentUutId = "",
  currentUut,
  uutOptions = [],
  unitOptions = [],
  onUutChange,
  cellGroups = {},
  columnWidths = {},
  authoredColumnWidths = null,
  columnOrder = DEFAULT_SIDEBAR_COLUMN_ORDER,
  fillWidth = false,
  highlightedPointIds = [],
  highlightedPointIdSet: sharedHighlightedPointIds,
  valueColumnWidth = "80px",
  isSelected,
  isActivePoint = false,
  isTableSelected,
  liveRiskMetrics,
  liveUncertainty,
  liveTmdeLimits,
  tmdeColumnDefinitions,
  limitResolution = 0,
  diagnostics = [],
  isLiveRiskTarget = false,
  riskRequirements = {},
  requirementSession = {},
  onSelect,
  onSave,
  onContextMenu,
  onShowRiskBreakdown,
  autoEditValue = false,
  autoEditField = null,
  onAutoEditConsumed,
  onAutoEditFieldConsumed,
  preferredSharedEditPointId = null,
  onRequestSharedMemberEdit,
  onAdvanceValue,
  visibleColumns: requestedVisibleColumns = {
    uut: true,
    section: true,
    value: true,
    tolerance: true,
    lowLimit: true,
    highLimit: true,
    standardUncertainty: true,
    measurementUncertainty: true,
    pfa: false,
    pfr: false,
    tur: true,
    tar: false,
    observedReop: false,
    maxReop: false,
    trueReop: false,
    gbPfa: false,
    gbPfr: false,
    gbMult: false,
    gbLow: false,
    gbHigh: false,
    gbCalInt: false,
    gbMeasRel: false,
    noGbPfa: false,
    noGbPfr: false,
    noGbCalInt: false,
    noGbMeasRel: false,
  },
}) => {
  const visibleColumns = normalizeSidebarColumns(requestedVisibleColumns);
  // 'section' | 'value' | 'qualifier' | null. A freshly quick-added point
  // mounts straight into value-edit (autoEditValue) so the user can just type.
  const [editingField, setEditingField] = useState(
    autoEditValue ? "value" : null,
  );
  const [editingUut, setEditingUut] = useState(false);
  const [tempValue, setTempValue] = useState(
    autoEditValue ? point.testPointInfo?.parameter?.value ?? "" : "",
  );
  const groupedCellRefs = useRef({});
  const localRowRef = useRef(null);
  const pointRowRef = rowRef || localRowRef;
  const valueEditorRef = useRef(null);
  const sharedFieldPressRef = useRef(null);
  const [groupedCellGeometry, setGroupedCellGeometry] = useState({});
  const hasInstrumentQualifiers = useMemo(() => getPointUutRanges(currentUut).some(range => range.qualifier), [currentUut]);
  const qualifierChoices = useMemo(() => editingField === "qualifier" && visibleColumns.qualifier && hasInstrumentQualifiers
    ? getPointQualifierChoices(currentUut, point.testPointInfo) : [],
  [currentUut, point.testPointInfo, visibleColumns.qualifier, hasInstrumentQualifiers, editingField]);
  const orderedVisibleColumns = getVisibleSidebarColumnOrder(
    visibleColumns,
    columnOrder,
  );
  const orderedVisibleColumnsKey = orderedVisibleColumns.join("|");
  const tmdeColumns = useMemo(() => tmdeColumnDefinitions || getTmdePointColumns(requirementSession.tmdes), [tmdeColumnDefinitions, requirementSession.tmdes]);
  const visibleTmdeColumns = tmdeColumns.filter(column => visibleColumns[column.key]);
  const visibleTmdeIds = [...new Set(visibleTmdeColumns.map(column => column.masterId))].join('|');
  const tmdeSpecifications = useMemo(() => new Map(
    (requirementSession.tmdes || []).filter(master => visibleTmdeColumns.some(column => column.masterId === master.id))
      .map(master => [master.id, getPointTmdeSpecifications(point, master, requirementSession)])),
    // Switching Limits/Uncertainty for the same instrument reuses its resolved data.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [point, requirementSession, visibleTmdeIds]);

  // The cell JSX intentionally stays grouped by feature for readability. Map
  // each rendered cell into a named grid area before paint so users can move
  // columns freely without duplicating the point-row markup or flashing the
  // default order for a frame.
  useLayoutEffect(() => {
    const row = pointRowRef.current;
    if (!row) return;
    const renderedKeys = [...SIDEBAR_ROW_COLUMNS, ...tmdeColumns.map(column => column.key)].filter((key) =>
      Boolean(visibleColumns[key]),
    );
    const cells = [...row.children];
    cells.forEach((cell, index) => {
      const key = renderedKeys[index];
      if (!key) return;
      // Rewriting an unchanged value still wakes every table observer.
      if (cell.dataset.sidebarColumn !== key) {
        cell.style.gridArea = key;
        cell.dataset.sidebarColumn = key;
      }
      const last = String(key === orderedVisibleColumns[orderedVisibleColumns.length - 1]);
      if (cell.dataset.sidebarColumnLast !== last) cell.dataset.sidebarColumnLast = last;
    });
    const valueLeading = String(orderedVisibleColumns[0] === "value");
    if (row.dataset.valueLeading !== valueLeading) row.dataset.valueLeading = valueLeading;
  }, [editingField, orderedVisibleColumnsKey, visibleColumns, tmdeColumns]);

  // Consume both mount-time and later focus requests. Pre-created blank rows
  // are already mounted, so relying only on the useState initializer prevented
  // Enter from advancing into the next row's value field.
  useEffect(() => {
    if (!autoEditValue) return;
    setEditingField("value");
    setTempValue(point.testPointInfo?.parameter?.value ?? "");
    onAutoEditConsumed?.();
  }, [autoEditValue, onAutoEditConsumed, point.testPointInfo]);

  // Shared Section and Qualifier labels are rendered once at the start of a
  // run, but the editor belongs to the point the user actually selected. Keep
  // the request alive for the lifetime of the editor; consuming it immediately
  // allowed a parent render to hide a continuation editor before it could save.
  useLayoutEffect(() => {
    if (!autoEditField || !["section", "qualifier"].includes(autoEditField)) {
      return;
    }
    setEditingField(autoEditField);
    setTempValue(
      autoEditField === "section"
        ? point.section ?? ""
        : point.testPointInfo?.qualifier?.value ?? "",
    );
  }, [autoEditField]);

  const startEdit = (e, field, currentVal) => {
    e.stopPropagation();
    e.preventDefault();
    commitFocusedPointField(e.currentTarget);
    setEditingField(field);
    setTempValue(
      currentVal !== undefined && currentVal !== null ? currentVal : "",
    );
  };

  // Ctrl and Shift choose rows, so such a click never opens a field.
  const isRowChoice = e => e.type === "click" && (e.ctrlKey || e.metaKey || e.shiftKey);
  const handleSingleClickEdit = (e, field, currentVal) => {
    if (isRowChoice(e)) return;
    const isPlainEditableClick =
      ["value", "section", "qualifier"].includes(field) && !e.ctrlKey && !e.metaKey && !e.shiftKey;
    if (!isSelected && isPlainEditableClick) {
      onSelect?.(e, point);
    }
    if (isSelected || isPlainEditableClick) {
      startEdit(e, field, currentVal);
    }
  };

  const handleSharedFieldClick = (e, field, currentVal, group) => {
    if (isRowChoice(e)) return;
    // A shared label stays mounted when its continuation row opens an editor.
    // Consume that press's later click so it cannot reopen the new editor.
    if (e.type === "click" && e.detail && sharedFieldPressRef.current === field) {
      sharedFieldPressRef.current = null;
      e.stopPropagation();
      return;
    }
    sharedFieldPressRef.current = null;
    const preferredId = String(preferredSharedEditPointId ?? "");
    const preferredBelongsToGroup =
      group?.span > 1 &&
      preferredId &&
      (group.pointIdSet ? group.pointIdSet.has(preferredId) : group.pointIds?.some((id) => String(id) === preferredId));

    const isSharedPlainClick = group?.span > 1 && !e.ctrlKey && !e.metaKey && !e.shiftKey;
    if (preferredBelongsToGroup || isSharedPlainClick) {
      if (onRequestSharedMemberEdit) {
        e.stopPropagation();
        e.preventDefault();
        commitFocusedPointField(e.currentTarget);
        // Every merged edit must temporarily split its member out of the run.
        // A local editor left the spanning cell's paint above the input when
        // the previous selection was outside this group.
        const memberId = preferredBelongsToGroup ? preferredSharedEditPointId : point.id;
        if (!preferredBelongsToGroup && !isSelected) onSelect?.(e, point);
        onRequestSharedMemberEdit(memberId, field);
        if (e.type === "mousedown") sharedFieldPressRef.current = field;
        return;
      }
      startEdit(e, field, currentVal);
      if (e.type === "mousedown") sharedFieldPressRef.current = field;
      return;
    }
    handleSingleClickEdit(e, field, currentVal);
    if (e.type === "mousedown" && e.defaultPrevented) sharedFieldPressRef.current = field;
  };

  // A plain click on a risk metric just selects the point (what users usually
  // mean). The breakdown modal only opens on Ctrl/Cmd-click, so it isn't
  // triggered accidentally while clicking around a row. The modal is opened by
  // Analysis once the selected point's full riskResults are computed.
  const handleMetricClick = (e, metricKey) => {
    e.stopPropagation();
    if (e.ctrlKey || e.metaKey) {
      // Select as a clean single selection (strip modifiers so it doesn't also
      // toggle the multi-select set), then request the breakdown.
      onSelect?.({ ctrlKey: false, metaKey: false, shiftKey: false });
      onShowRiskBreakdown?.(metricKey);
    } else {
      onSelect?.(e);
    }
  };

  const cancelEdit = () => {
    const wasRequestedSharedEdit =
      autoEditField && autoEditField === editingField;
    setEditingField(null);
    setTempValue("");
    if (wasRequestedSharedEdit) onAutoEditFieldConsumed?.();
  };

  const commitEdit = () => {
    const wasRequestedSharedEdit =
      autoEditField && autoEditField === editingField;
    if (editingField === "section") {
      if (String(point.section ?? "") !== String(tempValue)) onSave({ ...point, section: tempValue });
    } else if (editingField === "value") {
      const prevInfo = point.testPointInfo || {};
      const prevParam = prevInfo.parameter || {};

      const newInfo = {
        ...prevInfo,
        parameter: { ...prevParam, value: tempValue },
      };
      if (String(prevParam.value ?? "") !== String(tempValue)) onSave({ ...point, testPointInfo: newInfo });
    } else if (editingField === "qualifier") {
      const prevInfo = point.testPointInfo || {};
      const prevQual = prevInfo.qualifier || {};
      const qualifier = {
        name: prevQual.name || "Qualifier", unit: prevQual.unit || "", ...prevQual, value: tempValue,
        ...(prevQual.isSingleValue ? { min: tempValue, max: tempValue } : {}),
      };
      const newInfo = {
        ...prevInfo,
        qualifier,
        ...(prevInfo.parameter?.qualifier ? { parameter: { ...prevInfo.parameter, qualifier } } : {}),
      };
      if (String(prevQual.value ?? "") !== String(tempValue)) onSave({ ...point, testPointInfo: newInfo });
    }
    setEditingField(null);
    if (wasRequestedSharedEdit) onAutoEditFieldConsumed?.();
  };

  const handleKeyDown = (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      e.stopPropagation();
      const insert = e.ctrlKey || e.metaKey;
      e.target.blur(); // Commit before navigating or inserting against fresh state.
      if (insert) requestAnimationFrame(() => onAdvanceValue?.({ insert: true }));
    }
    if (e.key === "Escape") cancelEdit();
  };

  const selectInlineFieldValue = (event) => {
    event.currentTarget.select();
  };

  // Safe Accessors
  const displayValue = point.testPointInfo?.parameter?.value;
  const displayUnit = point.testPointInfo?.parameter?.unit || "";

  const savePointUnit = (unit, editing) => {
    onSave({ ...point, testPointInfo: { ...point.testPointInfo,
      parameter: { ...point.testPointInfo?.parameter, ...(editing ? { value: tempValue } : {}), unit, unitless: !unit, unitSelectionExplicit: true, unavailableUnit: undefined } } });

  };
  const pointUnitControl = (editing = false) => <span className="point-unit-control" onClick={event => event.stopPropagation()} onPointerDown={event => event.stopPropagation()}
    onBlur={event => { if (editing && !valueEditorRef.current?.contains(event.relatedTarget) && !event.relatedTarget?.closest('.inline-unit-menu, .inline-menu-popover')) commitEdit(); }}>
    <UnitSelect value={displayUnit} onChange={unit => savePointUnit(unit, editing)} ariaLabel="Test point unit" compact />
  </span>;

  useEffect(() => {
    if (editingField !== "value") return;
    const outside = event => {
      if (valueEditorRef.current?.contains(event.target) || event.target.closest?.('.inline-unit-menu, .inline-menu-popover')) return;
      if (isPointEditorPress(event) && event.target.closest?.('[data-point-editor-trigger]')) return;
      commitEdit();
    };
    document.addEventListener('pointerdown', outside, true);
    return () => document.removeEventListener('pointerdown', outside, true);
  }, [editingField, tempValue, point]);

  // The spanning content is absolutely positioned, so measuring it cannot
  // enlarge the point rows. Use the real rendered row bounds to keep merged
  // labels centered when zoom or taller metrics change the row rhythm.
  useLayoutEffect(() => {
    const measure = () => {
      const nextGeometry = {};
      ["uut", "section", "qualifier"].forEach((column) => {
        const group = cellGroups[column];
        const cell = groupedCellRefs.current[column];
        if (!group?.isStart || group.span < 2 || !cell) return;

        const firstRow = cell.closest(".point-grid-item");
        if (!firstRow) return;
        let lastRow = firstRow;
        for (let offset = 1; offset < group.span; offset += 1) {
          const nextRow = lastRow.nextElementSibling;
          if (!nextRow?.classList.contains("point-grid-item")) break;
          lastRow = nextRow;
        }

        // offset* values stay in the list's local CSS coordinate system. That
        // avoids applying scoped CSS zoom twice, which would shift the merged
        // label away from the true midpoint.
        const height =
          lastRow.offsetTop + lastRow.offsetHeight - firstRow.offsetTop;
        if (height <= 0) return;
        nextGeometry[column] = {
          top: `${-cell.offsetTop}px`,
          height: `${Math.round(height)}px`,
        };
      });

      setGroupedCellGeometry((current) =>
        JSON.stringify(current) === JSON.stringify(nextGeometry)
          ? current
          : nextGeometry,
      );
    };

    const cancelMeasure = afterRowCommit(measure);
    if (typeof ResizeObserver === "undefined") return cancelMeasure;
    const observer = new ResizeObserver(measure);
    ["uut", "section", "qualifier"].forEach((column) => {
      const group = cellGroups[column];
      const cell = groupedCellRefs.current[column];
      if (!group?.isStart || group.span < 2 || !cell) return;
      let row = cell.closest(".point-grid-item");
      for (let offset = 0; offset < group.span && row; offset += 1) {
        observer.observe(row);
        row = row.nextElementSibling;
      }
    });
    return () => { cancelMeasure(); observer.disconnect(); };
  }, [
    cellGroups.uut?.isStart,
    cellGroups.uut?.span,
    cellGroups.uut?.key ?? cellGroups.uut?.pointIds?.join("|"),
    cellGroups.section?.isStart,
    cellGroups.section?.span,
    cellGroups.section?.key ?? cellGroups.section?.pointIds?.join("|"),
    cellGroups.qualifier?.isStart,
    cellGroups.qualifier?.span,
    cellGroups.qualifier?.key ?? cellGroups.qualifier?.pointIds?.join("|"),
    visibleColumns.uut,
    visibleColumns.section,
    visibleColumns.qualifier,
  ]);

  const highlightedPointIdSet = sharedHighlightedPointIds || new Set(
    (highlightedPointIds || []).filter(Boolean).map(String),
  );
  // A merged cell belongs to every point in its run, so selecting any one of
  // them highlights the shared cell as a whole.
  const groupIsHighlighted = (group) =>
    group?.span > 1 &&
    (group.pointIdSet ? [...highlightedPointIdSet].some(id => group.pointIdSet.has(id))
      : group.pointIds?.some((id) => highlightedPointIdSet.has(String(id))));
  // Every cell of a run carries the same key, so hovering any row in the run
  // can light the whole shared cell the way selecting a point does.
  const groupedCellRunKey = (group, column) =>
    group?.span > 1 ? `${column}:${group.pointIds?.[0]}` : undefined;

  const groupedCellClass = (group, column) =>
    group?.span > 1
      ? ` point-grouped-cell point-grouped-cell--${group.isStart ? "start" : "continuation"}${
          group.isEnd ? "" : " point-grouped-cell--has-next"
        }${column === leadingVisibleColumn ? " point-grouped-cell--leading" : ""}${
          groupIsHighlighted(group) ? " point-grouped-cell--highlighted" : ""
        }${editingField === column ? " point-grouped-cell--editing-member" : ""}`
      : "";
  const groupedCellStyle = (group, column) =>
    group?.span > 1 && group.isStart
      ? {
          "--point-cell-group-top":
            groupedCellGeometry[column]?.top || "-5px",
          "--point-cell-group-height":
            groupedCellGeometry[column]?.height || `${group.span * 29 - 1}px`,
        }
      : undefined;
  const setGroupedCellRef = (column) => (node) => {
    groupedCellRefs.current[column] = node;
  };
  const leadingVisibleColumn = orderedVisibleColumns[0];
  const wrapGroupedCellContent = (group, column, content) =>
    group?.span > 1 && group.isStart && editingField !== column ? (
      <span
        className={`point-grouped-cell-content point-grouped-cell-content--${column}${column === leadingVisibleColumn ? " is-leading-column" : ""}`}
        style={groupedCellStyle(group, column)}
      >
        {content}
      </span>
    ) : (
      content
    );
  // Prefer the live, reactively-computed metrics (always current with the
  // session inputs). A null live result means the current inputs are invalid;
  // only consumers without a live calculator may use the saved snapshot.
  const availableRisk = liveRiskMetrics !== undefined ? (liveRiskMetrics || {}) : (point.riskMetrics || {});

  const boundaryOnly = availableRisk.riskMethod === "risk8-pfa-boundary" ||
    (point.uutTolerance?.singleSided || point.uutTolerance?.tolerances?.singleSided)?.measurement === "unknown";
  const risk = boundaryOnly ? { ...availableRisk, pfa: undefined, gbPfa: undefined } : availableRisk;
  const unavailableMetric = boundaryOnly ? "NA" : BLANK;

  // --- COLOR LOGIC ---
  // Status colors are requirements-relative.  Keeping these thresholds local
  // to the row used to leave a freshly recalculated value painted against the
  // old hard-coded 2% / 4:1 defaults after the user changed Risk Inputs.
  const configuredRatioLimit = Number(riskRequirements?.neededTUR);
  const ratioLimit = Number.isFinite(configuredRatioLimit) && configuredRatioLimit > 0
    ? configuredRatioLimit
    : 4;
  const higherIsBetterColor = (val, limit) => {
    const numeric = Number(val);
    if (!Number.isFinite(numeric)) return "var(--text-color-muted)";
    if (numeric >= limit) return "var(--status-good)";
    return "var(--status-bad)";
  };

  const getPfaColor = (val) => decisionRiskColor(val, riskRequirements?.reqPFA, "pfa");
  const getPfrColor = (val) => decisionRiskColor(val, riskRequirements?.reqPFA, "pfr");

  const getTurColor = (val) => {
    return higherIsBetterColor(val, ratioLimit);
  };

  const getTarColor = (val) => {
    return higherIsBetterColor(val, ratioLimit);
  };

  const formatMitigationNumber = (value, digits = 8) =>
    value !== undefined && value !== null && Number.isFinite(Number(value))
      ? digits === 2 ? Number(value).toFixed(2) : Number(value).toFixed(digits).replace(/\.?0+$/, "")
      : unavailableMetric;

  const formatMitigationPercent = (value, digits = 1) =>
    value !== undefined && value !== null && Number.isFinite(Number(value))
      ? `${Number(value).toFixed(digits)}%`
      : unavailableMetric;

  // Hover text is intentionally only the unrounded stored value. Column
  // headings already explain what the number means; repeating the label and
  // interaction instructions made the native tooltip unnecessarily noisy.
  const fullMetricTitle = (_label, value) =>
    value !== undefined &&
    value !== null &&
    value !== "" &&
    Number.isFinite(Number(value))
      ? rawDecimal(value)
      : unavailableMetric;

  // Calculate Metrics
  const toleranceSummary = React.useMemo(() => {
    const ptParam = point.testPointInfo?.parameter;
    return getToleranceErrorSummary(point.uutTolerance, ptParam);
  }, [point.uutTolerance, point.testPointInfo]);

  const renderRangeChoice = summary => currentUut && point.uutTolerance?.rangeSelection
    ? <PointRangeSelect uut={currentUut} point={point} summary={summary}
        onChange={uutTolerance => onSave?.({ ...point, uutTolerance })} />
    : summary;
  const limitsData = React.useMemo(() => {
    const ptParam = point.testPointInfo?.parameter;
    const limits = getAbsoluteLimits(point.uutTolerance, ptParam, { snap: false });
    if (!limits || limits.low === "N/A") {
      return { low: "-", high: "-", fullLow: "-", fullHigh: "-" };
    }
    const shortLow = limits.low.split(" ")[0];
    const shortHigh = limits.high.split(" ")[0];
    const referenceUnitLabel = getUnitDisplayLabel(ptParam?.unit || "");
    const fullLimit = (raw, formatted) =>
      raw !== undefined
        ? `${raw}${raw !== "—" && referenceUnitLabel ? ` ${referenceUnitLabel}` : ""}`
        : formatted;
    return {
      low: formatPointLimit(limits.rawLow ?? shortLow, limitResolution),
      high: formatPointLimit(limits.rawHigh ?? shortHigh, limitResolution),
      fullLow: fullLimit(limits.rawLow, limits.low),
      fullHigh: fullLimit(limits.rawHigh, limits.high),
    };
  }, [point.uutTolerance, point.testPointInfo, limitResolution]);

  const tmdeLimitsData = React.useMemo(() => {
    if (liveTmdeLimits) {
      if (point.measurementType === "derived") return {low:"-", high:"-", entries:(liveTmdeLimits.entries || []).map(entry => ({
        ...entry, label: entry.variableType ? `${entry.variableType} · ${entry.description}` : entry.description,
        shortLow:`${formatPointLimit(entry.rawLow ?? parseFloat(entry.low), entry.resolution)} ${getUnitDisplayLabel(entry.unit)}`,
        shortHigh:`${formatPointLimit(entry.rawHigh ?? parseFloat(entry.high), entry.resolution)} ${getUnitDisplayLabel(entry.unit)}`,
      }))};
      return {low:formatPointLimit(liveTmdeLimits.low,liveTmdeLimits.resolution), high:formatPointLimit(liveTmdeLimits.high,liveTmdeLimits.resolution),entries:[]};
    }
    if (point.measurementType === "derived") {
      const entries = getTmdeAbsoluteLimitEntries(point.tmdeTolerances).map(
        (entry) => {
          const inputLabel = entry.variableType
            ? `${entry.variableType} · ${entry.description}`
            : entry.description;
          const quantityLabel = entry.quantity > 1 ? ` ×${entry.quantity}` : "";
          return {
            ...entry,
            label: `${inputLabel}${quantityLabel}`,
            shortLow: entry.low.split(" ")[0],
            shortHigh: entry.high.split(" ")[0],
          };
        },
      );
      return { low: "-", high: "-", entries };
    }

    const ptParam = point.testPointInfo?.parameter;
    const limits = getTmdeAbsoluteLimits(point.tmdeTolerances, ptParam);
    if (!limits || limits.low === "N/A") {
      return { low: "-", high: "-", entries: [] };
    }
    const shortLow = limits.low.split(" ")[0];
    const shortHigh = limits.high.split(" ")[0];
    return { low: groupDigits(shortLow), high: groupDigits(shortHigh), entries: [] };
  }, [
    liveTmdeLimits,
    limitResolution,
    point.measurementType,
    point.tmdeTolerances,
    point.testPointInfo,
  ]);

  const formatSourceBias = spec => {
    if (spec?.value == null || String(spec.value).trim() === "") return BLANK;
    const unit = spec.kind === "percent" ? "%" : getUnitDisplayLabel(spec.unit || displayUnit);
    return `${groupDigits(spec.value)}${unit ? ` ${unit}` : ""}${spec.corrected ? " (corrected)" : ""}`;
  };
  const uutBiasSpec = getUutBiasDefault(point, requirementSession);
  const tmdeBiasSources = React.useMemo(() => visibleColumns.tmdeBias
    ? getPointBiasSources(point, requirementSession).filter(source => source.inherited?.value != null && String(source.inherited.value).trim() !== "") : [],
    [point, requirementSession, visibleColumns.tmdeBias]);

  const tmdeLimitsTitle = React.useMemo(() => {
    if (liveTmdeLimits) return liveTmdeLimits.reason || `${liveTmdeLimits.method}: ${liveTmdeLimits.low} to ${liveTmdeLimits.high} ${liveTmdeLimits.unit}`;
    if (tmdeLimitsData.entries.length === 0) return null;
    return tmdeLimitsData.entries
      .map(
        (entry) =>
          `${entry.label}: ${entry.low} to ${entry.high}`,
      )
      .join("\n");
  }, [tmdeLimitsData, liveTmdeLimits]);

  // A shared cell spans rows this component does not own, so its hover is
  // applied to the run's cells directly. Holding it in React state instead
  // would re-render the whole workspace - analysis panel included - every time
  // the pointer crossed a row.
  const setRunHover = (row, target, clientX, clientY) => {
    const list = row?.closest?.(".sidebar-points-scroll-wrapper");
    if (!list) return;
    let hovered = list.contains(target instanceof Node ? target : null)
      ? target?.closest?.("[data-sidebar-column]") : null;
    const pointerRow = list.contains(target instanceof Node ? target : null)
      ? target?.closest?.(".point-grid-item") : null;
    updatePointRowHover(list, pointerRow, clientY, Boolean(target?.closest?.('.point-grouped-cell-content')));
    // Grid children can be text-height, and merged continuation cells let
    // pointers through. Resolve their padding and gaps from the actual tracks,
    // without expanding the hit targets of the controls inside them.
    if (!hovered && pointerRow && Number.isFinite(clientX)) {
      const bounds = pointerRow.getBoundingClientRect();
      if (clientX >= bounds.left && clientX <= bounds.right) {
        const cells = [...pointerRow.children].filter(cell => cell.dataset.sidebarColumn)
          .map(cell => ({ cell, rect: cell.getBoundingClientRect() }))
          .filter(({ rect }) => rect.width > 0);
        const sticky = cells.find(({ cell, rect }) => clientX >= rect.left && clientX < rect.right && getComputedStyle(cell).position === "sticky");
        // Nearest edges split gaps at their midpoint, including row padding.
        // A sticky Value can overlap a wider scrolled UUT track, so sorting
        // all rectangles into a single sequence would invent false boundaries.
        const nearest = cells.reduce((best, entry) => {
          const distance = Math.max(entry.rect.left - clientX, clientX - entry.rect.right, 0);
          return !best || distance < best.distance || (distance === best.distance && entry.rect.left > best.rect.left)
            ? { ...entry, distance } : best;
        }, null);
        hovered = (sticky || nearest)?.cell;
      }
    }
    const column = hovered?.dataset.sidebarColumn;
    // Match the instrument table's whole-column hover without rerendering
    // the workspace or repainting an already highlighted column.
    const alreadyHovered = hovered?.classList.contains("is-cell-hovered");
    if (!alreadyHovered) list.querySelectorAll(".is-cell-hovered").forEach(cell => cell.classList.remove("is-cell-hovered"));
    if (!column) { list.removeAttribute("data-column-hovered"); return; }
    const hoveredRow = hovered.parentElement;
    const bounds = hoveredRow.getBoundingClientRect();
    const cellBounds = hovered.getBoundingClientRect();
    const scale = bounds.width / hoveredRow.offsetWidth || 1;
    const halfGap = parseFloat(getComputedStyle(hoveredRow).columnGap) / 2 || 0;
    const left = column === leadingVisibleColumn ? 0 : (cellBounds.left - bounds.left) / scale - halfGap;
    const right = hovered.dataset.sidebarColumnLast === "true" ? bounds.width / scale : (cellBounds.right - bounds.left) / scale + halfGap;
    // Refresh after resizing or scrolling without rewriting identical styles
    // (or making the selection outline remeasure on every pointer movement).
    if (list.style.getPropertyValue("--point-hover-left") !== `${left}px`) list.style.setProperty("--point-hover-left", `${left}px`);
    if (list.style.getPropertyValue("--point-hover-right") !== `${right}px`) list.style.setProperty("--point-hover-right", `${right}px`);
    if (!list.hasAttribute("data-column-hovered")) list.setAttribute("data-column-hovered", "");
    if (alreadyHovered) return;
    list.querySelectorAll(".point-grid-item > [data-sidebar-column]").forEach(cell => {
      if (cell.dataset.sidebarColumn === column) cell.classList.add("is-cell-hovered");
    });
  };

  const pointInformation = (
    <span className="point-diagnostics point-information">
      {[
        { category: "input", label: "Missing inputs", icon: faPenToSquare },
        { category: "warning", label: "Calculation warning", icon: faExclamationTriangle },
        { category: "refresh", label: "Recalculation needed", icon: faRotate },
        { category: "info", label: "Information", icon: faCircleInfo },
      ].map(({ category, label, icon }) => {
        const messages = diagnostics.filter(entry => entry.category === category).map(entry => entry.message);
        return messages.length > 0 && <button key={category} type="button"
          className={`point-diagnostic-warning point-diagnostic--${category}`}
          aria-label={`${label}: ${messages.join(" ")}`} title={`${label}\n\n${messages.join("\n\n")}`}
          onClick={event => { event.stopPropagation(); onSelect?.(event, point); }}>
          <FontAwesomeIcon icon={icon} aria-hidden="true" />
        </button>;
      }).filter(Boolean)}
    </span>
  );

  return (
    <div
      ref={pointRowRef}
      data-point-id={point.id}
      data-breakdown-available={Boolean(onShowRiskBreakdown && !boundaryOnly) || undefined}
      tabIndex={0}
      className={`point-grid-item ${isSelected ? "active" : ""} ${isActivePoint ? "active-point" : ""} ${isTableSelected ? "table-highlight" : ""}`}
      onMouseOver={(e) => setRunHover(e.currentTarget, e.target, e.clientX, e.clientY)}
      onMouseMove={(e) => setRunHover(e.currentTarget, e.target, e.clientX, e.clientY)}
      onMouseLeave={(e) => setRunHover(e.currentTarget, e.relatedTarget, e.clientX, e.clientY)}
      style={{
        gridTemplateColumns: getPointRowGridTemplate({
          visibleColumns, valueColumnWidth, columnWidths, columnOrder, fillWidth, authoredColumnWidths,
        }),
        gridTemplateAreas: `"${orderedVisibleColumns.join(" ")}"`,
      }}
      onClick={(e) => {
        if (!editingField) {
          e.stopPropagation();
          if (!e.target.closest("input, textarea, button, [contenteditable=true]")) e.currentTarget.focus({ preventScroll: true });
          onSelect(e, point);
        }
      }}
      onDoubleClick={(e) => {
        if (!editingField) {
          e.preventDefault();
          // Editing is inline + Detailed View now; double-click just opens the
          // point (selects it, which reveals the Detailed View).
          onSelect?.(e);
        }
      }}
      onContextMenu={(e) => onContextMenu(e, point)}
    >

      {visibleColumns.uut && (
        <>
          <span
            ref={setGroupedCellRef("uut")}
            className={`point-uut-name point-uut-selector-cell${groupedCellClass(cellGroups.uut, "uut")}`}
            data-run={groupedCellRunKey(cellGroups.uut, "uut")}
            title={uutName}
          >
            {!cellGroups.uut?.isStart && cellGroups.uut?.span > 1
              ? null
              : wrapGroupedCellContent(
                  cellGroups.uut,
                  "uut",
                  editingUut ? (
                    <InlineMenuSelect
                      value={currentUutId || ""}
                      menuTitle="Assign UUT"
                      headerAction={{
                        label: "Add UUT to this measurement area",
                        icon: <><FontAwesomeIcon icon={faPlus} /><FontAwesomeIcon icon={faTools} /></>,
                        onClick: () => { onUutChange?.("__create_uut__", cellGroups.uut?.pointIds); setEditingUut(false); },
                      }}
                      ariaLabel="UUT"
                      title={uutName}
                      width="100%"
                      menuWidth={320}
                      fitOptions
                      className="point-uut-inline-select"
                      autoOpen
                      showOptionMeta={false}
                      options={[
                        { value: "", label: "Unassigned" },
                        ...uutOptions.map((option) => ({
                          value: String(option.id),
                          label: option.label,
                        })),
                      ]}
                      onOpenChange={(isOpen) => {
                        if (!isOpen) setEditingUut(false);
                      }}
                      onChange={(value) => {
                        if (cellGroups.uut?.pointIds) {
                          onUutChange?.(value || null, cellGroups.uut.pointIds);
                        } else {
                          onUutChange?.(value || null);
                        }
                        setEditingUut(false);
                      }}
                    />
                  ) : (
                    <button
                      type="button"
                      className="point-uut-summary"
                      aria-label="UUT"
                      title="Edit UUT"
                      data-point-editor-trigger
                      onMouseDown={(event) => {
                        event.stopPropagation();
                        if (!isPointEditorPress(event)) return;
                        event.preventDefault();
                        commitFocusedPointField(event.currentTarget);
                        setEditingUut(true);
                      }}
                      onClick={(event) => {
                        event.stopPropagation();
                        commitFocusedPointField(event.currentTarget);
                        setEditingUut(true);
                      }}
                    >
                      {uutName}
                    </button>
                  ),
                )}
          </span>
        </>
      )}

      {/* Section */}
      {visibleColumns.section &&
        <>
          {!cellGroups.section?.isStart &&
          cellGroups.section?.span > 1 &&
          editingField !== "section" ? (
            <span
              ref={setGroupedCellRef("section")}
              className={`point-section${groupedCellClass(cellGroups.section, "section")}`}
              data-run={groupedCellRunKey(cellGroups.section, "section")}
              aria-hidden="true"
            />
          ) : (
            <span
              ref={setGroupedCellRef("section")}
              className={`point-section${groupedCellClass(cellGroups.section, "section")}`}
              data-run={groupedCellRunKey(cellGroups.section, "section")}
              title={normalizedGroupedCellValue(point.section) || BLANK}
            >
              {wrapGroupedCellContent(
                cellGroups.section,
                "section",
                editingField === "section" ? (
                  <span className="point-edit-affordance point-label-editing">
                  <span className="point-grouped-cell-label" aria-hidden="true">{tempValue || BLANK}</span>
                  <input
                    autoFocus
                    className="sidebar-inline-input section"
                    value={tempValue}
                    onChange={(e) => setTempValue(e.target.value)}
                    onBlur={commitEdit}
                    onKeyDown={handleKeyDown}
                    onFocus={selectInlineFieldValue}
                    onDoubleClick={selectInlineFieldValue}
                    onClick={(e) => e.stopPropagation()}
                    placeholder={BLANK}
                  />
                  </span>
                ) : (
                  <span
                      className="point-edit-affordance"
                      data-point-editor-trigger
                      onMouseDown={(e) => {
                        if (isPointEditorPress(e)) handleSharedFieldClick(e, "section", point.section, cellGroups.section);
                      }}
                      onClick={(e) => {
                        handleSharedFieldClick(
                          e,
                          "section",
                          point.section,
                          cellGroups.section,
                        );
                      }}
                    >
                    <span className="point-grouped-cell-label">
                      {normalizedGroupedCellValue(point.section) || (
                        <span className="point-placeholder">{BLANK}</span>
                      )}
                    </span>
                  </span>
                ),
              )}
            </span>
          )}
        </>}

      {/* Col 2: Value */}
      {visibleColumns.value &&
        (editingField === "value" ? (
          <span ref={valueEditorRef} className="point-value point-value-with-unit point-value-with-info sidebar-value-sticky point-value-editing">
            <span className="point-edit-affordance">
            <PointNumericInput
              autoFocus
              value={tempValue}
              placeholder="Value"
              onChange={(e) => setTempValue(e.target.value)}
              onBlur={event => { if (!valueEditorRef.current?.contains(event.relatedTarget) && !event.relatedTarget?.closest('.inline-unit-menu, .inline-menu-popover')) commitEdit(); }}
              onKeyDown={handleKeyDown}
              onClick={(e) => e.stopPropagation()}
            />
            {pointUnitControl(true)}
            </span>
            {pointInformation}
          </span>
        ) : (
          <span
            className="point-value point-value-with-unit point-value-with-info sidebar-value-sticky"
            title={`${groupDigits(displayValue) || "Value"}${
              displayUnit ? ` ${getUnitDisplayLabel(displayUnit)}` : ""
            }`}
          >
            <button type="button" className="point-value-summary" aria-label="Edit test point value"
              data-point-editor-trigger
              onMouseDown={event => { if (isPointEditorPress(event)) handleSingleClickEdit(event, "value", displayValue); }}
              onClick={event => handleSingleClickEdit(event, "value", displayValue)}>
              <span className="point-value-number">{displayValue !== "" && displayValue != null ? groupDigits(displayValue) : <span className="point-placeholder">Value</span>}</span>
              {" "}<span>{getUnitDisplayLabel(displayUnit) || "Units"}</span>
            </button>
            {pointInformation}
          </span>
        ))}

      {/* Optional Qualifier column (e.g. Frequency) — hidden by default. */}
      {visibleColumns.qualifier &&
        <>
          {!cellGroups.qualifier?.isStart &&
          cellGroups.qualifier?.span > 1 &&
          editingField !== "qualifier" ? (
            <span
              ref={setGroupedCellRef("qualifier")}
              className={`point-value point-qualifier${groupedCellClass(cellGroups.qualifier, "qualifier")}`}
              data-run={groupedCellRunKey(cellGroups.qualifier, "qualifier")}
              aria-hidden="true"
            />
          ) : (
            <span
              ref={setGroupedCellRef("qualifier")}
              className={`point-value point-qualifier${
                editingField === "qualifier" ? " point-qualifier--editing" : ""
              }${groupedCellClass(cellGroups.qualifier, "qualifier")}`}
              data-run={groupedCellRunKey(cellGroups.qualifier, "qualifier")}
              title={formatPointQualifier(point.testPointInfo?.qualifier) || BLANK}
            >
              {wrapGroupedCellContent(
                cellGroups.qualifier,
                "qualifier",
                editingField === "qualifier" ? (
                  hasInstrumentQualifiers ? <PointQualifierSelect choices={qualifierChoices} point={point} autoOpen
                    onChange={updatedPoint => onSave?.(updatedPoint)} onClose={({ restoreFocus } = {}) => {
                      cancelEdit();
                      if (restoreFocus) requestAnimationFrame(() => {
                        const row = pointRowRef.current;
                        (row?.querySelector('.point-qualifier [data-point-editor-trigger]') || row)?.focus({ preventScroll: true });
                      });
                    }} /> :
                  <span className="point-edit-affordance point-label-editing">
                  <span className="point-grouped-cell-label" aria-hidden="true">{tempValue || BLANK}</span>
                  <input
                    autoFocus
                    className="sidebar-inline-input value qualifier-editor"
                    value={tempValue}
                    onChange={(e) => setTempValue(e.target.value)}
                    onBlur={commitEdit}
                    onKeyDown={handleKeyDown}
                    onFocus={selectInlineFieldValue}
                    onDoubleClick={selectInlineFieldValue}
                    onClick={(e) => e.stopPropagation()}
                    placeholder={BLANK}
                  />
                  </span>
                ) : (
                  <span
                      className="point-edit-affordance"
                      data-point-editor-trigger
                      role={hasInstrumentQualifiers ? "button" : undefined}
                      tabIndex={hasInstrumentQualifiers ? 0 : undefined}
                      aria-label={hasInstrumentQualifiers ? "Choose test point qualifier" : undefined}
                      aria-haspopup={hasInstrumentQualifiers ? "tree" : undefined}
                      onKeyDown={event => {
                        if (hasInstrumentQualifiers && ["Enter", " ", "ArrowDown"].includes(event.key)) {
                          handleSharedFieldClick(event, "qualifier", point.testPointInfo?.qualifier?.value, cellGroups.qualifier);
                        }
                      }}
                      onMouseDown={(e) => {
                        if (isPointEditorPress(e)) handleSharedFieldClick(e, "qualifier", point.testPointInfo?.qualifier?.value, cellGroups.qualifier);
                      }}
                      onClick={(e) => {
                        handleSharedFieldClick(
                          e,
                          "qualifier",
                          point.testPointInfo?.qualifier?.value,
                          cellGroups.qualifier,
                        );
                      }}
                    >
                    <span className="point-grouped-cell-label">
                      {formatPointQualifier(point.testPointInfo?.qualifier) || (!hasInstrumentQualifiers && (
                        <span className="point-placeholder">{BLANK}</span>
                      ))}
                    </span>
                    {hasInstrumentQualifiers && <FontAwesomeIcon icon={faChevronDown} aria-hidden="true" />}
                  </span>
                ),
              )}
            </span>
          )}
        </>}

      {/* Col 3: Tolerance */}
      {visibleColumns.tolerance && (
        <span
          className="point-metric"
          title={toleranceSummary}
        ><span className="point-metric-content">
          {renderRangeChoice(toleranceSummary !== "Not Set" && toleranceSummary !== "Not Calculated" ? blankText(toleranceSummary) : BLANK)}
        </span></span>
      )}

      {/* Col 4: Low Limit */}
      {visibleColumns.lowLimit && (
        <span
          className="point-metric"
          title={limitsData.fullLow}
        ><span className="point-metric-content">
          {!visibleColumns.tolerance ? renderRangeChoice(blankText(limitsData.low)) : blankText(limitsData.low)}
        </span></span>
      )}

      {/* Col 5: High Limit */}
      {visibleColumns.highLimit && (
        <span
          className="point-metric"
          title={limitsData.fullHigh}
        ><span className="point-metric-content">
          {!visibleColumns.tolerance && !visibleColumns.lowLimit ? renderRangeChoice(blankText(limitsData.high)) : blankText(limitsData.high)}
        </span></span>
      )}

      {/* The Value column already establishes the measurement unit. Keep the
          calculated uncertainty columns numeric, matching the low/high cells. */}
      {visibleColumns.standardUncertainty && (
        <span
          className="point-metric point-uncertainty-metric"
          title={formatSidebarUncertaintyFull(point, "combined", liveUncertainty)}
        ><span className="point-metric-content">
          {blankText(formatSidebarUncertainty(point, "combined", liveUncertainty))}
        </span></span>
      )}
      {visibleColumns.measurementUncertainty && (
        <span
          className="point-metric point-uncertainty-metric"
          title={formatSidebarUncertaintyFull(point, "expanded", liveUncertainty)}
        ><span className="point-metric-content">
          {blankText(formatSidebarUncertainty(point, "expanded", liveUncertainty))}
        </span></span>
      )}

      {/* TMDE Low Limit */}
      {visibleColumns.tmdeLow && (
        <span
          className={`point-metric ${
            tmdeLimitsData.entries.length > 0 ? "point-metric-list" : ""
          }`}
          title={tmdeLimitsTitle || tmdeLimitsData.low}
        ><span className="point-metric-content">
          {tmdeLimitsData.entries.length > 0
            ? tmdeLimitsData.entries.map((entry) => (
                <span
                  className="point-metric-entry"
                  key={`${entry.id}-${entry.label}`}
                >
                  <strong>{entry.label}</strong>
                  {entry.shortLow}
                </span>
              ))
            : blankText(tmdeLimitsData.low)}
        </span></span>
      )}

      {/* TMDE High Limit */}
      {visibleColumns.tmdeHigh && (
        <span
          className={`point-metric ${
            tmdeLimitsData.entries.length > 0 ? "point-metric-list" : ""
          }`}
          title={tmdeLimitsTitle || tmdeLimitsData.high}
        ><span className="point-metric-content">
          {tmdeLimitsData.entries.length > 0
            ? tmdeLimitsData.entries.map((entry) => (
                <span
                  className="point-metric-entry"
                  key={`${entry.id}-${entry.label}`}
                >
                  <strong>{entry.label}</strong>
                  {entry.shortHigh}
                </span>
              ))
            : blankText(tmdeLimitsData.high)}
        </span></span>
      )}

      {visibleColumns.uutBias && <span className="point-metric" title={`UUT Bias: ${formatSourceBias(uutBiasSpec)}`}>{formatSourceBias(uutBiasSpec)}</span>}
      {visibleColumns.tmdeBias && <span className="point-metric point-metric-list">
        {tmdeBiasSources.length ? tmdeBiasSources.map(source => <span key={source.key} className="point-metric-list-item" title={`${source.name}: ${formatSourceBias(source.inherited)}`}>
          {source.variableType ? `${source.variableType}: ` : ""}{formatSourceBias(source.inherited)}
        </span>) : BLANK}
      </span>}

      {/* Col 5-8 Risk Columns. Clicking a metric selects the point and opens
          that metric's risk breakdown (handled in Analysis once the point's
          riskResults are ready). */}
      {visibleColumns.tur && (
        <span
          className={`point-risk-metric${boundaryOnly ? "" : " point-risk-metric-clickable"}`}
          style={{ "--metric-status-color": getTurColor(risk.tur) }}
          title={fullMetricTitle("TUR", risk.tur, { action: true })}
          onClick={boundaryOnly ? undefined : (e) => handleMetricClick(e, "tur")}
        >
          {risk.tur !== undefined ? `${Number(risk.tur).toFixed(2)}` : unavailableMetric}
        </span>
      )}
      {visibleColumns.tar && (
        <span
          className={`point-risk-metric${boundaryOnly ? "" : " point-risk-metric-clickable"}`}
          style={{ "--metric-status-color": getTarColor(risk.tar) }}
          title={fullMetricTitle("TAR", risk.tar, { action: true })}
          onClick={boundaryOnly ? undefined : (e) => handleMetricClick(e, "tar")}
        >
          {risk.tar !== undefined ? `${Number(risk.tar).toFixed(1)}` : unavailableMetric}
        </span>
      )}
      {visibleColumns.observedReop && (
        <span
          className={`point-risk-metric${boundaryOnly ? "" : " point-risk-metric-clickable"}`}
          style={{ "--metric-status-color": higherIsBetterColor(risk.observedReop, Number(riskRequirements.reliability) || 85) }}
          title={fullMetricTitle("REOP at test-point TUR", risk.observedReop, {
            suffix: "%",
            action: true,
          })}
          onClick={boundaryOnly ? undefined : (e) => handleMetricClick(e, "observedreop")}
        >
          {formatMitigationPercent(risk.observedReop, 2)}
        </span>
      )}
      {visibleColumns.pfa && (
        <span
          className={`point-risk-metric${boundaryOnly ? "" : " point-risk-metric-clickable"}`}
          style={{ "--metric-status-color": getPfaColor(risk.pfa) }}
          title={fullMetricTitle("PFA", risk.pfa, {
            suffix: "%",
            action: true,
          })}
          onClick={boundaryOnly ? undefined : (e) => handleMetricClick(e, "pfa")}
        >
          {!boundaryOnly && risk.pfa !== undefined ? `${Number(risk.pfa).toFixed(2)}%` : unavailableMetric}

        </span>
      )}
      {visibleColumns.pfr && (
        <span
          className={`point-risk-metric${boundaryOnly ? "" : " point-risk-metric-clickable"}`}
          style={{ "--metric-status-color": getPfrColor(risk.pfr) }}
          title={fullMetricTitle("PFR", risk.pfr, { suffix: "%", action: true })}
          onClick={boundaryOnly ? undefined : (e) => handleMetricClick(e, "pfr")}
        >
          {!boundaryOnly && risk.pfr !== undefined ? `${Number(risk.pfr).toFixed(2)}%` : unavailableMetric}
        </span>
      )}
      {visibleColumns.maxReop && (
        <span
          className={`point-risk-metric${boundaryOnly ? "" : " point-risk-metric-clickable"}`}
          style={{ "--metric-status-color": higherIsBetterColor(risk.maxReop, Number(riskRequirements.reliability) || 85) }}
          title={fullMetricTitle("Maximum REOP", risk.maxReop, {
            suffix: "%",
            action: true,
          })}
          onClick={boundaryOnly ? undefined : (e) => handleMetricClick(e, "maxreop")}
        >
          {formatMitigationPercent(risk.maxReop, 2)}
        </span>
      )}
      {visibleColumns.trueReop && (
        <span
          className={`point-risk-metric${boundaryOnly ? "" : " point-risk-metric-clickable"}`}
          style={{ "--metric-status-color": higherIsBetterColor(risk.trueReop, Number(riskRequirements.reliability) || 85) }}
          title={fullMetricTitle("R_meas", risk.trueReop, { suffix: "%", action: true })}
          onClick={boundaryOnly ? undefined : (e) => handleMetricClick(e, "truereop")}
        >
          {formatMitigationPercent(risk.trueReop, 2)}
        </span>
      )}
      {visibleColumns.gbMult && (
        <span
          className={`point-metric point-risk-metric${boundaryOnly ? "" : " point-risk-metric-clickable"}`}
          title={fullMetricTitle("Guardband Multiplier", risk.gbMult, {
            suffix: "%",
            action: true,
          })}
          onClick={boundaryOnly ? undefined : (e) => handleMetricClick(e, "gbmult")}
        ><span className="point-metric-content">
          {risk.gbMult !== undefined ? `${Number(risk.gbMult).toFixed(2)}%` : unavailableMetric}
        </span></span>
      )}
      {visibleColumns.gbLow && (
        <span
          className={`point-metric${boundaryOnly ? "" : " point-risk-metric-clickable"}`}
          title={fullMetricTitle("Guardband Low Limit", risk.gbLow, { action: true })}
          onClick={boundaryOnly ? undefined : (e) => handleMetricClick(e, "gblow")}
        ><span className="point-metric-content">
          {risk.gbLow !== undefined ? formatSignificant(risk.gbLow, 4) : unavailableMetric}
        </span></span>
      )}
      {visibleColumns.gbHigh && (
        <span
          className={`point-metric${boundaryOnly ? "" : " point-risk-metric-clickable"}`}
          title={fullMetricTitle("Guardband High Limit", risk.gbHigh, { action: true })}
          onClick={boundaryOnly ? undefined : (e) => handleMetricClick(e, "gbhigh")}
        ><span className="point-metric-content">
          {risk.gbHigh !== undefined ? formatSignificant(risk.gbHigh, 4) : unavailableMetric}
        </span></span>
      )}
      {visibleColumns.gbPfa && (
        <span
          className={`point-risk-metric${boundaryOnly ? "" : " point-risk-metric-clickable"}`}
          style={{ "--metric-status-color": getPfaColor(risk.gbPfa) }}
          title={fullMetricTitle("PFA with Guardband", risk.gbPfa, {
            suffix: "%",
            action: true,
          })}
          onClick={boundaryOnly ? undefined : (e) => handleMetricClick(e, "gbpfa")}
        >
          {risk.gbPfa !== undefined ? `${Number(risk.gbPfa).toFixed(2)}%` : unavailableMetric}
        </span>
      )}
      {visibleColumns.gbPfr && (
        <span
          className={`point-risk-metric${boundaryOnly ? "" : " point-risk-metric-clickable"}`}
          style={{ "--metric-status-color": getPfrColor(risk.gbPfr) }}
          title={fullMetricTitle("PFR with Guardband", risk.gbPfr, {
            suffix: "%",
            action: true,
          })}
          onClick={boundaryOnly ? undefined : (e) => handleMetricClick(e, "gbpfr")}
        >
          {risk.gbPfr !== undefined ? `${Number(risk.gbPfr).toFixed(2)}%` : unavailableMetric}
        </span>
      )}
      {visibleColumns.gbCalInt && (
        <span
          className={`point-metric point-risk-metric${boundaryOnly ? "" : " point-risk-metric-clickable"}`}
          title={fullMetricTitle("Calibration Interval with Guard Banding", risk.gbCalInt, {
            action: true,
          })}
          onClick={boundaryOnly ? undefined : (e) => handleMetricClick(e, "gbcalint")}
        ><span className="point-metric-content">
          {formatMitigationNumber(risk.gbCalInt, 2)}
        </span></span>
      )}
      {visibleColumns.gbMeasRel && (
        <span
          className={`point-metric point-risk-metric${boundaryOnly ? "" : " point-risk-metric-clickable"}`}
          style={{ "--metric-status-color": higherIsBetterColor(risk.gbMeasRel, Number(riskRequirements.reliability) || 85) }}
          title={fullMetricTitle("Targeted REOP with GB", risk.gbMeasRel, {
            suffix: "%",
            action: true,
          })}
          onClick={boundaryOnly ? undefined : (e) => handleMetricClick(e, "gbmeasrel")}
        ><span className="point-metric-content">
          {formatMitigationPercent(risk.gbMeasRel, 2)}
        </span></span>
      )}
      {visibleColumns.noGbPfa && (
        <span
          className={`point-metric point-risk-metric${boundaryOnly ? "" : " point-risk-metric-clickable"}`}
          style={{ "--metric-status-color": getPfaColor(risk.noGbPfa) }}
          title={fullMetricTitle("PFA without GB", risk.noGbPfa, {
            suffix: "%",
            action: true,
          })}
          onClick={boundaryOnly ? undefined : (e) => handleMetricClick(e, "nogbpfa")}
        ><span className="point-metric-content">
          {formatMitigationPercent(risk.noGbPfa, 2)}
        </span></span>
      )}
      {visibleColumns.noGbPfr && (
        <span
          className={`point-metric point-risk-metric${boundaryOnly ? "" : " point-risk-metric-clickable"}`}
          style={{ "--metric-status-color": getPfrColor(risk.noGbPfr) }}
          title={fullMetricTitle("PFR without GB", risk.noGbPfr, {
            suffix: "%",
            action: true,
          })}
          onClick={boundaryOnly ? undefined : (e) => handleMetricClick(e, "nogbpfr")}
        ><span className="point-metric-content">
          {formatMitigationPercent(risk.noGbPfr, 2)}
        </span></span>
      )}
      {visibleColumns.noGbCalInt && (
        <span
          className={`point-metric point-risk-metric${boundaryOnly ? "" : " point-risk-metric-clickable"}`}
          title={fullMetricTitle(
            "Calibration Interval without Guard Banding",
            risk.noGbCalInt,
            { action: true },
          )}
          onClick={boundaryOnly ? undefined : (e) => handleMetricClick(e, "calint")}
        ><span className="point-metric-content">
          {formatMitigationNumber(risk.noGbCalInt, 2)}
        </span></span>
      )}
      {visibleColumns.noGbMeasRel && (
        <span
          className={`point-metric point-risk-metric${boundaryOnly ? "" : " point-risk-metric-clickable"}`}
          style={{ "--metric-status-color": higherIsBetterColor(risk.noGbMeasRel, Number(riskRequirements.reliability) || 85) }}
          title={fullMetricTitle("Targeted REOP without GB", risk.noGbMeasRel, {
            suffix: "%",
            action: true,
          })}
          onClick={boundaryOnly ? undefined : (e) => handleMetricClick(e, "measrel")}
        ><span className="point-metric-content">
          {formatMitigationPercent(risk.noGbMeasRel, 2)}
        </span></span>
      )}
      {POINT_REQUIREMENT_FIELDS.filter(field => visibleColumns[requirementColumn(field)]).map(field => <PointRequirementCell key={field.name} field={field} point={point} session={requirementSession} onSave={onSave} />)}
      {visibleTmdeColumns.map(column => {
        const entries = tmdeSpecifications.get(column.masterId) || [];
        return <span key={column.key} className="point-metric point-metric-list" title={entries.length ? column.label : `${column.label}: This TMDE is not used at this point.`}>
          <span className="point-metric-content">{entries.length ? entries.map(entry => {
            const text = column.kind === 'limits' ? entry.limits
              : entry.specification || (entry.range ? getCollapsedSpecRows(entry.range, entry.reference).join('; ') : 'Not Set');
            const detail = column.kind === 'limits' ? entry.reason || entry.fullLimits
              : entry.reason || formatRangeToleranceDetail(entry.range, entry.reference);
            return <span key={entry.key} className="point-metric-entry" title={detail}>
              {entries.length > 1 && entry.label && <strong>{entry.label}</strong>}{text}
            </span>;
          }) : BLANK}</span>
        </span>;
      })}
    </div>
  );
};
const SidebarPointRow = memoizedPointRow(SidebarPointItem, getPointRowGridTemplate);

// --- HELPER: Extract All Ranges from UUT ---
const getAllUutRanges = (uut) => {
  if (!uut) return [];
  const ranges = getInstrumentRangeRows(uut);

  // Add a display label for the sidebar using the same unit-symbol formatter as
  // the main analysis tables (degF -> °F, uV -> µV, Ohm -> Ω, etc.).
  const finalRanges = ranges.map((r, index) => {
    const rangeLabel = formatRangeLabel(r, { preferBounds: true });
    let label = rangeLabel;

    // Prepend Function Name if available
    if (r.functionName) {
      label = `${r.functionName}: ${label}`;
    }

    return { ...r, _id: index, _index: r._index ?? index, rangeLabel, label };
  });

  return finalRanges;
};



// --- HELPER COMPONENT: Sidebar Session Header (Inline Editing) ---
const SidebarSessionHeader = ({
  sessionData,
  onUpdate,
  isSessionInfoOpen,
  onSessionInfoOpenChange,
  isRequirementsOpen,
  onRequirementsOpenChange,
}) => {
  const [editingField, setEditingField] = useState(null);
  const [tempValue, setTempValue] = useState("");

  if (!sessionData) return null;

  const requirements = getPointRequirements(null, sessionData);
  const editableFieldOrder = [
    "name",
    "organization",
    "analyst",
    "document",
    "documentDate",
    ...(isRequirementsOpen ? [...RISK_INPUT_FIELDS, ...MITIGATION_INPUT_FIELDS] : []).map(field => `uncReq.${field.name}`),
  ];

  const valueForField = (field) =>
    field.startsWith("uncReq.")
      ? requirements[field.slice("uncReq.".length)]
      : sessionData[field];

  const startEdit = (e, field, val) => {
    e.stopPropagation();
    setEditingField(field);
    setTempValue(val ?? "");
  };

  const commitEdit = (nextField = null) => {
    if (editingField) {
      if (!editingField.startsWith("uncReq.")) {
        onUpdate({ ...sessionData, [editingField]: tempValue });
      }
    }
    setEditingField(nextField);
    if (nextField) setTempValue(valueForField(nextField) ?? "");
  };

  const handleKeyDown = (e) => {
    if (e.key === "Tab") {
      const currentIndex = editableFieldOrder.indexOf(editingField);
      const nextIndex = currentIndex + (e.shiftKey ? -1 : 1);
      const nextField = editableFieldOrder[nextIndex];
      if (nextField) {
        e.preventDefault();
        commitEdit(nextField);
      }
      return;
    }
    if (e.key === "Enter") {
      commitEdit();
    }
    if (e.key === "Escape") {
      setEditingField(null);
    }
  };

  const formatDate = (isoString) => {
    if (!isoString) return BLANK;
    const [y, m, d] = isoString.split("-");
    return `${m}/${d}/${y}`;
  };

  const updateRequirement = (field, value) => {
    const reqKey = field.slice("uncReq.".length);
    onUpdate({
      ...sessionData,
      uncReq: { ...(sessionData.uncReq || {}), [reqKey]: value },
    });
  };

  const renderEditableField = (field, value, label, inputType = "text", tooltip) => {
    const isRequirement = field.startsWith("uncReq.");
    const requirementName = isRequirement ? field.slice("uncReq.".length) : "";
    const unitSuffix = requirementName === "calInt" ? "mo." :
      ["uncertaintyConfidence", "measRelCalcAssumed", "reqPFA", "reliability"].includes(requirementName) ? "%" : "";
    const helpText = tooltip || `Edit ${label}`;
    return (
      // `field` is unique per row, so it doubles as the React key for the
      // requirement-list .map() (and is harmless for the fixed grid fields).
      <div className={`session-header-field${isRequirement ? " session-header-field--requirement" : ""}`} key={field}>
        <span className="session-header-label" title={helpText}>
          <span>{label}</span>
          {isRequirement && (
            <FontAwesomeIcon
              icon={faQuestionCircle}
              className="requirement-help-icon"
              aria-hidden="true"
            />
          )}
        </span>
        <span className="session-field-size" data-unit={unitSuffix}>
          {/* The same text mirror sizes read/edit states. Focus never changes
              the box; typing alone grows it, without clipping adjacent fields. */}
          <span className="session-field-size-text" aria-hidden="true">{inputType === "date" ? (formatDate(value) === BLANK ? "mm/dd/yyyy" : formatDate(value)) : `${(editingField === field && !isRequirement ? tempValue : value) ?? BLANK}${unitSuffix === "mo." ? " " : ""}${unitSuffix}`}</span>
        {editingField === field ? (
          <input
            type={inputType}
            autoFocus
            value={isRequirement ? value ?? "" : tempValue}
            aria-label={label}
            title={helpText}
            onChange={(e) => {
              if (isRequirement) {
                updateRequirement(field, e.target.value);
              } else {
                setTempValue(e.target.value);
              }
            }}
            onBlur={() => commitEdit()}
            onKeyDown={handleKeyDown}
            onClick={(e) => e.stopPropagation()}
            className="session-header-input"
            inputMode={isRequirement ? "decimal" : undefined}
          />
        ) : (
          <div
            onClick={(e) => startEdit(e, field, value)}
            onFocus={(e) => startEdit(e, field, value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") startEdit(e, field, value);
            }}
            role="button"
            tabIndex={0}
            className="session-header-value"
            title={helpText}
          >
            {inputType === "date" ? formatDate(value) : value === "" || value == null ? BLANK : `${value}${unitSuffix === "mo." ? " " : ""}${unitSuffix}`}
          </div>
        )}
        </span>
      </div>
    );
  };

  return (
    <div className="sidebar-session-header-organic" data-tour="session-information">
      <div className="session-collapsible-block session-info-block">
        <button
          type="button"
          className="session-section-toggle"
          onClick={(e) => {
            e.stopPropagation();
            onSessionInfoOpenChange(!isSessionInfoOpen);
          }}
          aria-expanded={isSessionInfoOpen}
        >
          <span>Session Info</span>
          <FontAwesomeIcon icon={isSessionInfoOpen ? faChevronDown : faChevronRight} />
        </button>

        {isSessionInfoOpen && (
          <div className="session-info-content">
            {/* TITLE / NAME */}
            <div className="session-field-size session-field-size--name">
              <span className="session-field-size-text" aria-hidden="true">{(editingField === "name" ? tempValue : sessionData.name) || "Untitled Session"}</span>
              {editingField === "name" ? (
                <input
                  autoFocus
                  aria-label="Session Name"
                  value={tempValue}
                  onChange={(e) => setTempValue(e.target.value)}
                  onBlur={() => commitEdit()}
                  onKeyDown={handleKeyDown}
                  onClick={(e) => e.stopPropagation()}
                  className="session-header-input session-header-name-input"
                  placeholder="Session Name"
                />
              ) : (
                <div
                  onClick={(e) => startEdit(e, "name", sessionData.name)}
                  onFocus={(e) => startEdit(e, "name", sessionData.name)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      startEdit(e, "name", sessionData.name);
                    }
                  }}
                  role="button"
                  tabIndex={0}
                  className="session-header-value session-header-name"
                  title="Edit Session Name"
                >
                  {sessionData.name || "Untitled Session"}
                </div>
              )}
            </div>

            {/* 2x2 GRID FOR ORG, ANALYST, DOC, DATE */}
            <div className="session-header-grid">
              {renderEditableField("organization", sessionData.organization, "Organization")}
              {renderEditableField("analyst", sessionData.analyst, "Analyst")}
              {renderEditableField("document", sessionData.document, "Doc ID")}
              {renderEditableField(
                "documentDate",
                sessionData.documentDate,
                "Document Date",
                "date",
              )}
            </div>
          </div>
        )}
      </div>
      <div className="session-default-inputs" data-tour="session-requirements">
        <button type="button" className="session-section-toggle" aria-expanded={isRequirementsOpen}
          onClick={event => { event.stopPropagation(); onRequirementsOpenChange(!isRequirementsOpen); }}>
          <span>Risk &amp; Mitigation Inputs</span><FontAwesomeIcon icon={isRequirementsOpen ? faChevronDown : faChevronRight} />
        </button>
        {isRequirementsOpen && <div className="session-default-input-fields" aria-label="Default Risk & Mitigation Inputs">
          {[...RISK_INPUT_FIELDS, ...MITIGATION_INPUT_FIELDS].map(field =>
            renderEditableField(`uncReq.${field.name}`, requirements[field.name], field.label, "text", field.tooltip))}
        </div>}
      </div>
    </div>
  );
};

function App({ showThemeToggle = false, AcShuntImportTool = null, headerExtras = null }) {
  useSelectInputText();
  useCommaNumberInput();
  usePointBreakdownCursor();
  const canDemoteSharedInstruments = useInstrumentReviewAccess();
  const confirmRecordDeletes = useConfirmRecordDeletes();
  const workbenchIssues = useWorkbenchIssues();
  const {
    sessions,
    sessionsLoaded,
    sessionLoadIssue,
    retrySessionLoad,
    dismissSessionLoadIssue,
    instruments,
    customEquations,
    loadCustomEquations,
    customEquationsLoadState,
    saveCustomEquation,
    deleteCustomEquation,
    bugReports,
    loadBugReports,
    bugReportsLoadState,
    saveInstrument,
    libraryDraftRows,
    changeLibraryDrafts,
    reconcileSyncedInstrument,
    refreshInstrumentLibrary,
    instrumentLibraryError,
    saveBugReport,
    deleteBugReport,
    deleteInstrument,
    selectedSessionId,
    setSelectedSessionId,
    selectedTestPointId,
    setSelectedTestPointId,
    currentSessionData,
    currentTestPoints,
    defaultTestPoint,
    addSession,
    deleteSession,
    updateSession,
    updateSessionCustomUnits,
    updateSessionNotes,
    undoLastSessionChange,
    redoLastSessionChange,
    recordHistoryAction,
    importSession,
    saveTestPoint,
    updateTestPointData,
    decrementTmdeQuantity,
    loadSessionImages,
  } = useSessionManager();

  // Theme + toasts are provided by the workbench shell (global light/dark
  // toggle in WorkbenchTopBar; toast stack at the shell root). The module no
  // longer owns its own dark-mode/theme state or a local toast.
  const { theme, toggleTheme } = useTheme();
  const isDarkMode = theme === "dark";

  const [isToleranceModalOpen, setIsToleranceModalOpen] = useState(false);

  const [breakdownPoint, setBreakdownPoint] = useState(null);
  const [infoModalPoint, setInfoModalPoint] = useState(null);
  const [confirmationModal, setConfirmationModal] = useState(null);
  const [appNotification, setAppNotification] = useState(null);
  const [contextMenu, setContextMenu] = useState(null);
  const [unresolvedToleranceModal, setUnresolvedToleranceModal] =
    useState(null);

  const [isConverterOpen, setIsConverterOpen] = useState(false);
  const [isTraceabilityOpen, setIsTraceabilityOpen] = useState(false);

  // Instrument Manager Modal State
  // We use this boolean to open the modal in 'library' mode from the Tools menu.
  // Editing specific instances (UUT/TMDE) is handled via handlers passed to Analysis.
  const [isInstrumentBuilderOpen, setIsInstrumentBuilderOpen] = useState(() => {
    const draft = readEditorDraft("open-instrument-builder");
    return Boolean(draft && draft.mode !== "library");
  });
  const [instrumentModalConfig, setInstrumentModalConfig] = useState(() => readEditorDraft("open-instrument-builder") || {
    mode: "library",
    data: null,
    associateToPointId: null,
  });
  useEffect(() => {
    // The library saves inline; reopening it is a user action, not draft recovery.
    if (isInstrumentBuilderOpen && instrumentModalConfig.mode !== "library") saveEditorDraft("open-instrument-builder", instrumentModalConfig);
    else clearEditorDraft("open-instrument-builder");
  }, [isInstrumentBuilderOpen, instrumentModalConfig]);

  const [isBugReportOpen, setIsBugReportOpen] = useState(false);
  const [isWalkthroughOpen, setIsWalkthroughOpen] = useState(false);
  const walkthroughAutoStartedRef = useRef(false);

  useEffect(() => {
    if (
      !sessionsLoaded ||
      sessionLoadIssue ||
      sessions.length > 0 ||
      walkthroughAutoStartedRef.current
    ) return;

    // Mark this only when onboarding truly starts. Previously a successful
    // load with existing sessions consumed the one-time check, so deleting
    // the final session later left the user on an empty workspace with no
    // guidance.
    walkthroughAutoStartedRef.current = true;
    setIsWalkthroughOpen(true);
  }, [sessions.length, sessionsLoaded, sessionLoadIssue]);

  const [sessionImageCache, setSessionImageCache] = useState(new Map());
  const [riskResults, setRiskResults] = useState(null);
  // A risk metric key (e.g. "pfa", "gbpfa") requested from a sidebar row click.
  // Analysis opens the matching breakdown once the clicked point becomes active
  // and its riskResults are computed, then clears this.
  const [pendingRiskBreakdown, setPendingRiskBreakdown] = useState(null);

  const [hadStoredUiSizingAtMount] = useState(hasStoredUiSizingPreferences);
  const [sidebarWidth, setSidebarWidth] = useState(() => {
    const saved = readUiSizingPreferences().sidebarWidth;
    return Number.isFinite(saved) ? saved : 550;
  });
  const [workspacePane, setWorkspacePane] = useState(() => readUiSizingPreferences().workspacePane === "points" ? "points" : "split");
  const [sidebarAutoFit, setSidebarAutoFit] = useState(() => readUiSizingPreferences().sidebarAutoFit || false);
  const [instrumentAutoFit, setInstrumentAutoFit] = useState(() => readUiSizingPreferences().instrumentAutoFit || false);
  const [isSessionInfoOpen, setIsSessionInfoOpen] = useState(true);
  const [isRequirementsOpen, setIsRequirementsOpen] = useState(true);
  const [analysisMode, setAnalysisMode] = useState("overview");
  const analysisScrollPositionsRef = useRef({});
  const lastSelectedPointBySessionRef = useRef({});
  usePageExitRecovery();
  useWorkspaceScrollRecovery(selectedSessionId, selectedTestPointId, analysisMode);
  const [showContribution, setShowContribution] = useState(true);
  const [scopedZoomLevels, setScopedZoomLevels] = useState(
    () => readUiSizingPreferences().scopedZoomLevels || {},
  );
  // Measurement point columns the user has dragged to a width of their own.
  const [sidebarColumnWidths, setSidebarColumnWidths] = useState(
    () => readUiSizingPreferences().sidebarColumnWidths || {},
  );
  const [loadedPreferencesSessionId, setLoadedPreferencesSessionId] =
    useState(null);
  // The flex row that holds the sidebar + main pane. The resize math measures
  // the pointer against this element's box (not the viewport) so the divider
  // tracks the cursor exactly regardless of the container's padding or the
  // vertical scrollbar width — which differs between a browser (classic
  // scrollbars reserve width) and Electron (overlay scrollbars reserve none).
  const resultsContainerRef = useRef(null);
  const zoomRootRef = useRef(null);

  // --- SIDEBAR PREFERENCES ---
  const [sidebarColumns, setSidebarColumns] = useState(() => normalizeSidebarColumns({ ...DEFAULT_SIDEBAR_COLUMNS, ...readPointColumnDefaults().columns }));
  const [sidebarColumnOrder, setSidebarColumnOrder] = useState(() => normalizeSidebarColumnOrder(readPointColumnDefaults().order));
  const viewHistory = useRef(null);
  const pendingViewEdit = useRef(null);
  const viewEditSequence = useRef(0);
  viewHistory.current = {
    sessionId: selectedSessionId,
    values: { sidebarColumns, sidebarColumnOrder, sidebarColumnWidths, sidebarWidth, workspacePane,
      sidebarAutoFit, instrumentAutoFit, isSessionInfoOpen, isRequirementsOpen, showContribution, scopedZoomLevels },
    setters: { sidebarColumns: setSidebarColumns, sidebarColumnOrder: setSidebarColumnOrder, sidebarColumnWidths: setSidebarColumnWidths,
      sidebarWidth: setSidebarWidth, workspacePane: setWorkspacePane, sidebarAutoFit: setSidebarAutoFit, instrumentAutoFit: setInstrumentAutoFit,
      isSessionInfoOpen: setIsSessionInfoOpen, isRequirementsOpen: setIsRequirementsOpen, showContribution: setShowContribution, scopedZoomLevels: setScopedZoomLevels },
  };
  const restoreView = useCallback((patch, owner) => {
    const current = viewHistory.current;
    const inactivePreferences = {};
    for (const [key, value] of Object.entries(patch)) {
      if (owner !== current.sessionId && ["sidebarColumns", "sidebarColumnOrder", "isSessionInfoOpen", "isRequirementsOpen", "showContribution"].includes(key)) {
        inactivePreferences[key] = value;
      } else {
        current.values[key] = value;
        current.setters[key](value);
      }
    }
    if (Object.keys(inactivePreferences).length) {
      const preferences = { ...readUiPreferences(owner), ...inactivePreferences };
      try { localStorage.setItem(getUiPreferencesStorageKey(owner), JSON.stringify(preferences)); }
      catch (error) { console.warn("Unable to restore inactive session layout", error); }
    }
  }, []);
  // Capture explicit user edits only. A column drop can both enable a column
  // and reorder it in the same event; commit those setters as one undo step.
  const editView = useCallback((patch, groupKey) => {
    const { values, sessionId } = viewHistory.current;
    const before = {}, after = {};
    for (const [key, update] of Object.entries(patch)) {
      before[key] = values[key];
      after[key] = typeof update === "function" ? update(values[key]) : update;
    }
    if (Object.keys(after).every(key => Object.is(before[key], after[key]))) return;
    const pending = pendingViewEdit.current ||= {
      before: {}, after: {}, owner: sessionId, groupKey: groupKey || `view:${++viewEditSequence.current}`,
    };
    pending.before = { ...before, ...pending.before };
    Object.assign(pending.after, after);
    restoreView(after, sessionId);
  }, [restoreView]);
  useLayoutEffect(() => {
    const edit = pendingViewEdit.current;
    if (!edit) return;
    pendingViewEdit.current = null;
    recordHistoryAction(edit.before, edit.after, patch => restoreView(patch, edit.owner), edit.groupKey);
  });
  const resetWorkspaceSizes = useCallback(() => {
    const defaults = { sidebarWidth: 550, workspacePane: "split", sidebarAutoFit: false,
      instrumentAutoFit: false, sidebarColumnWidths: {}, scopedZoomLevels: {} };
    const previous = Object.fromEntries(Object.keys(defaults).map(key => [key, viewHistory.current.values[key]]));
    const savedSizes = {};
    try {
      const keys = Object.keys(localStorage).filter(key =>
        key.startsWith("uncertalytics:budget-column-widths:v1:") ||
        /^uncertalytics:.*:instrument-(?:column-widths|table-height):v\d+$/.test(key));
      for (const key of keys) {
        const value = localStorage.getItem(key);
        if (value !== null) savedSizes[key] = value;
      }
    } catch { /* Visible panes can still be resized with storage disabled. */ }
    const restore = ({ layout, sizes }) => {
      restoreView(layout, viewHistory.current.sessionId);
      try {
        for (const key of Object.keys(savedSizes)) {
          if (sizes[key] == null) localStorage.removeItem(key);
          else localStorage.setItem(key, sizes[key]);
        }
      } catch { /* The reset event also updates mounted tables. */ }
      window.dispatchEvent(new CustomEvent(TABLE_SIZE_RESET_EVENT, { detail: { sizes } }));
    };
    const next = { layout: defaults, sizes: {} };
    recordHistoryAction({ layout: previous, sizes: savedSizes }, next, restore, `layout-reset:${++viewEditSequence.current}`);
    restore(next);
  }, [recordHistoryAction, restoreView]);
  // Keep explicitly enabled columns visible even if their current values are
  // blank. Hiding Section in that state made its filter appear broken and
  // prevented users from entering the first section value.
  const tmdeColumnDefinitions = useMemo(() => getTmdePointColumns(currentSessionData?.tmdes), [currentSessionData?.tmdes]);
  const visibleSidebarColumns = useMemo(() => availableTmdePointColumns(sidebarColumns, tmdeColumnDefinitions), [sidebarColumns, tmdeColumnDefinitions]);
  // Reactive per-point risk metrics for the sidebar columns. Recomputed purely
  // in memory (no DB hits) whenever the points or the session's requirements /
  // shared tolerance change, so every row reflects the latest inputs without
  // needing to be clicked (#1).
  // Guardband is iterative/expensive, so only compute it for the sidebar when at
  // least one guardband column is actually enabled in the filter.
  const mitigationColumnsEnabled =
    sidebarColumns.gbPfa ||
    sidebarColumns.gbPfr ||
    sidebarColumns.gbMult ||
    sidebarColumns.gbLow ||
    sidebarColumns.gbHigh ||
    sidebarColumns.gbCalInt ||
    sidebarColumns.gbMeasRel ||
    sidebarColumns.noGbPfa ||
    sidebarColumns.noGbPfr ||
    sidebarColumns.noGbCalInt ||
    sidebarColumns.noGbMeasRel;
  const evaluatePointRisks = useMemo(() => createPerSessionCache(createRiskEvaluationCache), []);
  const { metrics: pointRiskMap, statuses: pointRiskStatusMap, uncertainties: pointUncertaintyMap } = useMemo(
    () =>
      evaluatePointRisks(
        currentTestPoints,
        currentSessionData,
        mitigationColumnsEnabled,
      ),
    [evaluatePointRisks, currentTestPoints, currentSessionData, mitigationColumnsEnabled],
  );

  const evaluatePointDiagnostics = useMemo(() => createPerSessionCache(() => createIndependentPointCache(
    (point, session, riskMetrics, riskStatus, visibleColumns) =>
      getPointDiagnosticEntries(point, session || {}, { riskMetrics, riskStatus, visibleColumns }),
  )), []);
  const pointDiagnosticsMap = useMemo(
    () => Object.fromEntries(evaluatePointDiagnostics(currentTestPoints, currentSessionData,
      point => [pointRiskMap[point.id], pointRiskStatusMap[point.id], sidebarColumns])),
    [evaluatePointDiagnostics, currentTestPoints, currentSessionData, pointRiskMap, pointRiskStatusMap, sidebarColumns],
  );

  const evaluateSidebarPoints = useMemo(() => createPerSessionCache(() => createIndependentPointCache((point, session) => ({
    tmdeLimits: computePointTmdeLimits(point, session),
    resolution: pointDisplayResolution(point, session),
    requirements: getPointRequirements(point, session),
  }))), []);
  const sidebarPointData = useMemo(() => evaluateSidebarPoints(currentTestPoints, currentSessionData),
    [evaluateSidebarPoints, currentTestPoints, currentSessionData]);

  const sidebarAutoWidths = useSidebarAutoWidths(resultsContainerRef);
  const sidebarRenderedColumnWidths = useMemo(
    () => ({
      ...sidebarAutoWidths,
      ...getSidebarRiskColumnWidths(sidebarColumnWidths),
      // A pinned width must still accommodate an open value editor. Auto sizing
      // is transient, so closing it restores the saved or collapsed width.
      value: Math.max(sidebarAutoWidths.value || 0, sidebarColumnWidths.value || 0),
    }),
    [sidebarAutoWidths, sidebarColumnWidths],
  );

  // Measurement-point chronology is authored by the user. Never reorder it as
  // a side effect of clicking a header; qualifiers such as 1, 2, 10 are values,
  // not an instruction to rewrite the procedure order.
  const sortSidebarPoints = useCallback((points) => [...points], []);

  // Drag the divider at a column's right edge to size it, the way the UUT and
  // TMDE tables resize. Only the dragged column is pinned; the rest keep their
  // default track sizing, and a double-click hands a column back to it.
  const beginSidebarColumnResize = usePointerResize();
  const startSidebarColumnResize = useCallback((event, key) => {
    if (event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();
    const cell = event.currentTarget.closest(".sidebar-column-header-cell");
    const startWidth =
      cell?.getBoundingClientRect().width || getSidebarColumnMinWidth(key);
    const startX = event.clientX;
    const original = viewHistory.current.values.sidebarColumnWidths;
    let finalWidths = original;
    const handleMove = (moveEvent) => {
      const next = Math.max(
        getSidebarColumnMinWidth(key),
        Math.round(startWidth + (moveEvent.clientX - startX)),
      );
      if (finalWidths[key] !== next) {
        finalWidths = { ...finalWidths, [key]: next };
        setSidebarColumnWidths(finalWidths);
      }
    };
    beginSidebarColumnResize(event, { onMove: handleMove, onFinish: () => {
      if (original[key] !== finalWidths[key]) {
        recordHistoryAction(original, finalWidths, setSidebarColumnWidths, `column-width:${++viewEditSequence.current}`);
      }
    } });
  }, [beginSidebarColumnResize, recordHistoryAction]);

  const resetSidebarColumnWidth = useCallback((key) => {
    editView({ sidebarColumnWidths: current => {
      if (!(key in current)) return current;
      const next = { ...current };
      delete next[key];
      return next;
    } });
  }, [editView]);

  const renderSidebarColumnHeader = useCallback(
    (key, label, { title = label, className = "" } = {}) => {
      const align = "center";
      return (
        <div
          key={key}
          className={`sidebar-column-header-cell sidebar-column-header-cell--${key} ${className}`}
        >
          <span
            data-sidebar-header={key}
            className={`sidebar-sort-header sidebar-sort-header--${key}`}
            title={title}
            style={{ textAlign: align }}
          >
            <span>{label}</span>
          </span>
          <span
            className="sidebar-column-resizer"
            role="separator"
            aria-orientation="vertical"
            aria-label={`Resize ${title} column`}
            title={`Drag to resize ${title}. Double-click to reset.`}
            onPointerDown={(event) => startSidebarColumnResize(event, key)}
            onDoubleClick={() => resetSidebarColumnWidth(key)}
            onClick={(event) => event.stopPropagation()}
          />
        </div>
      );
    },
    [
      resetSidebarColumnWidth,
      startSidebarColumnResize,
    ],
  );


  const [isGlobalExpanded, setIsGlobalExpanded] = useState(false);

  const beginWorkspaceResize = usePointerResize();
  const startResizing = event => {
    if (event.button !== 0) return;
    const container = resultsContainerRef.current;
    const divider = event.currentTarget;
    const sidebar = container.querySelector(".results-sidebar");
    const startX = event.clientX;
    const scale = container.getBoundingClientRect().width / container.offsetWidth || 1;
    const startWidth = sidebar.getBoundingClientRect().width / scale;
    const style = getComputedStyle(container);
    const innerWidth = container.clientWidth - (parseFloat(style.paddingLeft) || 0) - (parseFloat(style.paddingRight) || 0);
    const maxWidth = Math.min(1800, innerWidth - divider.offsetWidth - 320);
    let width;
    divider.focus({ preventScroll: true });
    divider.classList.add("is-dragging");
    // Move only the divider during the gesture. Relaying each pointer event to
    // the workspace would reflow every visible point, table and equation.
    beginWorkspaceResize(event, {
      onMove: next => {
        if (next.clientX === startX && width === undefined) return;
        width = Math.max(300, Math.min(maxWidth, startWidth + (next.clientX - startX) / scale));
        divider.style.transform = `translateX(${width - startWidth}px)`;
      },
      onFinish: () => {
        divider.classList.remove("is-dragging");
        divider.style.removeProperty("transform");
        if (width === undefined) return;
        editView({ workspacePane: "split", sidebarAutoFit: false, instrumentAutoFit: false, sidebarWidth: width });
      },
    });
  };

  // Unified button handler
  const handleToggleExpandAll = () => {
    if (isGlobalExpanded) {
      // Collapse Logic
      setExpandedFunctions(new Set());
      setExpandedUuts(new Set());
      setIsGlobalExpanded(false);
    } else {
      // Expand Logic
      const allFunctionIds = new Set(sidebarData.map((fn) => fn.id));
      const allUutKeys = new Set();

      sidebarData.forEach((fn) => {
        fn.uutGroups.forEach((group) => {
          allUutKeys.add(`${fn.id}::${group.id}`);
        });
      });

      setExpandedFunctions(allFunctionIds);
      setExpandedUuts(allUutKeys);
      setIsGlobalExpanded(true);
    }
  };

  const [isColumnMenuOpen, setIsColumnMenuOpen] = useState(false);
  const columnMenuRef = useRef(null);
  const [columnMenuPosition, setColumnMenuPosition] = useState(null);
  const moveColumnMenu = position => {
    recordHistoryAction(columnMenuPosition, position, setColumnMenuPosition, `column-menu-position:${++viewEditSequence.current}`);
    setColumnMenuPosition(position);
  };

  useEffect(() => {
    const handleClickOutside = (event) => {
      if (
        columnMenuRef.current &&
        !columnMenuRef.current.contains(event.target) &&
        !event.target.closest?.(".sidebar-filter-dropdown")
      ) {
        setIsColumnMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  // --- SELECTION & VIRTUAL STATE ---
  const [selectedUutId, setSelectedUutId] = useState(null);
  const [virtualPoint, setVirtualPoint] = useState(null);
  const [activeRangeIndices, setActiveRangeIndices] = useState({});

  // --- SIDEBAR EXPANSION STATE (Simple accordion control) ---
  // expandedFunctions holds function keys; expandedUuts holds composite
  // `${functionKey}::${uutId}` keys so the same UUT under two functions expands
  // independently.
  const [expandedFunctions, setExpandedFunctions] = useState(new Set());
  const [expandedUuts, setExpandedUuts] = useState(new Set());
  // Instrument Overview and a point's Detailed View intentionally remember
  // independent function accordion state. Detailed View may collapse unrelated
  // functions automatically; that must never leak back into the overview.
  // Both states live above TestPointDetailView's keyed remount boundary so they
  // survive point and tab navigation.
  const [
    collapsedOverviewInstrumentFunctionKeys,
    setCollapsedOverviewInstrumentFunctionKeys,
  ] = useState(new Set());
  const [
    collapsedDetailInstrumentFunctionKeys,
    setCollapsedDetailInstrumentFunctionKeys,
  ] = useState(new Set());

  // Tracks which UUT "folder" was clicked in the sidebar to enforce context
  const [selectedTestPointContextUutId, setSelectedTestPointContextUutId] =
    useState(null);

  // ---  Table Selection State ---
  const [selectedTablePointIds, setSelectedTablePointIds] = useState([]);

  // --- NEW: Sidebar Multi-Select State ---
  const [selectedSidebarPointIds, setSelectedSidebarPointIds] = useState([]);
  const [dismissedPointId, setDismissedPointId] = useState(null);
  const highlightedActivePointId = selectedTestPointId !== dismissedPointId || selectedSidebarPointIds.includes(selectedTestPointId)
    ? selectedTestPointId : null;
  useEffect(() => { setDismissedPointId(null); }, [selectedTestPointId]);
  const [selectedPointArea, setSelectedPointArea] = useState(null);
  useEffect(() => {
    const deselectArea = event => {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      if (document.querySelector('.instrument-library-window:not([hidden])[data-library-escape="true"]')) return;
      // Instrument tables collapse expanded specifications on Escape. Keep
      // the current point/context mounted until that workspace handles it.
      if (document.querySelector('[data-budget-instrument-specifications-expanded="true"], [data-overview-instrument-specifications-expanded="true"]')) return;
      // Clear the row highlight while keeping the open budget and its UUT context.
      if (event.target.closest?.('input, textarea, select, [aria-haspopup], .sidebar-resizer, [contenteditable="true"], [role="dialog"], [role="listbox"], [role="menu"]')) return;
      setDismissedPointId(selectedTestPointId);
      setSelectedUutId(null);
      setCurrentUutSelection([]);
      setSidebarSelectionAnchor(null);
      setSelectedPointArea(null);
      setSelectedSidebarPointIds([]);
      setSelectedTablePointIds([]);
    };
    window.addEventListener("keydown", deselectArea, true);
    return () => window.removeEventListener("keydown", deselectArea, true);
  }, [selectedTestPointId]);
  useEffect(() => {
    const clear = event => { if (["instruments", "library"].includes(event.detail?.owner)) { setSelectedPointArea(null); setSelectedSidebarPointIds([]); setSelectedTablePointIds([]); setSelectedUutId(null); if (event.detail.owner === "library") setCurrentUutSelection([]); } };
    window.addEventListener(WORKSPACE_SELECTION_EVENT, clear);
    document.addEventListener("mouseover", exposeDecimalOnHover);
    return () => { window.removeEventListener(WORKSPACE_SELECTION_EVENT, clear); document.removeEventListener("mouseover", exposeDecimalOnHover); };
  }, []);
  // Anchor for shift-click range selection. Context disambiguates a point that
  // is rendered under more than one UUT branch.
  const [sidebarSelectionAnchor, setSidebarSelectionAnchor] = useState(null);
  // Id of a just-quick-added direct point whose sidebar row should open straight
  // into value-edit. SidebarPointItem consumes it on mount, then App clears it.
  const [pendingValueEditPointId, setPendingValueEditPointId] = useState(null);
  const [pendingSharedFieldEdit, setPendingSharedFieldEdit] = useState(null);
  const [pendingPointValueAdvance, setPendingPointValueAdvance] = useState(null);
  // Function headers own point creation now that UUT folder rows are gone.
  // When a function exposes more than one range unit, the quick-add button
  // pauses here so the new direct/derived point can be attached to an explicit
  // unit instead of silently choosing the first range.
  const [pendingPointUnitChoice, setPendingPointUnitChoice] = useState(null);
  const [newSidebarArea, setNewSidebarArea] = useState(null);
  const sidebarAreaAnchorRef = useRef(null);
  useEffect(() => {
    if (newSidebarArea === null) return;
    const dismiss = event => {
      if (!event.target.closest?.(".sidebar-add-area-controls") && !sidebarAreaAnchorRef.current?.contains(event.target)) setNewSidebarArea(null);
    };
    document.addEventListener("pointerdown", dismiss);
    return () => document.removeEventListener("pointerdown", dismiss);
  }, [newSidebarArea]);
  const handleAddSidebarArea = () => {
    const name = (newSidebarArea || "").trim();
    if (!name) return;
    const key = makeMeasurementAreaKey(name);
    const existing = currentSessionData.measurementAreaGroups || [];
    if (!existing.some(area => makeMeasurementAreaKey(area.name) === key)) {
      updateSession({ ...currentSessionData, measurementAreaGroups: [...existing, { name, unit: "", color: newMeasurementAreaColor(currentSessionData) }] });
    }
    setExpandedFunctions(previous => new Set(previous).add(key));
    setNewSidebarArea(null);
  };

  const [openFunctionSettingsId, setOpenFunctionSettingsId] = useState(null);
  const pointSettingsAnchorRef = useRef(null);
  const pointUnitAnchorRef = useRef(null);

  useEffect(() => {
    if (!pendingPointUnitChoice) return undefined;
    const closePicker = (event) => {
      if (event.target?.closest?.(".point-unit-picker")) return;
      setPendingPointUnitChoice(null);
    };
    document.addEventListener("pointerdown", closePicker);
    return () => document.removeEventListener("pointerdown", closePicker);
  }, [pendingPointUnitChoice]);

  useEffect(() => {
    if (!openFunctionSettingsId) return undefined;
    const closeSettings = (event) => {
      if (event.target?.closest?.(".function-point-settings, .function-point-settings-menu")) return;
      setOpenFunctionSettingsId(null);
    };
    document.addEventListener("pointerdown", closeSettings);
    return () => document.removeEventListener("pointerdown", closeSettings);
  }, [openFunctionSettingsId]);

  // --- Global UUT Selection State ---
  const [currentUutSelection, setCurrentUutSelection] = useState([]);

  useEffect(() => {
    if (
      !selectedSessionId ||
      loadedPreferencesSessionId !== selectedSessionId
    ) {
      return;
    }

    const preferences = {
      sidebarColumns,
      sidebarColumnOrder,
      isSessionInfoOpen,
      isRequirementsOpen,
      isGlobalExpanded,
      expandedFunctions: Array.from(expandedFunctions),
      expandedUuts: Array.from(expandedUuts),
      collapsedOverviewInstrumentFunctionKeys: Array.from(
        collapsedOverviewInstrumentFunctionKeys,
      ),
      collapsedDetailInstrumentFunctionKeys: Array.from(
        collapsedDetailInstrumentFunctionKeys,
      ),
      activeRangeIndices,
      analysisMode,
      showContribution,
    };

    try {
      window.localStorage.setItem(
        getUiPreferencesStorageKey(selectedSessionId),
        JSON.stringify(preferences),
      );
    } catch (error) {
      console.warn("Unable to save uncertainty UI preferences", error);
    }
  }, [
    activeRangeIndices,
    analysisMode,
    collapsedDetailInstrumentFunctionKeys,
    collapsedOverviewInstrumentFunctionKeys,
    expandedFunctions,
    expandedUuts,
    isGlobalExpanded,
    isRequirementsOpen,
    isSessionInfoOpen,
    loadedPreferencesSessionId,
    selectedSessionId,
    showContribution,
    sidebarColumns,
    sidebarColumnOrder,
  ]);

  useEffect(() => {
    // Give an existing session-scoped layout one chance to migrate into the
    // new user-wide store before writing defaults on first launch.
    if (!hadStoredUiSizingAtMount && !loadedPreferencesSessionId) return;
    try {
      window.localStorage.setItem(
        userStorageKey(UNCERTAINTY_UI_SIZING_KEY),
        JSON.stringify({ sidebarWidth, workspacePane, sidebarAutoFit, instrumentAutoFit, scopedZoomLevels, sidebarColumnWidths, resultsScaleVersion: 2 }),
      );
    } catch (error) {
      console.warn("Unable to save uncertainty sizing preferences", error);
    }
  }, [
    hadStoredUiSizingAtMount,
    loadedPreferencesSessionId,
    sidebarWidth,
    workspacePane,
    sidebarAutoFit,
    instrumentAutoFit,
    scopedZoomLevels,
    sidebarColumnWidths,
  ]);

  useEffect(() => {
    const root = zoomRootRef.current;
    if (!root) return undefined;
    const releaseTextSelection = preserveTableTextSelection(root);

    const applyZoomLevels = () => {
      root.querySelectorAll(SCOPED_ZOOM_SURFACE_SELECTOR).forEach((surface) => {
        const key = getScopedZoomKey(surface);
        // Honor a previously saved per-table scale once; subsequent edits write
        // the shared family key so existing and newly mounted tables agree.
        const legacyZoom = ["budget-results", "budget-table"].includes(key)
          ? Object.entries(scopedZoomLevels).find(([savedKey]) => savedKey.startsWith(`${key}:`))?.[1]
          : undefined;
        const zoom = scopedZoomLevels[key] || legacyZoom || getDefaultScopedZoom(key);
        const contents = getScopedZoomContents(surface);
        if (contents.length === 0) return;

        if (surface.dataset.zoomLevel !== String(zoom)) surface.dataset.zoomLevel = String(zoom);
        contents.forEach((content) => {
          const physical = physicalScopedZoom(key, zoom);
          if (content.style.zoom !== String(physical)) content.style.zoom = String(physical);
          if (content.style.getPropertyValue("--scoped-content-zoom") !== String(physical)) {
            content.style.setProperty("--scoped-content-zoom", String(physical));
          }
        });
      });
    };

    applyZoomLevels();
    // The instrument table repaints its action strip and selection outline
    // while scrolling and hovering. Neither can contain a zoomed table.
    const observer = new MutationObserver(records => {
      if (records.some(({ target }) => !target.closest?.(".instrument-action-surfaces, .instrument-selection-outline, .point-selection-outline"))) applyZoomLevels();
    });
    observer.observe(root, { childList: true, subtree: true });
    return () => { releaseTextSelection(); observer.disconnect(); };
  }, [scopedZoomLevels]);

  // --- CLIPBOARD STATE ---
  const [clipboardPoint, setClipboardPoint] = useState(null);
  const [clipboardUut, setClipboardUut] = useState(null);
  const [clipboardBudget, setClipboardBudget] = useState(null);
  const [clipboardPointMode, setClipboardPointMode] = useState("copy");
  const [clipboardKind, setClipboardKind] = useState(null);
  useEffect(() => {
    const changed = event => {
      const kind = event.detail.kind;
      setClipboardKind(kind);
      if (kind !== "point") setClipboardPoint(null);
      if (kind !== "budget") setClipboardBudget(null);
      if (kind !== "uut") setClipboardUut(null);
    };
    window.addEventListener(WORKSPACE_CLIPBOARD_EVENT, changed);
    return () => window.removeEventListener(WORKSPACE_CLIPBOARD_EVENT, changed);
  }, []);

  // Toast Helper — delegates to the shared workbench toast stack so toasts
  // render globally (above all modules) with consistent styling.
  const { showNotification } = useNotifications();
  const showToast = useCallback(
    (message, type = "success") => {
      showNotification(message, type);
    },
    [showNotification]
  );



  const returnToInstrumentOverview = useCallback(() => {
    setSelectedTestPointId(null);
    setSelectedTestPointContextUutId(null);
    setSelectedUutId(null);
    setVirtualPoint(null);
    setCurrentUutSelection([]);
    setSelectedTablePointIds([]);
    setSelectedSidebarPointIds([]);
    setSidebarSelectionAnchor(null);
    setRiskResults(null);
    setAnalysisMode("overview");
  }, [setSelectedTestPointId]);

  // --- DELETE HELPER (Defined before useEffect so it can be used inside) ---
  const handleDeleteTestPoint = useCallback(
    (idOrIds, immediate = false) => {
      const idsToDelete = Array.isArray(idOrIds) ? idOrIds : [idOrIds];

      const performDelete = () => {
        if (currentSessionData && currentSessionData.testPoints) {
          const idsSet = new Set(idsToDelete);
          const updatedTestPoints = currentSessionData.testPoints.filter(
            (tp) => !idsSet.has(tp.id),
          );

          updateSession({
            ...currentSessionData,
            testPoints: updatedTestPoints,
          });
        }
        setAppNotification(null);
        // If the selected point was deleted, clear selection
        if (idsToDelete.includes(selectedTestPointId)) {
          returnToInstrumentOverview();
        }
        // Clear multi-select
        setSelectedSidebarPointIds((prev) =>
          prev.filter((id) => !idsToDelete.includes(id)),
        );
      };

      if (immediate || !confirmRecordDeletes) {
        performDelete();
        return;
      }

      const message =
        idsToDelete.length > 1
          ? `Are you sure you want to delete these ${idsToDelete.length} test points?`
          : "Are you sure you want to delete this test point?";

      setAppNotification({
        title:
          idsToDelete.length > 1 ? "Batch Delete" : "Delete Test Point",
        message: message,
        confirmText: "Delete",
        isIconConfirm: true,
        onConfirm: performDelete,
      });
    },
    [
      currentSessionData,
      updateSession,
      selectedTestPointId,
      returnToInstrumentOverview,
      confirmRecordDeletes,
      setSelectedTestPointId,
    ],
  );

  // --- COPY / PASTE HANDLERS (Moved up for scope access in useEffect) ---
  const handleCopyPoint = useCallback((pointOrPoints) => {
    const points = Array.isArray(pointOrPoints)
      ? pointOrPoints
      : [pointOrPoints];
    setClipboardPoint(points);
    setClipboardPointMode("copy");
    claimWorkspaceClipboard("point");
    setClipboardKind("point");
    showToast(
      `${points.length} test point${points.length > 1 ? "s" : ""} copied to clipboard`,
    );
    setContextMenu(null);
  }, []);

  const handleCutPoint = useCallback((pointOrPoints) => {
    const points = Array.isArray(pointOrPoints)
      ? pointOrPoints
      : [pointOrPoints];
    setClipboardPoint(points);
    // Cut is a copy-then-delete operation. Keep the snapshots reusable so the
    // same point set can be pasted more than once after it leaves the source.
    setClipboardPointMode("copy");
    claimWorkspaceClipboard("point");
    setClipboardKind("point");
    handleDeleteTestPoint(points.map((point) => point.id), true);
    showToast(
      `${points.length} test point${points.length > 1 ? "s" : ""} cut and copied. Select a destination UUT or range to paste.`,
    );
    setContextMenu(null);
  }, [handleDeleteTestPoint]);

  const handlePastePoint = useCallback(
    (targetUutId, targetAreaId, targetRange = null, insertAfterPointId = null, targetAreaName = null, keepPlace = false) => {
      if (
        !ownsWorkspaceClipboard("point") || clipboardKind !== "point" ||
        !clipboardPoint ||
        clipboardPoint.length === 0
      )
        return;

      const pointsToPaste = Array.isArray(clipboardPoint)
        ? clipboardPoint
        : [clipboardPoint];
      const targetUut = currentSessionData.uuts.find(
        (u) => u.id === targetUutId,
      );

      let resolvedAreaId = targetAreaId;
      if (!resolvedAreaId && targetUut) {
        resolvedAreaId = targetUut.measurementAreaId;
        // Fallback: Try finding area by name if ID is missing (common with imported legacy sessions)
        if (!resolvedAreaId && targetUut.measurementArea) {
          const area = currentSessionData.measurementAreas?.find(
            (a) => a.name === targetUut.measurementArea,
          );
          if (area) resolvedAreaId = area.id;
        }
      }

      const insertionPoint = currentSessionData.testPoints.find(
        point => String(point.id) === String(insertAfterPointId),
      );
      const newPoints = [];

      // RANGE CHECK HELPER
      const isValueInRange = (val, unit, range) => {
        if (!range) return true; // No range specified = compatible (default behavior)
        const numVal = parseFloat(val);
        if (isNaN(numVal)) return true; // Non-numeric = pass

        const min = parseFloat(range.min);
        const max = parseFloat(range.max);

        // Unit check (relaxed)
        const unitMatch =
          !unit ||
          !range.unit ||
          unit.toLowerCase() === range.unit.toLowerCase();

        if (!isNaN(min) && !isNaN(max)) {
          return unitMatch && numVal >= min && numVal <= max;
        }
        return unitMatch;
      };

      let errorCount = 0;

      pointsToPaste.forEach((pt) => {
        const place = keepPlace ? pointHomeInSession(pt, currentSessionData)
          : { uutId: targetUutId, uut: targetUut, areaId: resolvedAreaId };
        const val = pt.testPointInfo?.parameter?.value;
        const unit = pt.testPointInfo?.parameter?.unit;
        let resolvedTolerance = pt.uutTolerance;

        // Resolve Tolerance
        if (targetRange) {
          // Strict Check if pasting into specific Range
          if (!isValueInRange(val, unit, targetRange)) {
            errorCount++;
            return;
          }
          resolvedTolerance = choosePointRange(targetRange, pt.uutTolerance);
        } else if (place.uut) {
          // Auto-Resolve
          resolvedTolerance = resolvePointRange(getPointUutRanges(place.uut), pt.testPointInfo);
        }
        const newPointData = preparePointForPaste(pt, {
          mode: clipboardPointMode,
          targetUutId: place.uutId,
          targetAreaId: place.areaId,
          targetTolerance: resolvedTolerance,
        });
        if (place.uut && !resolvedTolerance) newPointData.uutTolerance = null;
        if (targetAreaName) {
          newPointData.testPointInfo = { ...newPointData.testPointInfo, measurementArea: targetAreaName };
        }
        if (insertionPoint) {
          newPointData.testPointInfo = {
            ...newPointData.testPointInfo,
            measurementArea: insertionPoint.testPointInfo?.measurementArea
              ?? insertionPoint.testPointInfo?.parameter?.name,
          };
        }
        newPointData._insertAfterPointId = insertAfterPointId;
        newPoints.push(newPointData);
      });

      if (errorCount > 0) {
        showToast(
          `Skipped ${errorCount} point(s) outside target range.`,
          "error",
        );
      }

      if (newPoints.length > 0) {
        const mismatchedDerivedPointCount = newPoints.filter(
          hasDerivedNominalMismatch,
        ).length;
        const pastedIds = saveTestPoint(newPoints.map(point => recalculatePointUncertaintyFields(point, currentSessionData)), null) || [];
        const action = clipboardPointMode === "cut" ? "Moved" : "Pasted";
        showToast(
          `${action} ${newPoints.length} test point${newPoints.length > 1 ? "s" : ""}.`,
        );
        if (mismatchedDerivedPointCount > 0) {
          showToast(
            `${mismatchedDerivedPointCount} pasted derived test point${mismatchedDerivedPointCount === 1 ? " has" : "s have"} equation inputs that do not match the nominal value. Update the nominal or inputs to display risk metrics.`,
            "warning",
          );
        }
        const contextUutId = keepPlace ? newPoints.at(-1).associatedUutIds[0] ?? null : targetUutId;
        setSelectedTestPointContextUutId(contextUutId);
        // Only what was pasted is selected, so the next copy or delete acts on it.
        claimWorkspaceSelection("points");
        setSelectedPointArea(null);
        setSelectedUutId(null);
        setCurrentUutSelection([]);
        setSelectedTablePointIds([]);
        setSelectedSidebarPointIds(pastedIds);
        setSidebarSelectionAnchor({ pointId: pastedIds.at(-1), contextUutId });
        if (keepPlace) setExpandedFunctions(previous => new Set([...previous, ...newPoints.map(measurementAreaKeyOf)]));

        if (clipboardPointMode === "cut") {
          const remainingPoints = getRemainingCutPoints(
            pointsToPaste,
            newPoints,
          );
          setClipboardPoint(remainingPoints.length > 0 ? remainingPoints : null);
          if (remainingPoints.length === 0) {
            setClipboardKind(null);
            setClipboardPointMode("copy");
          }
        }
      }
    },
    [
      clipboardKind,
      clipboardPoint,
      clipboardPointMode,
      currentSessionData,
      saveTestPoint,
      setSelectedTestPointContextUutId,
      showToast,
    ],
  );

  const pointAreaHeaderProps = (area, points) => {
    const select = event => {
      claimWorkspaceSelection("points");
      setSelectedTablePointIds([]);
      setSelectedPointArea(area.id); setSelectedUutId(null);
      setSelectedSidebarPointIds(points.map(point => point.id));
      event.currentTarget.focus();
    };
    const paste = () => {
      const stored = currentSessionData.measurementAreas?.find(item => item.name === area.name);
      handlePastePoint(null, stored?.id || null, null, null, area.name);
      // A focused header copies its whole area, not the points now selected.
      document.activeElement?.closest(".area-header-sticky")?.blur();
      setContextMenu(null);
    };
    return {
      tabIndex: 0, 'aria-label': `${area.name} measurement area`,
      'data-area-selected': selectedPointArea === area.id,
      onClick: event => { if (!event.target.closest('button, input, [contenteditable="true"]')) select(event); },
      onKeyDown: event => {
        if (event.target !== event.currentTarget || !(event.ctrlKey || event.metaKey)) return;
        const key = event.key.toLowerCase();
        if (!['c', 'x', 'v'].includes(key)) return;
        event.preventDefault(); event.stopPropagation();
        if (key === 'v') paste();
        else if (points.length) (key === 'x' ? handleCutPoint : handleCopyPoint)(points);
      },
      onContextMenu: event => {
        if (event.target.closest('input, [contenteditable="true"]')) return;
        event.preventDefault(); event.stopPropagation(); select(event);
        setContextMenu({ x: event.pageX, y: event.pageY, items: [
          { label: 'Copy Points', icon: faCopy, disabled: !points.length, action: () => points.length && handleCopyPoint(points) },
          { label: 'Cut Points', icon: faCut, disabled: !points.length, action: () => points.length && handleCutPoint(points) },
          { label: 'Paste Points', icon: faPaste, disabled: clipboardKind !== 'point' || !clipboardPoint?.length, action: paste },
        ] });
      },
    };
  };

  const handleCopyBudget = useCallback((point) => {
    if (!point) return;
    setClipboardBudget(copyPointBudget(point));
    claimWorkspaceClipboard("budget");
    setClipboardKind("budget");
    showToast("Test point budget copied");
    setContextMenu(null);
  }, [showToast]);

  const handlePasteBudget = useCallback(
    (targetPointIds) => {
      if (
        !ownsWorkspaceClipboard("budget") || clipboardKind !== "budget" ||
        !clipboardBudget ||
        !currentSessionData
      ) {
        return;
      }
      const ids = new Set((targetPointIds || []).map(String));
      if (ids.size === 0) return;
      const pastedPoints = (currentSessionData.testPoints || []).map((point) =>
        ids.has(String(point.id))
          ? pastePointBudget(point, clipboardBudget)
          : point,
      );
      const calculationSession = {
        ...currentSessionData,
        testPoints: pastedPoints,
      };
      const nextPoints = pastedPoints.map((point) =>
        ids.has(String(point.id))
          ? recalculatePointUncertaintyFields(point, calculationSession)
          : point,
      );
      updateSession({ ...currentSessionData, testPoints: nextPoints });
      showToast(
        `Budget pasted into ${ids.size} test point${ids.size === 1 ? "" : "s"}`,
      );
      setContextMenu(null);
    },
    [
      clipboardBudget,
      clipboardKind,
      currentSessionData,
      showToast,
      updateSession,
    ],
  );

  const handleCopyUut = useCallback((uut) => {
    setClipboardUut(uut);
    claimWorkspaceClipboard("uut");
    setClipboardKind("uut");
    showToast(`UUT "${uut.model || "Item"}" copied to clipboard`);
    setContextMenu(null);
  }, []);

  const handlePasteUut = useCallback(
    (targetAreaId) => {
      if (
        !ownsWorkspaceClipboard("uut") || clipboardKind !== "uut" ||
        !clipboardUut ||
        !currentSessionData
      )
        return;

      // Create Clone
      const newUut = {
        ...clipboardUut,
        id: uuidv4(),
        measurementAreaId: targetAreaId,
        measurementArea:
          currentSessionData.measurementAreas.find((a) => a.id === targetAreaId)
            ?.name || "",
        // Note: This duplicates the UUT definition only, not its test points (deep clone logic would go here)
      };

      const updatedUuts = [...(currentSessionData.uuts || []), newUut];
      updateSession({ ...currentSessionData, uuts: updatedUuts });
      showToast(`Pasted UUT "${newUut.model}"`);
      setContextMenu(null);
    },
    [clipboardKind, clipboardUut, currentSessionData, updateSession],
  );

  const flushNotesRef = useRef(null);
  const flushLibraryRef = useRef(null);
  useEffect(() => {
    const handleKeyDown = (e) => {
      // The Universal Instrument editor owns keyboard input while it is open.
      // Its list has its own Delete behavior; allowing this background handler
      // to run would delete the previously selected analysis UUT/point instead.
      if (e.defaultPrevented) return;

      const key = e.key.toLowerCase();
      const isTextEntry =
        document.activeElement?.tagName === "INPUT" ||
        document.activeElement?.tagName === "TEXTAREA" ||
        document.activeElement?.isContentEditable;

      const libraryOpen = isInstrumentBuilderOpen && instrumentModalConfig.mode === "library";
      if (isInstrumentBuilderOpen && !libraryOpen) return;
      const direction = historyShortcut(e);
      if (direction) {
        const replay = direction === "redo" ? redoLastSessionChange : undoLastSessionChange;
        const flushes = [flushNotesRef, flushLibraryRef].map(ref => {
          const flush = ref.current;
          const pending = flush?.();
          return pending && pending.then(saved => saved && ref.current === flush);
        }).filter(Boolean);
        if (flushes.length) {
          e.preventDefault();
          Promise.all(flushes).then(results => { if (results.every(Boolean)) replay(); });
        } else if (replay()) e.preventDefault();
        return;
      }
      if (isInstrumentBuilderOpen) return;
      if (
        (e.ctrlKey || e.metaKey) &&
        !e.altKey &&
        !e.shiftKey &&
        key === "0"
      ) {
        e.preventDefault();
        resetWorkspaceSizes();
        showToast("Layout sizes reset");
        return;
      }

      if (
        (e.ctrlKey || e.metaKey) &&
        !e.altKey &&
        !e.shiftKey &&
        key === "b" &&
        !isTextEntry
      ) {
        e.preventDefault();
        if (selectedSidebarPointIds.length === 1) {
          const point = currentTestPoints.find(
            (candidate) => candidate.id === selectedSidebarPointIds[0],
          );
          if (point) {
            handleCopyBudget(point);
          }
        }
        return;
      }

      if ((e.ctrlKey || e.metaKey) && key === "c" && !isTextEntry) {
        let handled = false;
        if (selectedUutId) {
          const uut = currentSessionData?.uuts?.find(
            (item) => item.id === selectedUutId,
          );
          if (uut) {
            handleCopyUut(uut);
            handled = true;
          }
        } else if (selectedSidebarPointIds.length > 0) {
          const points = currentTestPoints.filter((p) =>
            selectedSidebarPointIds.includes(p.id),
          );
          if (points.length > 0) {
            handleCopyPoint(points);
            handled = true;
          }
        }
        if (handled) e.preventDefault();
      }

      if (
        (e.ctrlKey || e.metaKey) &&
        key === "x" &&
        !isTextEntry &&
        !selectedUutId
      ) {
        let points = [];
        if (selectedSidebarPointIds.length > 0) {
          points = currentTestPoints.filter((point) =>
            selectedSidebarPointIds.includes(point.id),
          );
        }
        if (points.length > 0) {
          e.preventDefault();
          handleCutPoint(points);
        }
      }

      if ((e.ctrlKey || e.metaKey) && key === "v" && !isTextEntry) {
        if (clipboardKind === "budget" && clipboardBudget) {
          const targetIds = selectedSidebarPointIds.length
            ? selectedSidebarPointIds
            : highlightedActivePointId
              ? [highlightedActivePointId]
              : [];
          if (targetIds.length > 0) {
            e.preventDefault();
            handlePasteBudget(targetIds);
          } else {
            showToast(
              "Select one or more test points before pasting a budget.",
              "error",
            );
          }
        } else if (clipboardKind === "point" && clipboardPoint) {
          e.preventDefault();
          let targetUutId = null;

          if (selectedUutId) {
            targetUutId = selectedUutId;
          } else if (highlightedActivePointId && selectedTestPointContextUutId) {
            targetUutId = selectedTestPointContextUutId;
          }

          if (targetUutId || highlightedActivePointId) {
            handlePastePoint(targetUutId, null, null, selectedUutId ? null : highlightedActivePointId);
          } else {
            showToast("Select a destination UUT before pasting.", "error");
          }
        }
      }

      /*
       * Do not intercept native clipboard shortcuts while editing text. This
       * preserves standard copy, cut, and paste behavior in every input.
       */
      if (isTextEntry) return;

      /* Legacy point delete shortcut. */
      if (e.key === "Delete" || e.key === "Backspace") {
        if (e.key === "Delete") {
          if (selectedSidebarPointIds.length > 0) {
            e.preventDefault();
            handleDeleteTestPoint(selectedSidebarPointIds);
          } else if (highlightedActivePointId) {
            e.preventDefault();
            handleDeleteTestPoint(highlightedActivePointId);
          }
        }
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [
    highlightedActivePointId,
    selectedUutId,
    selectedSidebarPointIds,
    selectedTestPointContextUutId,
    clipboardKind,
    clipboardBudget,
    clipboardPoint,
    clipboardUut,
    currentTestPoints,
    currentSessionData,
    handleCopyPoint,
    handleCopyBudget,
    handleCopyUut,
    handleCutPoint,
    handleDeleteTestPoint,
    handlePastePoint,
    handlePasteBudget,
    handlePasteUut,
    showToast,
    undoLastSessionChange,
    redoLastSessionChange,
    resetWorkspaceSizes,
    instrumentModalConfig.mode,
    isInstrumentBuilderOpen,
  ]);

  useEffect(() => {
    const handleZoom = (e) => {
      scrollPointViewport(e);
      if ((!e.ctrlKey && !e.metaKey) || isUiScaleLocked()) return;

      const zoomTarget = getScopedZoomTarget(e.target);
      // Let Chromium perform normal page zoom when the pointer is not over a
      // scoped work surface.
      if (!zoomTarget) return;

      e.preventDefault();

      const { surface, content, linkedContents = [] } = zoomTarget;
      // The applied default is written to dataset.zoomLevel by applyZoomLevels;
      // use the same family default if the surface has just mounted.
      const currentZoom = parseFloat(surface.dataset.zoomLevel || String(getDefaultScopedZoom(getScopedZoomKey(surface))));
      const zoomDirection = e.deltaY < 0 ? 1 : -1;
      const nextZoom = Math.max(
        0.6,
        Math.min(2, Math.round((currentZoom + zoomDirection * 0.1) * 10) / 10),
      );
      if (nextZoom === currentZoom) return;

      const bounds = surface.getBoundingClientRect();
      const cursorX = e.clientX - bounds.left;
      const cursorY = e.clientY - bounds.top;
      const logicalX = (surface.scrollLeft + cursorX) / currentZoom;
      const logicalY = (surface.scrollTop + cursorY) / currentZoom;

      surface.dataset.zoomLevel = String(nextZoom);
      content.style.zoom = String(physicalScopedZoom(getScopedZoomKey(surface), nextZoom));
      content.style.setProperty("--scoped-content-zoom", content.style.zoom);
      linkedContents.forEach((linkedContent) => {
        linkedContent.style.zoom = String(physicalScopedZoom(getScopedZoomKey(surface), nextZoom));
        linkedContent.style.setProperty("--scoped-content-zoom", linkedContent.style.zoom);
      });
      const zoomKey = getScopedZoomKey(surface);
      if (zoomKey) {
        editView({ scopedZoomLevels: current => ({ ...current, [zoomKey]: nextZoom }) }, `zoom:${zoomKey}`);
      }

      // Surface this panel's scoped zoom level in the shared bottom-right toast,
      // since scoped zoom is independent of the global page zoom and otherwise
      // has no visible readout.
      window.dispatchEvent(
        new CustomEvent(ZOOM_TOAST_EVENT, {
          detail: {
            label: getScopedZoomLabel(zoomKey),
            percent: Math.round(nextZoom * 100),
          },
        }),
      );

      surface.scrollLeft = logicalX * nextZoom - cursorX;
      surface.scrollTop = logicalY * nextZoom - cursorY;
    };

    window.addEventListener("wheel", handleZoom, { passive: false });
    return () => window.removeEventListener("wheel", handleZoom);
  }, []);

  // --- SELECTION HANDLERS ---
  const handleSelectSession = (newId) => {
    setRiskResults(null);
    setSelectedSessionId(newId);
    setSelectedTestPointId(null);
    setSelectedUutId(null);
    setVirtualPoint(null);
    setSelectedTestPointContextUutId(null);
    setCurrentUutSelection([]);
    setSelectedTablePointIds([]);
    setSelectedSidebarPointIds([]);
    setAnalysisMode("overview");
  };

  // --- TOGGLE EXPANSION HANDLERS ---
  const toggleFunctionExpand = (e, functionKey) => {
    e.stopPropagation();
    setExpandedFunctions((prev) => {
      const newSet = new Set(prev);
      if (newSet.has(functionKey)) newSet.delete(functionKey);
      else newSet.add(functionKey);
      return newSet;
    });
  };

  // Pick the point to focus when a function/UUT node is clicked: keep the current
  // point if it still belongs to the clicked scope, otherwise fall back to the
  // first matching point.
  const resolveFunctionPoint = (functionKey, uutId = null) => {
    const inScope = (point) => {
      if (measurementAreaKeyOf(point) !== functionKey) return false;
      if (!uutId) return true;
      return (point.associatedUutIds || []).some(
        (id) => String(id) === String(uutId),
      );
    };
    const current = currentTestPoints.find(
      (point) => point.id === selectedTestPointId && inScope(point),
    );
    return current || currentTestPoints.find(inScope) || null;
  };

  const handleSelectUut = (uutId, functionKey) => {
    setRiskResults(null);
    const point = resolveFunctionPoint(functionKey, uutId);

    setSelectedUutId(uutId);
    setSelectedTestPointId(point?.id || null);
    setSelectedTestPointContextUutId(uutId);
    setCurrentUutSelection([uutId]);
    setVirtualPoint(null);
    setSelectedTablePointIds([]);
    setSelectedSidebarPointIds(point ? [point.id] : []);
    setAnalysisMode(point ? "uncertaintyTool" : "overview");
  };

  const handleSelectTestPoint = (e, tpId, contextUutId = null) => {
    claimWorkspaceSelection("points");
    setSelectedPointArea(null);
    setRiskResults(null);
    // Multi-Select Logic
    let newSelection = [];
    const runIds = getSidebarPointRange(
      visibleSidebarPointOrder,
      sidebarSelectionAnchor,
      { pointId: tpId, contextUutId },
    );

    if (e && e.shiftKey && runIds.length > 0) {
      // Shift-click: select the contiguous run between the anchor (last plain
      // click) and this point, in visual order — up or down. Ctrl+Shift unions
      // the run with the existing selection; plain Shift replaces it.
      newSelection =
        e.ctrlKey || e.metaKey
          ? Array.from(new Set([...selectedSidebarPointIds, ...runIds]))
          : runIds;
      // Anchor stays put so the user can re-shift to a different extent.
    } else if (e && (e.ctrlKey || e.metaKey)) {
      if (selectedSidebarPointIds.includes(tpId)) {
        newSelection = selectedSidebarPointIds.filter((id) => id !== tpId);
      } else {
        newSelection = [...selectedSidebarPointIds, tpId];
      }
      setSidebarSelectionAnchor({ pointId: tpId, contextUutId });
    } else {
      newSelection = [tpId];
      setSidebarSelectionAnchor({ pointId: tpId, contextUutId });
    }

    setSelectedSidebarPointIds(newSelection);

    // The detail view shows one point, which is highlighted along with the
    // selection: the one clicked, or after deselecting that, one still selected.
    // With none left its budget stays open, like after Escape, but no row is
    // highlighted.
    const activeId = pointToShow(newSelection, tpId, selectedTestPointId);
    setDismissedPointId(newSelection.length ? null : activeId);
    if (newSelection.includes(tpId)) setSelectedTestPointContextUutId(contextUutId);
    else if (activeId !== selectedTestPointId) {
      const point = currentTestPoints.find(item => item.id === activeId);
      setSelectedTestPointContextUutId(point?.activeUutId || point?.associatedUutIds?.[0] || null);
    }
    setSelectedTestPointId(activeId);

    setSelectedUutId(null);
    setVirtualPoint(null);
    setCurrentUutSelection([]);
    setSelectedTablePointIds([]);
    setAnalysisMode("uncertaintyTool");
  };

  const handleAddNewSession = () => {
    const newSession = addSession();
    if (newSession?.id) {
      setSelectedSessionId(newSession.id);
      handleSelectSession(newSession.id);
    }
  };

  const handleAddNewTestPoint = (arg1 = null, arg2 = null, arg3 = null) => {
    let uutIds = [];
    let specificRange = null;
    // The function the new point should belong to. The sidebar passes the
    // function group ({ id, name, unit }) the Add Point button was clicked under;
    // the Analysis dashboard passes a UUT list and we infer the function later.
    let functionGroup = null;

    // Detect Source: Analysis Dashboard passes ([ids], rangeObj)
    if (Array.isArray(arg1)) {
      uutIds = arg1;
      specificRange = arg2;
    }
    // Detect Source: Sidebar passes (functionGroup, uutId, rangeObj?)
    else {
      functionGroup = arg1 || null;
      const specificUutId = arg2;
      specificRange = arg3;
      if (specificUutId) uutIds = [specificUutId];
    }

    // Logic to build Initial Data
    let initialData = {};
    const applyUutDefaults = (data, targetUutIds, range) => {
      const primaryUut = currentSessionData?.uuts?.find(
        (u) => u.id === targetUutIds?.[0],
      );
      const fallbackRange =
        range ||
        (primaryUut ? getAllUutRanges(primaryUut)[activeRangeIndices[primaryUut.id] || 0] : null);
      // A function the point was explicitly added under wins; otherwise fall back
      // to the range's / instrument's function so the point lands sensibly.
      const functionName =
        functionGroup?.name ||
        fallbackRange?.functionName ||
        primaryUut?.instrument?.functions?.[0]?.name ||
        "Measurement";
      const unit =
        functionGroup?.unit ||
        fallbackRange?.unit ||
        primaryUut?.instrument?.functions?.[0]?.unit ||
        "";

      return {
        ...data,
        uutTolerance: data.uutTolerance || range || null,
        testPointInfo: {
          ...(data.testPointInfo || {}),
          parameter: {
            ...(data.testPointInfo?.parameter || {}),
            name: data.testPointInfo?.parameter?.name || functionName,
            unit: data.testPointInfo?.parameter?.unit || unit,
          },
        },
      };
    };

    if (uutIds.length > 0 && specificRange) {
      initialData = applyUutDefaults({
        measurementAreaId: null,
        associatedUutIds: uutIds,
        uutTolerance: choosePointRange(specificRange),
        testPointInfo: {
          parameter: {
            value: "",
            unit: specificRange.unit || "",
          },
        },
      }, uutIds, specificRange);
      // Ensure context is set so it opens in the right folder visually
      setSelectedTestPointContextUutId(uutIds[0]);
      if (specificRange._id !== undefined) {
        setActiveRangeIndices((prev) => ({
          ...prev,
          [uutIds[0]]: specificRange._id,
        }));
      }
    } else if (uutIds.length > 0) {
      initialData = applyUutDefaults({
        measurementAreaId: null,
        associatedUutIds: uutIds,
      }, uutIds, null);
      setSelectedTestPointContextUutId(uutIds[0]);
    } else if (currentUutSelection.length > 0) {
      // Fallback to global selection if no args passed (e.g. main add button)
      initialData = applyUutDefaults({
        measurementAreaId: null,
        associatedUutIds: currentUutSelection,
      }, currentUutSelection, null);

      const primaryUutId = currentUutSelection[0];
      const primaryUut = currentSessionData?.uuts?.find(
        (u) => u.id === primaryUutId,
      );

      if (primaryUut && currentUutSelection.length === 1) {
        const availableRanges = getAllUutRanges(primaryUut);
        const selectedIndex = activeRangeIndices[primaryUutId];

        if (selectedIndex !== undefined && availableRanges[selectedIndex]) {
          initialData.uutTolerance = availableRanges[selectedIndex];
        } else if (availableRanges.length === 1) {
          initialData.uutTolerance = availableRanges[0];
        }
      }
    } else {
      const contextUuts = currentSessionData?.uuts || [];
      if (contextUuts.length === 1) {
        initialData = applyUutDefaults({
          measurementAreaId: null,
          associatedUutIds: [contextUuts[0].id],
        }, [contextUuts[0].id], null);
        setSelectedTestPointContextUutId(contextUuts[0].id);
      } else {
        setAppNotification({
          title: "Select a UUT",
          message: "Choose a UUT before adding test points.",
        });
        return;
      }
    }

    // Create the point directly (no modal) and drop either measurement type
    // into inline value-edit so its first required value is immediately ready.
    const mode = initialData.measurementType || "direct";
    const newId = handleSaveTestPoint({ ...initialData, measurementType: mode });
    if (newId != null) {
      setPendingValueEditPointId(newId);
    }
  };

  const removeSession = async (sessionId) => {
    try {
      await deleteSession(sessionId, sessionImageCache.get(sessionId));
      return true;
    } catch (error) {
      showToast(`Could not delete the session. ${error.message}`, "error");
      return false;
    }
  };

  const handleDeleteSession = (sessionId) => {
    setConfirmationModal({
      title: "Delete Session",
      message:
        "Are you sure you want to delete this session and all its test points?",
      onConfirm: () => {
        void removeSession(sessionId);
        setConfirmationModal(null);
      },
    });
  };

  const handleDeleteBugReport = (reportId) => {
    if (!confirmRecordDeletes) return deleteBugReport(reportId);
    setAppNotification({
      title: "Delete Report",
      message:
        "Are you sure you want to delete this report?",
      confirmText: "Delete",
      cancelText: "Cancel",
      isIconConfirm: false,
      onConfirm: async () => {
        try { await deleteBugReport(reportId); setAppNotification(null); }
        catch (error) { setAppNotification({ title: "Delete Failed", message: error.message }); }
      },
    });
  };


  // handleAddTmde / handleEditTmde removed: TMDE create/edit is now fully inline
  // in the Session Overview and measurement-point tables. The UniversalInstrument
  // Modal remains only for the library browser and the EditSessionModal tab.

  const handleOpenLibrary = () => {
    refreshInstrumentLibrary();
    setInstrumentModalConfig({
      mode: "library",
      data: null,
      associateToPointId: null,
    });
    setIsInstrumentBuilderOpen(true);
  };

  // When a master TMDE is edited (tolerances, distribution, range, etc.), the
  // per-point tmdeTolerance instances are independent snapshots and would
  // otherwise keep stale specs — so the budget/risk "UI calc" wouldn't update
  // (#6). Re-flatten every referencing instance from the saved master, mirroring
  // the inline handleSaveTmde logic, while preserving per-point data
  // (measurementPoint, variableType, quantity, selected range index).
  const refreshTmdeInstances = (testPoints, savedTmde, previousTmde, previousTmdes) => {
    return (testPoints || []).map((tp) => {
      const original = tp.tmdeTolerances || [];
      const tols = rebindTmdeInstancesToMaster(original, previousTmde, savedTmde, previousTmdes);
      let changed = tols !== original;
      const next = tols.map((t) => {
        if (t.id !== savedTmde.id && t.sourceId !== savedTmde.id) return t;
        changed = true;

        const selection = resolveInstrumentSelection(savedTmde, {
          userFunctionId: t.functionId,
          userFunctionName: t.functionName || "",
          userRangeId: t.rangeId,
          userRangeIndex: t._index ?? 0,
        });
        const flattenedSpecs = selection.specs;

        /* eslint-disable no-unused-vars */
        const {
          reading,
          readings_iv,
          range,
          floor,
          db,
          tolerance,
          tolerances,
          min,
          max,
          unit,
          resolution,
          ...safeInstanceMeta
        } = t;
        /* eslint-enable no-unused-vars */

        return {
          ...safeInstanceMeta,
          ...savedTmde,
          ...flattenedSpecs,
          id: t.id,
          sourceId: savedTmde.id,
          functionId: selection.functionId,
          functionName: selection.functionName,
          functionUnit: selection.functionUnit,
          rangeId: selection.rangeId,
          _index: selection.rangeIndex,
          measurementPoint: t.measurementPoint,
          variableType: t.variableType,
          quantity: t.quantity,
        };
      });
      return changed ? { ...tp, tmdeTolerances: next } : tp;
    });
  };

  const handleUniversalModalSave = (data) => {
    // LOGGING TO VERIFY EXECUTION
    console.log("[App.jsx] handleUniversalModalSave CALLED with:", data);

    if (!currentSessionData) return;

    // CASE 1: Saving a UUT (New or Edit)
    if (data.type === "uut") {
      const rawName = data.measurementArea || "";
      const cleanName = rawName.trim();
      const hasNamedArea =
        cleanName && cleanName.toLowerCase() !== "unassigned";
      const associationPoint = currentTestPoints.find(
        (point) => point.id === instrumentModalConfig.associateToPointId,
      );
      let resolvedAreaId =
        hasNamedArea
          ? data.measurementAreaId ||
            associationPoint?.measurementAreaId ||
            null
          : null;
      let updatedMeasurementAreas = [
        ...(currentSessionData.measurementAreas || []),
      ];

      // Handle Measurement Area Logic
      if (hasNamedArea) {
        const existingAreaIndex = updatedMeasurementAreas.findIndex(
          (a) => a.name.toLowerCase() === cleanName.toLowerCase(),
        );

        if (existingAreaIndex >= 0) {
          resolvedAreaId = updatedMeasurementAreas[existingAreaIndex].id;

          // FIX: Explicitly update the area color if the modal sent a new one
          if (data.measurementAreaColor) {
            console.log(
              `[App.jsx] Updating area '${cleanName}' color to ${data.measurementAreaColor}`,
            );
            updatedMeasurementAreas[existingAreaIndex] = {
              ...updatedMeasurementAreas[existingAreaIndex],
              color: data.measurementAreaColor,
            };
          }
        } else {
          // FIX: Create New Area with the specific color from the modal
          console.log(
            `[App.jsx] Creating new area '${cleanName}' with color ${data.measurementAreaColor}`,
          );
          const newArea = {
            id: uuidv4(),
            name: cleanName,
            color: data.measurementAreaColor || newMeasurementAreaColor(currentSessionData),
          };
          updatedMeasurementAreas.push(newArea);
          resolvedAreaId = newArea.id;
        }
      }
      const resolvedAreaName =
        updatedMeasurementAreas.find((area) => area.id === resolvedAreaId)
          ?.name || (hasNamedArea ? cleanName : "");

      const newUut = {
        id: data.id || uuidv4(),
        description: data.description || data.name,
        measurementArea: resolvedAreaName,
        measurementAreaId: resolvedAreaId,
        instrument: data.instrument,
      };

      // Update Session UUTs (Replace if ID exists, otherwise append)
      const existingUutIndex = (currentSessionData.uuts || []).findIndex(
        (u) => u.id === newUut.id,
      );
      const updatedUuts = [...(currentSessionData.uuts || [])];

      if (existingUutIndex >= 0) {
        updatedUuts[existingUutIndex] = mergeSessionInstrumentEdit(updatedUuts[existingUutIndex], {
          ...data, ...newUut,
          measurementAreaNames: updatedUuts[existingUutIndex].measurementAreaNames,
        });
      } else {
        updatedUuts.push({ ...newUut, measurementAreaNames: [
          associationPoint?.testPointInfo?.measurementArea || resolvedAreaName || "Measurement",
        ] });
      }

      const updatedTestPoints =
        existingUutIndex < 0 && associationPoint
          ? associateUutWithPoint(
              currentSessionData.testPoints,
              associationPoint.id,
              newUut.id,
            )
          : currentSessionData.testPoints;

      updateSession({
        ...currentSessionData,
        uuts: updatedUuts,
        measurementAreas: updatedMeasurementAreas,
        testPoints: updatedTestPoints,
      });
    }

    // CASE 2: Saving a TMDE
    else if (
      data.type === "tmde" ||
      (data.type === "library" && data.useAs === "tmde")
    ) {
      const cleanAreaName = String(data.measurementArea || "").trim();
      const hasNamedArea =
        cleanAreaName && cleanAreaName.toLowerCase() !== "unassigned";
      let updatedMeasurementAreas = [
        ...(currentSessionData.measurementAreas || []),
      ];
      const existingTmde = (currentSessionData.tmdes || []).find(
        (tmde) => tmde.id === data.id,
      );
      const associationPoint = currentTestPoints.find(
        (tp) => tp.id === instrumentModalConfig.associateToPointId,
      );
      const contextPoint = currentTestPoints.find(
        (tp) => tp.id === selectedTestPointId,
      );
      const dataAreaExists = updatedMeasurementAreas.some(
        (area) => String(area.id) === String(data.measurementAreaId),
      );
      let resolvedAreaId =
        hasNamedArea
          ? existingTmde?.measurementAreaId ||
            associationPoint?.measurementAreaId ||
            contextPoint?.measurementAreaId ||
            (dataAreaExists ? data.measurementAreaId : null) ||
            null
          : null;

      // TMDE library metadata often has its own category/area label (e.g.
      // "Weight"). That label must NOT create a session measurement area in the
      // sidebar. Only resolve TMDE ownership to an already-existing session area
      // or the current point/area context; preserve the library label inside the
      // nested instrument snapshot for editing/display.
      if (!resolvedAreaId && hasNamedArea) {
        resolvedAreaId =
          updatedMeasurementAreas.find(
            (a) => a.name.toLowerCase() === cleanAreaName.toLowerCase(),
          )?.id || null;
      }
      const resolvedArea = updatedMeasurementAreas.find(
        (area) => area.id === resolvedAreaId,
      );
      const getTmdeInstrumentSnapshot = (instrument) => {
        const snapshot = { ...(instrument || {}) };
        if (hasNamedArea) snapshot.measurementArea = cleanAreaName;
        else snapshot.measurementArea = "";
        if (data.measurementAreaColor) {
          snapshot.measurementAreaColor = hasNamedArea
            ? data.measurementAreaColor
            : "";
        }
        return snapshot;
      };
      let newTmde = {};
      if (data.type === "library") {
        const instrumentSnapshot = getTmdeInstrumentSnapshot(data);
        newTmde = {
          id: uuidv4(),
          // Prefer the instrument description (its current name) so a renamed
          // library instrument re-imports with the new name, not make/model.
          name:
            data.description ||
            `${data.manufacturer || ""} ${data.model || ""}`.trim(),
          quantity: 1,
          assetId: "",
          instrument: instrumentSnapshot,
          isInstrumentBased: true,
          measurementAreaId: resolvedAreaId,
          measurementArea: resolvedArea?.name || "",
        };
        delete newTmde.instrument.useAs;
      } else {
        const instrumentSnapshot = getTmdeInstrumentSnapshot(data.instrument);
        newTmde = {
          id: data.id || uuidv4(),
          name: data.name,
          quantity: data.quantity ?? existingTmde?.quantity,
          assetId: data.assetId ?? existingTmde?.assetId,
          instrument: instrumentSnapshot,
          isInstrumentBased: true,
          measurementAreaId: resolvedAreaId,
          measurementArea: resolvedArea?.name || "",
        };
      }
      const existingTmdeIndex = (currentSessionData.tmdes || []).findIndex(
        (t) => t.id === newTmde.id,
      );
      const updatedTmdes = [...(currentSessionData.tmdes || [])];
      if (existingTmdeIndex >= 0) {
        updatedTmdes[existingTmdeIndex] = mergeSessionInstrumentEdit(updatedTmdes[existingTmdeIndex], {
          ...data, ...newTmde,
          measurementAreaNames: updatedTmdes[existingTmdeIndex].measurementAreaNames,
        });
      } else {
        updatedTmdes.push({ ...newTmde, measurementAreaNames: [
          associationPoint?.testPointInfo?.measurementArea || contextPoint?.testPointInfo?.measurementArea || "Measurement",
        ] });
      }
      // Editing an existing TMDE: propagate the new specs to its per-point
      // instances so budgets/risk recompute. (No-op for brand new TMDEs.)
      const refreshedTestPoints =
        existingTmdeIndex >= 0
          ? refreshTmdeInstances(
              currentSessionData.testPoints,
              updatedTmdes[existingTmdeIndex],
              currentSessionData.tmdes[existingTmdeIndex],
              currentSessionData.tmdes,
            )
          : currentSessionData.testPoints;
      updateSession({
        ...currentSessionData,
        tmdes: updatedTmdes,
        measurementAreas: updatedMeasurementAreas,
        testPoints: refreshedTestPoints,
      });
    }

    // CASE 3: Library Item used as UUT
    else if (data.type === "library" && data.useAs === "uut") {
      const associationPoint = currentTestPoints.find(
        (point) => point.id === instrumentModalConfig.associateToPointId,
      );
      let resolvedAreaId = associationPoint?.measurementAreaId || null;
      let updatedMeasurementAreas = [
        ...(currentSessionData.measurementAreas || []),
      ];

      if (!resolvedAreaId) {
        const defaultArea = updatedMeasurementAreas.find(
          (a) => a.name === "General",
        );
        if (defaultArea) {
          resolvedAreaId = defaultArea.id;
        } else {
          const newArea = { id: uuidv4(), name: "General", color: newMeasurementAreaColor(currentSessionData) };
          updatedMeasurementAreas.push(newArea);
          resolvedAreaId = newArea.id;
        }
      }

      const newUut = {
        id: uuidv4(),
        measurementAreaNames: [associationPoint?.testPointInfo?.measurementArea || "Measurement"],
        // Prefer the instrument description (its current name) so a renamed
        // library instrument re-imports with the new name, not make/model.
        description:
          data.description ||
          `${data.manufacturer || ""} ${data.model || ""}`.trim(),
        measurementArea:
          updatedMeasurementAreas.find((a) => a.id === resolvedAreaId)?.name ||
          "General",
        measurementAreaId: resolvedAreaId,
        instrument: { ...data },
      };
      delete newUut.instrument.useAs;

      const updatedTestPoints = associationPoint
        ? associateUutWithPoint(
            currentSessionData.testPoints,
            associationPoint.id,
            newUut.id,
          )
        : currentSessionData.testPoints;

      updateSession({
        ...currentSessionData,
        uuts: [...(currentSessionData.uuts || []), newUut],
        measurementAreas: updatedMeasurementAreas,
        testPoints: updatedTestPoints,
      });
    }
    // CASE 4: Standard Library Save
    else {
      saveInstrument(data, { syncSessionId: data.scope === "shared" ? undefined : currentSessionData?.id });
    }

    setIsInstrumentBuilderOpen(false);
  };

  // Bulk-add several library instruments to the session at once (the library
  // modal's multi-select). Done in a SINGLE updateSession pass so all items
  // persist (calling the per-item save in a loop would hit a stale closure and
  // only keep the last). Each item inherits its own measurement area, creating
  // areas as needed.
  const handleBatchAddInstruments = (instrumentList, useAs) => {
    if (!currentSessionData || !instrumentList?.length) return;

    const areas = [...(currentSessionData.measurementAreas || [])];
    const ensureAreaId = (name, color) => {
      const clean = String(name || "").trim();
      if (!clean) return null;
      let area = areas.find(
        (a) => a.name.toLowerCase() === clean.toLowerCase(),
      );
      if (!area) {
        area = { id: uuidv4(), name: clean, color: color || newMeasurementAreaColor({ ...currentSessionData, measurementAreas: areas }) };
        areas.push(area);
      }
      return area.id;
    };

    const tmdes = [...(currentSessionData.tmdes || [])];
    const uuts = [...(currentSessionData.uuts || [])];

    instrumentList.forEach((inst) => {
      // Prefer the instrument's description as the row name (matching the inline
      // library-pick's libraryLabel), so a renamed instrument re-imports with its
      // current name instead of falling back to manufacturer/model.
      const label =
        inst.description ||
        `${inst.manufacturer || ""} ${inst.model || ""}`.trim() ||
        "Instrument";
      const instrument = { ...instrumentForRole(inst, useAs) };
      delete instrument.useAs;
      if (useAs === "uut") {
        const areaId = ensureAreaId(
          inst.measurementArea,
          inst.measurementAreaColor,
        );
        const areaName = areas.find((a) => a.id === areaId)?.name || "";
        uuts.push({
          id: uuidv4(),
          description: inst.description || label,
          measurementArea: areaName,
          measurementAreaId: areaId,
          instrument,
        });
      } else {
        const areaId = null;
        const areaName = areas.find((a) => a.id === areaId)?.name || "";
        tmdes.push({
          id: uuidv4(),
          name: label,
          quantity: 1,
          assetId: "",
          instrument,
          isInstrumentBased: true,
          measurementAreaId: areaId,
          measurementArea: areaName,
        });
      }
    });

    updateSession({
      ...currentSessionData,
      measurementAreas: areas,
      tmdes,
      uuts,
    });
    setIsInstrumentBuilderOpen(false);
  };

  const handleOpenSessionEditor = async () => {
    if (currentSessionData) {
      handleSelectSession(currentSessionData.id);
    }
  };

  const handleSaveTestPoint = (formData) => {
    const resolvePointForUut = (point, uutId) => {
      const uut = currentSessionData?.uuts?.find((u) => u.id === uutId);
      return {
        ...point,
        associatedUutIds: [uutId],
        measurementAreaId:
          point.measurementAreaId || uut?.measurementAreaId || null,
        uutTolerance: point.uutTolerance || resolvePointRange(getPointUutRanges(uut), point.testPointInfo),
      };
    };

    const normalizePoint = (point) => {
      const finalData = { ...point };

      if (
        !finalData._skipUutAutofill &&
        (!finalData.associatedUutIds ||
          finalData.associatedUutIds.length === 0) &&
        currentUutSelection.length > 0
      ) {
        finalData.associatedUutIds = currentUutSelection;
      }

      if (
        !finalData.id &&
        finalData.associatedUutIds &&
        finalData.associatedUutIds.length > 1
      ) {
        return finalData.associatedUutIds.map((uutId) =>
          resolvePointForUut(finalData, uutId),
        );
      }

      if (!finalData.id && finalData.associatedUutIds?.length === 1) {
        return resolvePointForUut(finalData, finalData.associatedUutIds[0]);
      }

      delete finalData._skipUutAutofill;
      return finalData;
    };

    const normalized = Array.isArray(formData)
      ? formData.flatMap(normalizePoint)
      : normalizePoint(formData);

    const newId = saveTestPoint(normalized, null)?.at(-1) ?? null;
    if (newId != null) setSelectedSidebarPointIds([newId]);

    const firstPoint = Array.isArray(normalized) ? normalized[0] : normalized;
    if (firstPoint?.associatedUutIds && firstPoint.associatedUutIds.length > 0) {
      setSelectedTestPointContextUutId(firstPoint.associatedUutIds[0]);
    }
    setCurrentUutSelection([]);
    return newId;
  };

  const updateFunctionPointSettings = (fnGroup, patch) => {
    if (!currentSessionData) return;
    const existing = Array.isArray(currentSessionData.measurementAreaGroups)
      ? currentSessionData.measurementAreaGroups
      : [];
    let found = false;
    const next = existing.map((group) => {
      if (
        makeFunctionKey(group.name) !== fnGroup.id ||
        group.kind === "tmde"
      ) {
        return group;
      }
      found = true;
      return {
        ...group,
        pointCreationSettings: {
          ...DEFAULT_FUNCTION_POINT_SETTINGS,
          ...(group.pointCreationSettings || {}),
          ...patch,
        },
      };
    });
    if (!found) {
      next.push({
        name: fnGroup.name,
        unit: fnGroup.unit || "",
        units: fnGroup.units || (fnGroup.unit ? [fnGroup.unit] : []),
        kind: "uut",
        pointCreationSettings: {
          ...DEFAULT_FUNCTION_POINT_SETTINGS,
          ...patch,
        },
      });
    }
    const testPoints = patch.mode
      ? (currentSessionData.testPoints || []).map((point) =>
          measurementAreaKeyOf(point) === fnGroup.id
            ? { ...point, measurementType: patch.mode }
            : point,
        )
      : currentSessionData.testPoints;
    updateSession({ ...currentSessionData, measurementAreaGroups: next, testPoints });
  };

  const applyFunctionPointTemplate = (point, fnGroup, settings) => {
    const template = currentTestPoints.find(
      (candidate) => measurementAreaKeyOf(candidate) === fnGroup.id,
    );
    if (!template) return point;

    const next = { ...point };
    if (settings.reuseEquation) {
      [
        "equationString",
        "equationName",
        "variableMappings",
        "variableNominals",
      ].forEach((field) => {
        const value = clonePointSettingValue(template[field]);
        if (value !== undefined) next[field] = value;
      });
    }
    if (settings.reuseBudget) {
      POINT_BUDGET_FIELDS.forEach((field) => {
        const value = clonePointSettingValue(template[field]);
        if (value !== undefined) next[field] = value;
      });
    }
    return next;
  };

  // Quick-add a blank point directly onto a UUT (no modal): the unit/function
  // come from the function group the "+" was clicked under, the point starts
  // with an empty value, and a direct point is dropped straight into inline
  // value-edit in the sidebar. Derived points open in the Detailed View where
  // the equation editor already lives.
  const buildBlankPoint = (uutId, fnGroup, settings, selectedUnit = "") => {
    const uut = currentSessionData?.uuts?.find((u) => u.id === uutId);
    const ranges = uut ? getAllUutRanges(uut) : [];
    const requestedUnit = selectedUnit || fnGroup?.unit || "";
    const fnRange =
      ranges.find(
        (r) =>
          (!requestedUnit || (r.unit || "") === requestedUnit),
      ) ||
      ranges[activeRangeIndices[uutId] || 0] ||
      ranges[0] ||
      null;
    const unit = selectedUnit || "";
    return applyFunctionPointTemplate({
      measurementAreaId: null,
      associatedUutIds: uutId ? [uutId] : [],
      _skipUutAutofill: !uutId,
      measurementType: settings.mode,
      uutTolerance: ranges.length === 1 ? fnRange : null,
      testPointInfo: { measurementArea: fnGroup?.name || "Measurement", parameter: { name: fnRange?.functionName || fnGroup?.name || "", value: "", unit, unitless: !unit, unitSelectionExplicit: Boolean(selectedUnit) } },
    }, fnGroup, settings);
  };

  // An area is not an instrument assignment. Only an instrument-specific + may
  // prefill units; area-created points remain unitless until a UUT is assigned.
  const unitsForQuickAddPoint = (fnGroup, uutId) => {
    const uut = currentSessionData?.uuts?.find((candidate) => candidate.id === uutId);
    const candidates = uut ? [uut] : [];
    return [...new Set(candidates.flatMap(item => instrumentFunctions(item).flatMap(fn => fn.units || [])).filter(Boolean))];
  };

  const handleQuickAddPoint = (
    fnGroup,
    uutId,
    settings,
    selectedUnit = "",
    insertAfterPointId = null,
  ) => {
    const newId = handleSaveTestPoint({
      ...buildBlankPoint(uutId, fnGroup, settings, selectedUnit),
      _insertAfterPointId: insertAfterPointId,
    });
    setSelectedTestPointContextUutId(uutId || null);
    setPendingPointUnitChoice(null);
    if (newId != null) {
      setPendingValueEditPointId(newId);
    }
    return newId;
  };

  const openQuickAddPoint = (fnGroup, uutId, settings) => {
    const units = unitsForQuickAddPoint(fnGroup, uutId);
    if (units.length > 1) {
      setPendingPointUnitChoice({
        functionId: fnGroup.id,
        uutId,
        settings,
        units,
      });
      return;
    }
    handleQuickAddPoint(fnGroup, uutId, settings, units[0] || "");
  };

  // ---  Inline update handler for sidebar edits ---
  const handleInlinePointUpdate = (updatedPoint) => {
    const previous = currentTestPoints.find(point => point.id === updatedPoint.id);
    if (!samePointRangeInputs(previous?.testPointInfo, updatedPoint.testPointInfo) && !isManualPointTolerance(updatedPoint.uutTolerance)) {
      const uutId = updatedPoint.activeUutId || updatedPoint.associatedUutIds?.[0];
      const uut = currentSessionData.uuts?.find(item => String(item.id) === String(uutId));
      if (uut) updatedPoint = { ...updatedPoint, uutTolerance: resolvePointRange(getPointUutRanges(uut), updatedPoint.testPointInfo, updatedPoint.uutTolerance) };
    }
    const refreshed = recalculatePointUncertaintyFields(updatedPoint, currentSessionData);
    const uut = currentSessionData.uuts?.find(item => String(item.id) === String(updatedPoint.activeUutId || updatedPoint.associatedUutIds?.[0]));
    const shared = shareRangeChoice(currentTestPoints, selectedSidebarPointIds, previous, updatedPoint, uut);
    updateSession({ ...currentSessionData, testPoints: shared.map((point, index) => point.id === refreshed.id ? refreshed
      : point === currentTestPoints[index] ? point : recalculatePointUncertaintyFields(point, currentSessionData)) });
  };

  const handleAnalysisDataSave = useCallback((updates, options) => {
    if (selectedTestPointId) {
      updateTestPointData(updates, options);
    } else {
      setVirtualPoint((prev) => {
        if (!prev) return prev;
        return { ...prev, ...updates };
      });
    }
  }, [selectedTestPointId, updateTestPointData]);

  // Apply a per-point transform to every point in the active session. Used by
  // the budget table's "Whole Session" override choice so a spec deviation on a
  // shared TMDE propagates to all points that use it (the saved instrument spec
  // in the library is intentionally left untouched).
  const handleApplyToSessionPoints = useCallback(
    (mapFn) => {
      if (!currentSessionData) return;
      const updatedTestPoints = (currentSessionData.testPoints || []).map(mapFn);
      updateSession({ ...currentSessionData, testPoints: updatedTestPoints });
    },
    [currentSessionData, updateSession],
  );

  const handleDeleteTmdeDefinition = (idOrIds) => {
    const ids = Array.isArray(idOrIds) ? idOrIds : [idOrIds];
    const notification = {
      title: ids.length > 1 ? "Delete Instruments" : "Delete Instrument",
      message: `Remove ${instrumentDeleteTarget(ids, currentSessionData?.tmdes)} from this session?`,
      confirmText: "Delete",
      onConfirm: () => {
        // The TMDE tables (summary + detailed) list the session-level master
        // TMDEs (currentSessionData.tmdes). Deleting must remove the master
        // definition AND scrub any per-point tmdeTolerance instances that were
        // derived from it (matched by id or sourceId). The old behavior only
        // pruned the active point's tolerances, so the master row never left
        // the table — that's the "delete doesn't work" bug.
        if (currentSessionData) {
          const idsSet = new Set(ids.map((id) => String(id)));
          const updatedTmdes = (currentSessionData.tmdes || []).filter(
            (t) => !idsSet.has(String(t.id)),
          );
          const updatedTestPoints = (currentSessionData.testPoints || []).map(
            (tp) => {
              const tols = tp.tmdeTolerances || [];
              const nextTols = tols.filter(
                (t) =>
                  !idsSet.has(String(t.id)) &&
                  !idsSet.has(String(t.sourceId)),
              );
              return nextTols.length === tols.length
                ? tp
                : { ...tp, tmdeTolerances: nextTols };
            },
          );
          updateSession({
            ...currentSessionData,
            tmdes: updatedTmdes,
            testPoints: updatedTestPoints,
          });
        }
        setAppNotification(null);
      },
    };
    if (confirmRecordDeletes) setAppNotification(notification);
    else notification.onConfirm();
  };

  const handleDeleteUut = (idOrIds) => {
    const ids = Array.isArray(idOrIds) ? idOrIds : [idOrIds];
    const notification = {
      title: ids.length > 1 ? "Delete Instruments" : "Delete Instrument",
      message: `Remove ${instrumentDeleteTarget(ids, currentSessionData?.uuts)} from this session?`,
      confirmText: "Delete",
      onConfirm: () => {
        if (currentSessionData) {
          const idsSet = new Set(ids.map((id) => String(id)));
          const updatedUuts = (currentSessionData.uuts || []).filter(
            (u) => !idsSet.has(String(u.id)),
          );
          // Deleting a UUT must also scrub it from every point that referenced
          // it — otherwise points keep a dangling associatedUutId (and a stale
          // resolved uutTolerance) pointing at a standard that no longer exists.
          const updatedTestPoints = (currentSessionData.testPoints || []).map(
            (tp) => {
              const assoc = tp.associatedUutIds || [];
              const nextAssoc = assoc.filter(
                (aid) => !idsSet.has(String(aid)),
              );
              if (nextAssoc.length === assoc.length) return tp;
              const patch = { ...tp, associatedUutIds: nextAssoc };
              // No UUT left on the point → its resolved tolerance is orphaned.
              if (nextAssoc.length === 0) patch.uutTolerance = null;
              return patch;
            },
          );
          updateSession({
            ...currentSessionData,
            uuts: updatedUuts,
            testPoints: updatedTestPoints,
            // Clear legacy if the 'current' legacy UI matches one of the deleted
            ...(idsSet.has(String(currentSessionData.id))
              ? {
                  uutDescription: "",
                  uutTolerance: {},
                  uutInstrument: null,
                }
              : {}),
          });
        }
        setAppNotification(null);
      },
    };
    if (confirmRecordDeletes) setAppNotification(notification);
    else notification.onConfirm();
  };

  const handleSaveToFile = async () => {
    if (!currentSessionData) return;
    try {
      const images = new Map(sessionImageCache.get(currentSessionData.id) || []);
      // Firepit drops attached images, so only load missing ones where they are kept.
      const missingImages = isFirepitHosted() ? [] : (currentSessionData.noteImages || []).filter(image => !images.has(image.id));
      if (missingImages.length) {
        const stored = new Map((await loadSessionImages(currentSessionData.id)).map(image => [String(image.id), image.data]));
        for (const image of missingImages) {
          const data = image.fileObject || stored.get(String(image.id));
          if (data) images.set(image.id, data);
        }
      }
      // PDF generation is an explicit user action. Keep pdf-lib and the report
      // renderer out of the module's startup path.
      const { saveSessionToPdf } = await import("./utils/fileIo");
      const { restorable } = await saveSessionToPdf(currentSessionData, images, {
        visibleColumns: visibleSidebarColumns,
        riskMetricsMap: pointRiskMap,
        includeGuardband: mitigationColumnsEnabled,
      });
      if (!restorable) {
        setAppNotification({
          title: "Report Saved Without Session Data",
          message: "This session is too large to include in the PDF, so the report cannot be imported. The session itself is still saved in Uncertalytics.",
        });
      } else if (missingImages.some(image => !images.has(image.id))) {
        setAppNotification({
          title: "Report Saved Without Some Images",
          message: "One or more note images could not be loaded, so importing this PDF will not restore them.",
        });
      }
    } catch (error) {
      console.error("PDF Save Error:", error);
      setAppNotification({
        title: "Save Failed",
        message: `Failed to save PDF: ${error.message}`,
      });
    }
  };

  const handleLoadFromFile = async (event) => {
    const file = event.target.files[0];
    if (!file) return;
    try {
      const { parseSessionFile } = await import("./utils/fileIo");
      const { session, images, omitted = [], linksChanged } = await parseSessionFile(file);
      const importedSession = await importSession(session, images);
      setSessionImageCache((prevCache) => {
        const newCache = new Map(prevCache);
        newCache.set(importedSession.id, images);
        return newCache;
      });
      const notices = [
        omitted.length ? `PDF reports exported in Firepit do not carry ${omitted.join(", ")}. The original session still has them.` : "",
        linksChanged ? "Firepit changed the punctuation in web or email addresses, so check any in this session." : "",
      ].filter(Boolean);
      if (notices.length) setAppNotification({ title: "Session Imported", message: notices.join(" ") });
    } catch (error) {
      console.error("Session Load Error:", error);
      setAppNotification({ title: "Load Failed", message: error.message });
    }
    event.target.value = null;
  };

  // --- DATA PROCESSING: Sidebar Hierarchy ---
  const sidebarData = useMemo(() => {
    if (!currentSessionData) return [];

    const uuts = currentSessionData.uuts || [];
    const points = currentTestPoints;
    const uutById = new Map(uuts.map((u) => [String(u.id), u]));
    // Function colors come from the same shared source the instrument-table
    // subsections use, so a recolor/rename in one surface shows in the other.
    const functionColorByKey = new Map(
      resolveSessionMeasurementAreas(currentSessionData).map((fn) => [fn.key, fn.color]),
    );

    // functionKey -> { id, name, unit, units, uutMap: Map(uutId -> { ...uut, points }) }
    const functionMap = new Map();
    const ensureFunction = ({ key, name, unit, units }) => {
      if (!functionMap.has(key)) {
        functionMap.set(key, {
          id: key,
          name,
          unit: unit || units?.[0] || "",
          units: Array.from(new Set([...(units || []), unit].filter(Boolean))),
          uutMap: new Map(),
          points: [],
        });
      } else {
        const existing = functionMap.get(key);
        existing.units = Array.from(
          new Set([...(existing.units || []), ...(units || []), unit].filter(Boolean)),
        );
        existing.unit = existing.units[0] || existing.unit || "";
      }
      return functionMap.get(key);
    };
    const ensureUut = (fnNode, uut) => {
      const uutId = String(uut.id);
      if (!fnNode.uutMap.has(uutId)) {
        fnNode.uutMap.set(uutId, { ...uut, id: uut.id, points: [] });
      }
      return fnNode.uutMap.get(uutId);
    };

    // 1. Seed function + UUT nodes from each UUT's declared functions so a UUT
    //    can host the first point of a function it can measure even before any
    //    point exists. Function headers remain visible even when their point
    //    list is empty, so the collapsed sidebar accurately reflects every UUT
    //    function available for a new point.
    resolveSessionMeasurementAreas(currentSessionData, { kind: "uut" }).forEach(ensureFunction);
    uuts.forEach((uut) => {
      instrumentMeasurementAreas(uut).forEach((fn) => {
        ensureUut(ensureFunction(fn), uut);
      });
    });

    // 2. Keep points directly under their function in authored order. The UUT
    // is a per-row assignment, not a grouping/sort key; this allows workflows
    // that intentionally alternate between UUTs chronologically.
    const unassignedPoints = [];
    points.forEach((tp) => {
      const fnNode = ensureFunction(measurementAreaLabelOf(tp));
      fnNode.points.push(tp);
      const ownerId = (tp.associatedUutIds || [])
        .map((id) => String(id))
        .find((id) => uutById.has(id));
      if (!ownerId) {
        // A legacy point with no meaningful function still belongs in the
        // explicit Unassigned bucket; ordinary unassigned rows remain within
        // their named function so the row-level UUT dropdown can resolve them.
        if (fnNode.id === UNASSIGNED_FUNCTION_ID) unassignedPoints.push(tp);
        return;
      }
      const uutNode = ensureUut(fnNode, uutById.get(ownerId));
      uutNode.points.push(tp);
    });

    const result = Array.from(functionMap.values())
      .map((node) => ({
        id: node.id,
        name: node.name,
        unit: node.unit,
        units: node.units || (node.unit ? [node.unit] : []),
        color: functionColorByKey.get(node.id) || null,
        points: node.points || [],
        uutGroups: Array.from(node.uutMap.values()),
      }));

    // 3. Points whose owning UUT is gone collapse into a single top-level bucket.
    if (unassignedPoints.length > 0) {
      result.push({
        id: UNASSIGNED_FUNCTION_ID,
        name: "Unassigned Points",
        unit: "",
        units: [],
        isUnassigned: true,
        uutGroups: [
          {
            id: UNASSIGNED_UUT_ID,
            description: "No UUT",
            isUnassigned: true,
            points: unassignedPoints,
          },
        ],
      });
    }

    return result;
  }, [currentSessionData, currentTestPoints]);

  useEffect(() => {
    if (!selectedSessionId) {
      setLoadedPreferencesSessionId(null);
      return;
    }

    if (loadedPreferencesSessionId === selectedSessionId ||
        String(currentSessionData?.id) !== String(selectedSessionId)) return;
    const preferences = readUiPreferences(selectedSessionId);
    const sizingPreferences = readUiSizingPreferences();
    const pointColumns = getSessionPointColumns(currentSessionData, readPointColumnDefaults(), preferences);
    setSidebarColumns(pointColumns.columns);
    setSidebarColumnOrder(pointColumns.order);
    setSidebarWidth(
      Number.isFinite(sizingPreferences.sidebarWidth)
        ? sizingPreferences.sidebarWidth
        : Number.isFinite(preferences.sidebarWidth)
          ? preferences.sidebarWidth
          : 550,
    );
    setIsSessionInfoOpen(preferences.isSessionInfoOpen ?? true);
    setIsRequirementsOpen(preferences.isRequirementsOpen ??
      ((preferences.isRiskInputsOpen ?? true) || (preferences.isMitigationInputsOpen ?? true)));
    // Missing preferences mean a first visit. Explicit empty arrays preserve
    // a user's collapsed groups, including a partially expanded point list.
    const expandByDefault = preferences.isGlobalExpanded !== false;
    const functionKeys = preferences.expandedFunctions ?? (expandByDefault ? sidebarData.map(fn => fn.id) : []);
    const uutKeys = preferences.expandedUuts ?? (expandByDefault
      ? sidebarData.flatMap(fn => fn.uutGroups.map(group => `${fn.id}::${group.id}`)) : []);
    setIsGlobalExpanded(preferences.isGlobalExpanded ?? sidebarData.every(fn => functionKeys.includes(fn.id)));
    setExpandedFunctions(new Set(functionKeys));
    setExpandedUuts(new Set(uutKeys));
    setCollapsedOverviewInstrumentFunctionKeys(
      new Set(preferences.collapsedOverviewInstrumentFunctionKeys || []),
    );
    setCollapsedDetailInstrumentFunctionKeys(
      new Set(preferences.collapsedDetailInstrumentFunctionKeys || []),
    );
    setActiveRangeIndices(preferences.activeRangeIndices || {});
    setAnalysisMode(preferences.analysisMode || currentSessionData.initialAnalysisMode || "overview");
    setShowContribution(preferences.showContribution ?? true);
    setScopedZoomLevels(
      sizingPreferences.scopedZoomLevels || normalizeSizingPreferences(preferences).scopedZoomLevels || {},
    );
    setSidebarColumnWidths(sizingPreferences.sidebarColumnWidths || {});
    setLoadedPreferencesSessionId(selectedSessionId);
  }, [selectedSessionId, currentSessionData?.id, loadedPreferencesSessionId, sidebarData]);

  useLayoutEffect(() => {
    if (!sidebarAutoFit) return undefined;
    const container = resultsContainerRef.current;
    const content = container?.querySelector(".measurement-points-table-content");
    if (!container || !content) return undefined;
    const fitToPoints = () => {
      const style = window.getComputedStyle(container);
      const available = container.clientWidth - (parseFloat(style.paddingLeft) || 0) -
        (parseFloat(style.paddingRight) || 0) - 16;
      // Measure the columns themselves. The sticky area headings and toolbar
      // use the viewport width and must not feed that width back into auto-fit.
      const columns = content.querySelector(".sidebar-column-headers") || content;
      const previousMinWidth = columns.style.minWidth;
      const previousWidth = columns.style.width;
      columns.style.minWidth = "0px";
      columns.style.width = "max-content";
      const naturalWidth = columns.getBoundingClientRect().width;
      columns.style.minWidth = previousMinWidth;
      columns.style.width = previousWidth;
      // Auto-fit may use the full workspace when the table cannot fit beside
      // the instrument pane. The divider stays reachable at the right edge.
      const pointsOnly = naturalWidth + 2 > available - 320;
      setWorkspacePane(pointsOnly ? "points" : "split");
      const nextWidth = Math.max(300, Math.min(available, naturalWidth + 2));
      setSidebarWidth(current => Math.abs(current - nextWidth) < 1 ? current : nextWidth);
    };
    fitToPoints();
    const observer = typeof ResizeObserver === "function" ? new ResizeObserver(fitToPoints) : null;
    observer?.observe(container);
    observer?.observe(content);
    window.addEventListener("resize", fitToPoints);
    return () => {
      observer?.disconnect();
      window.removeEventListener("resize", fitToPoints);
    };
  }, [sidebarAutoFit, workspacePane, sidebarData, sidebarColumns, sidebarColumnOrder, sidebarColumnWidths, scopedZoomLevels]);

  useLayoutEffect(() => {
    if (!instrumentAutoFit) return undefined;
    const container = resultsContainerRef.current;
    const pane = container?.querySelector('.results-content');
    if (!container || !pane) return undefined;
    let frame = null;
    const fit = () => {
      frame = null;
      const style = getComputedStyle(container);
      const available = container.clientWidth - (parseFloat(style.paddingLeft) || 0) - (parseFloat(style.paddingRight) || 0) - 16;
      const containerScale = container.getBoundingClientRect().width / container.offsetWidth || 1;
      const tables = [...pane.querySelectorAll('.instrument-equipment-table')].filter(table => table.getClientRects().length);
      if (!tables.length) return;
      const needed = Math.max(...tables.map(table => {
        const scroller = table.parentElement;
        const scale = (table.getBoundingClientRect().width / table.offsetWidth || 1) / containerScale;
        const natural = parseFloat(table.style.getPropertyValue('--instrument-natural-table-width')) || parseFloat(table.style.minWidth) || 1200;
        // An overflowing scroller can be wider than the pane during the transition.
        // It contributes no negative padding and must never consume the pane itself.
        const overhead = Math.max(0, (pane.getBoundingClientRect().width - scroller.getBoundingClientRect().width) / containerScale);
        return natural * scale + overhead + 2;
      }));
      const width = Math.max(300, Math.min(1800, available - Math.max(320, needed)));
      setSidebarWidth(previous => Math.abs(previous - width) < 1 ? previous : width);
    };
    const schedule = () => { if (frame === null) frame = requestAnimationFrame(fit); };
    const resize = typeof ResizeObserver === 'function' ? new ResizeObserver(schedule) : null;
    resize?.observe(container);
    const observer = new MutationObserver(schedule);
    observer.observe(pane, { subtree: true, childList: true, attributes: true, attributeFilter: ['style'] });
    window.addEventListener('resize', schedule);
    schedule();
    return () => { cancelAnimationFrame(frame); resize?.disconnect(); observer.disconnect(); window.removeEventListener('resize', schedule); };
  }, [instrumentAutoFit, scopedZoomLevels]);

  useEffect(() => {
    if (!pendingPointValueAdvance) return;
    const { functionId, uutId, unit, nextPointId, insert, afterPointId } = pendingPointValueAdvance;
    const fnGroup = sidebarData.find((group) => group.id === functionId);
    if (!fnGroup) {
      setPendingPointValueAdvance(null);
      return;
    }
    const nextPoint = nextPointId
      ? currentTestPoints.find((point) => point.id === nextPointId)
      : null;
    if (nextPoint) {
      const nextUutId = nextPoint.associatedUutIds?.[0] || null;
      setSelectedSidebarPointIds([nextPoint.id]);
      setSelectedTestPointId(nextPoint.id);
      setSelectedTestPointContextUutId(nextUutId);
      setPendingValueEditPointId(nextPoint.id);
    } else if (insert) {
      const settings = getFunctionPointSettings(currentSessionData, fnGroup.id);
      const newId = handleQuickAddPoint(
        fnGroup,
        uutId,
        settings,
        unit || fnGroup.unit || "",
        afterPointId,
      );
      if (newId != null) {
        setSelectedSidebarPointIds([newId]);
        setSelectedTestPointId(newId);
        setSelectedTestPointContextUutId(uutId || null);
      }
    }
    setPendingPointValueAdvance(null);
  }, [
    currentSessionData,
    currentTestPoints,
    pendingPointValueAdvance,
    sidebarData,
  ]);

  const sidebarValueColumnWidth = useMemo(
    () => getSidebarValueColumnWidth(currentTestPoints),
    [currentTestPoints],
  );

  // Exact top-to-bottom order of the point rows currently visible in the
  // sidebar. Shift-click must follow the active sort and skip collapsed rows.
  const visibleSidebarPointOrder = useMemo(() => {
    const visibleUutKeys = new Set();
    sidebarData.forEach((fnGroup) => {
      (fnGroup.uutGroups || []).forEach((group) => {
        visibleUutKeys.add(`${fnGroup.id}::${group.id}`);
      });
    });
    return getVisibleSidebarPointOrder(
      sidebarData,
      { expandedFunctions, expandedUuts: visibleUutKeys },
      sortSidebarPoints,
    );
  },
    [expandedFunctions, sidebarData, sortSidebarPoints],
  );

  // Ctrl+Enter advances through existing values, creating a point only at the
  // end. Plain Enter commits an inline edit without changing point selection.
  useEffect(() => {
    const onPointKey = event => {
      if (event.key !== "Enter" || !(event.ctrlKey || event.metaKey) || event.altKey || event.shiftKey || isInstrumentBuilderOpen) return;
      const target = event.target;
      if (target?.closest?.("input, textarea, select, [contenteditable=true], [role=dialog], [role=alertdialog], .floating-window-content")) return;
      if (document.querySelector("[role=alertdialog], [role=dialog]")) return;
      if (target?.closest?.("button") && !(event.ctrlKey || event.metaKey)) return;
      if (target !== document.body && target !== document.documentElement &&
          !target?.closest?.(".results-sidebar") && target !== window) return;
      const point = currentTestPoints.find(point => String(point.id) === String(selectedTestPointId));
      if (!point) return;
      const group = sidebarData.find(group => group.points?.some(p => p.id === point.id));
      if (!group) return;
      event.preventDefault();
      event.stopPropagation();
      const index = visibleSidebarPointOrder.findIndex(entry => String(entry.pointId) === String(point.id));
      setPendingPointValueAdvance({
        insert: event.ctrlKey || event.metaKey,
        afterPointId: point.id,
        nextPointId: visibleSidebarPointOrder[index + 1]?.pointId || null,
        functionId: group.id,
        uutId: selectedTestPointContextUutId || point.associatedUutIds?.[0] || null,
        unit: point.testPointInfo?.parameter?.unit || group.unit || "",
      });
    };
    window.addEventListener("keydown", onPointKey);
    return () => window.removeEventListener("keydown", onPointKey);
  }, [currentTestPoints, selectedTestPointId, selectedTestPointContextUutId, sidebarData, visibleSidebarPointOrder, isInstrumentBuilderOpen]);

  useEffect(() => {
    if (selectedSessionId && selectedTestPointId) {
      lastSelectedPointBySessionRef.current[selectedSessionId] =
        selectedTestPointId;
    }
  }, [selectedSessionId, selectedTestPointId]);

  const handleAnalysisModeChange = useCallback(
    (nextMode) => {
      if (nextMode !== "uncertaintyTool") {
        setAnalysisMode(nextMode);
        return;
      }

      const activePoint = currentTestPoints.find(
        (candidate) => String(candidate.id) === String(selectedTestPointId),
      );
      if (activePoint) {
        setAnalysisMode(nextMode);
        return;
      }

      const rememberedId = selectedSessionId
        ? lastSelectedPointBySessionRef.current[selectedSessionId]
        : null;
      const point =
        currentTestPoints.find(
          (candidate) => String(candidate.id) === String(rememberedId),
        ) || currentTestPoints[0];
      if (!point) {
        setAnalysisMode("overview");
        return;
      }

      const occurrence = visibleSidebarPointOrder.find(
        (entry) => String(entry.pointId) === String(point.id),
      );
      const contextUutId =
        occurrence?.contextUutId || point.associatedUutIds?.[0] || null;
      setSelectedTestPointId(point.id);
      setSelectedTestPointContextUutId(contextUutId);
      setSelectedUutId(null);
      setSelectedSidebarPointIds([point.id]);
      setSidebarSelectionAnchor({ pointId: point.id, contextUutId });
      setVirtualPoint(null);
      setCurrentUutSelection([]);
      setSelectedTablePointIds([]);
      setAnalysisMode("uncertaintyTool");
    },
    [
      currentTestPoints,
      selectedSessionId,
      selectedTestPointId,
      setSelectedTestPointId,
      visibleSidebarPointOrder,
    ],
  );

  useEffect(() => {
    if (!currentSessionData) return;
    const missingPoint = selectedTestPointId && !currentTestPoints.some(
      point => String(point.id) === String(selectedTestPointId),
    );
    const emptyBudget = analysisMode === "uncertaintyTool" && !selectedTestPointId && !virtualPoint;
    if (missingPoint || emptyBudget) returnToInstrumentOverview();
  }, [currentSessionData, currentTestPoints, selectedTestPointId, virtualPoint, analysisMode, returnToInstrumentOverview]);

  // --- LOGIC: Compute Data to Display ---
  const displayData = useMemo(() => {
    if (!currentSessionData) return null;

    const pointData = currentTestPoints.find(
      (point) => String(point.id) === String(selectedTestPointId),
    );
    if (selectedTestPointId && pointData) {

      const activeUutId = selectedTestPointContextUutId || pointData.activeUutId || pointData.associatedUutIds?.[0] || null;
      const activeUut = currentSessionData.uuts?.find(uut => String(uut.id) === String(activeUutId));
      const effectiveUutDescription = activeUut?.description || pointData.uutDescription || currentSessionData.uutDescription;
      const effectiveUutTolerance = activeUut
        ? pointData.uutTolerance || resolvePointRange(getPointUutRanges(activeUut), pointData.testPointInfo)
        : pointData.uutTolerance || currentSessionData.uutTolerance;

      const effectiveMeasurementAreaId = resolvePointAreaId(
        pointData,
        currentSessionData.uuts,
        currentSessionData.measurementAreas,
        activeUutId,
      );

      return {
        ...pointData,
        viewMode: "point",
        measurementAreaId: effectiveMeasurementAreaId,
        uutDescription: effectiveUutDescription,
        uutTolerance: effectiveUutTolerance,
        activeUutId: activeUutId,
      };
    }

    if (virtualPoint) {
      let activeUutId = null;
      if (
        virtualPoint.associatedUutIds &&
        virtualPoint.associatedUutIds.length > 0
      ) {
        activeUutId = virtualPoint.associatedUutIds[0];
      }
      return {
        ...virtualPoint,
        viewMode: "point",
        activeUutId: activeUutId,
      };
    }

    if (selectedUutId) {
      return { viewMode: "uut", id: selectedUutId };
    }

    if (selectedSessionId) {
      return { viewMode: "session", id: selectedSessionId };
    }

    return null;
  }, [
    currentSessionData,
    selectedTestPointId,
    currentTestPoints,
    virtualPoint,
    selectedTestPointContextUutId,
    selectedUutId,
    selectedSessionId,
  ]);

  // Shared sidebar point-row markup (used under every UUT and the Unassigned
  // bucket). Extracted so the Function -> UUT -> Point tree stays readable.
  const sidebarCellGroups = useMemo(() => new Map(sidebarData.map(group => {
    const points = group.isUnassigned ? group.uutGroups[0]?.points || [] : group.points || [];
    return [group.id, buildSidebarCellGroups(points, pendingSharedFieldEdit, formatPointQualifier)];
  })), [sidebarData, pendingSharedFieldEdit]);
  const sidebarInstrumentChoices = useStableChoices(useMemo(() => new Map(sidebarData.map(group => [group.id, {
    units: getMeasurementAreaUnits(currentSessionData, group.name),
    uuts: (group.uutGroups || []).filter(uut => !uut.isUnassigned).map(uut => ({ id: uut.id, label: formatInstrumentIdentity(uut) })),
  }])), [sidebarData, currentSessionData]));
  const sidebarSessionDefinitions = useSessionDefinitions(currentSessionData);
  const sidebarUutsById = useMemo(() => new Map((currentSessionData?.uuts || []).map(uut => [String(uut.id), uut])),
    [currentSessionData?.uuts]);
  // The space below the rows is the end of the list: points pasted there follow
  // the last visible point, or fill the last measurement area when it is empty.
  const openPointListMenu = event => {
    const rows = event.currentTarget.querySelector(".measurement-points-table-content");
    if (!rows || event.clientY < rows.getBoundingClientRect().bottom || event.target.closest("input, button, select, textarea")) return;
    event.preventDefault();
    const count = clipboardKind === "point" && ownsWorkspaceClipboard("point") ? clipboardPoint?.length || 0 : 0;
    // White space belongs to no measurement area or UUT, so pasted points keep
    // their own and go to the end of their area.
    setContextMenu({ x: event.pageX, y: event.pageY, items: [{
      label: count > 1 ? `Paste ${count} Points` : count ? "Paste Point" : "Paste Points", icon: faPaste, disabled: !count,
      action: () => {
        if (!count) return;
        handlePastePoint(null, null, null, null, null, true);
        setContextMenu(null);
      },
    }] });
  };
  const sidebarHighlightedPointIds = useMemo(() => new Set([
    ...selectedSidebarPointIds, highlightedActivePointId, ...selectedTablePointIds,
  ].filter(Boolean).map(String)), [selectedSidebarPointIds, highlightedActivePointId, selectedTablePointIds]);
  const sidebarSelectedPointIds = useMemo(() => new Set(selectedSidebarPointIds), [selectedSidebarPointIds]);
  const tableSelectedPointIds = useMemo(() => new Set(selectedTablePointIds), [selectedTablePointIds]);
  const renderSidebarPointRow = (tp, fnGroup, points = [], index = 0) => {
    const contextUutId = tp.activeUutId || tp.associatedUutIds?.[0] || null;
    const currentUut = sidebarUutsById.get(String(contextUutId));
    const cellGroups = sidebarCellGroups.get(fnGroup.id)?.[index] || {};
    return (
    <SidebarPointRow
      key={tp.id}
      point={tp}
      currentUutId={contextUutId || ""}
      currentUut={currentUut}
      uutName={formatInstrumentIdentity(
        currentUut || { name: "Unassigned" },
      )}
      uutOptions={sidebarInstrumentChoices.get(fnGroup.id)?.uuts}
      cellGroups={cellGroups}
      columnWidths={sidebarRenderedColumnWidths}
      columnOrder={sidebarColumnOrder}
      fillWidth={workspacePane === "points" && !sidebarAutoFit}
      authoredColumnWidths={sidebarColumnWidths}
      highlightedPointIdSet={sidebarHighlightedPointIds}
      preferredSharedEditPointId={selectedTestPointId}
      onRequestSharedMemberEdit={(pointId, field) =>
        setPendingSharedFieldEdit({ pointId, field })
      }
      onUutChange={(nextUutId, groupedPointIds = [tp.id]) => {
        const creatingUut = nextUutId === "__create_uut__";
        const nextUut = creatingUut ? {
          id: uuidv4(), name: "", description: "", measurementAreaNames: [fnGroup.name],
          instrument: { id: uuidv4(), manufacturer: "", model: "", description: "",
            functions: [{ name: "", unit: "", ranges: [{ id: uuidv4(), min: "", max: "", unit: "", resolution: "", tolerances: {} }] }] },
        } : (currentSessionData?.uuts || []).find(
          (uut) => String(uut.id) === String(nextUutId),
        );
        const runPointIds = pointsToAssign(selectedSidebarPointIds, [tp.id, ...groupedPointIds]);
        // A point in another measurement area only takes a UUT that area has.
        if (nextUut) sidebarData.forEach(group => {
          if (group.id === fnGroup.id || (!creatingUut && sidebarInstrumentChoices.get(group.id)?.uuts.some(uut => String(uut.id) === String(nextUut.id)))) return;
          group.points?.forEach(point => runPointIds.delete(String(point.id)));
        });
        const nextPoints = (currentSessionData?.testPoints || []).map((point) => {
          if (!runPointIds.has(String(point.id))) return point;
          return {
            ...point,
            associatedUutIds: nextUut ? [nextUut.id] : [],
            activeUutId: nextUut?.id || null,
            measurementAreaId: point.measurementAreaId || null,
            uutTolerance: resolvePointRange(getPointUutRanges(nextUut), point.testPointInfo),
          };
        });
        updateSession({ ...currentSessionData, testPoints: nextPoints,
          ...(creatingUut ? { uuts: [...(currentSessionData.uuts || []), nextUut] } : {}) });
        setSelectedTestPointContextUutId(nextUut?.id || null);
        if (nextUut) {
          setRiskResults(null);
          setVirtualPoint(null);
          // Keep the points highlighted so their UUT range can be chosen together.
          // A merged name can belong to a row that is not one of them.
          const assignedIds = selectedSidebarPointIds.filter(id => runPointIds.has(String(id)));
          const keptIds = assignedIds.length ? assignedIds : [tp.id];
          setSelectedTestPointId(pointToShow(keptIds, tp.id, selectedTestPointId));
          setSelectedSidebarPointIds(keptIds);
          setSelectedTablePointIds([]);
          setSelectedUutId(assignedIds.length > 1 ? null : nextUut.id);
          setCurrentUutSelection([nextUut.id]);
          setAnalysisMode("uncertaintyTool");
        }
      }}
      valueColumnWidth={sidebarValueColumnWidth}
      visibleColumns={visibleSidebarColumns}
      tmdeColumnDefinitions={tmdeColumnDefinitions}
      isSelected={sidebarSelectedPointIds.has(tp.id)}
      isActivePoint={highlightedActivePointId === tp.id}
      isTableSelected={tableSelectedPointIds.has(tp.id)}
      unitOptions={sidebarInstrumentChoices.get(fnGroup.id)?.units}
      liveRiskMetrics={pointRiskMap[tp.id]}
      liveUncertainty={pointUncertaintyMap[tp.id]}
      liveTmdeLimits={sidebarPointData.get(tp.id)?.tmdeLimits}
      limitResolution={sidebarPointData.get(tp.id)?.resolution}
      diagnostics={pointDiagnosticsMap[tp.id]}
      riskRequirements={sidebarPointData.get(tp.id)?.requirements}
      requirementSession={sidebarSessionDefinitions}
      isLiveRiskTarget={true}
      onSelect={(e) => handleSelectTestPoint(e, tp.id, contextUutId)}
      onShowRiskBreakdown={(key) => setPendingRiskBreakdown(key)}
      autoEditValue={pendingValueEditPointId === tp.id}
      autoEditField={
        String(pendingSharedFieldEdit?.pointId ?? "") === String(tp.id)
          ? pendingSharedFieldEdit.field
          : null
      }
      onAutoEditConsumed={() => setPendingValueEditPointId(null)}
      onAutoEditFieldConsumed={() => setPendingSharedFieldEdit(null)}
      onAdvanceValue={({ insert = false } = {}) =>
        setPendingPointValueAdvance({
          insert,
          afterPointId: tp.id,
          functionId: fnGroup.id,
          uutId: contextUutId,
          unit: tp.testPointInfo?.parameter?.unit || fnGroup.unit || "",
          nextPointId: visibleSidebarPointOrder[
            visibleSidebarPointOrder.findIndex(entry => String(entry.pointId) === String(tp.id)) + 1
          ]?.pointId || null,
        })
      }
      onSave={handleInlinePointUpdate}
      onContextMenu={(e, p) => {
        e.preventDefault();
        e.stopPropagation();
        setContextMenu({
          x: e.pageX,
          y: e.pageY,
          items: [
            {
              label: selectedSidebarPointIds.includes(p.id) && selectedSidebarPointIds.length > 1 ? `Copy ${selectedSidebarPointIds.length} Points` : "Copy Point",
              action: () => handleCopyPoint(
                selectedSidebarPointIds.includes(p.id)
                  ? currentTestPoints.filter(point => selectedSidebarPointIds.includes(point.id))
                  : p,
              ),
              icon: faCopy,
            },
            {
              label: selectedSidebarPointIds.includes(p.id) && selectedSidebarPointIds.length > 1 ? `Cut ${selectedSidebarPointIds.length} Points` : "Cut Point",
              action: () =>
                handleCutPoint(
                  selectedSidebarPointIds.includes(p.id)
                    ? currentTestPoints.filter((point) =>
                        selectedSidebarPointIds.includes(point.id),
                      )
                    : p,
                ),
              icon: faCut,
            },
            ...(clipboardKind === "point" && clipboardPoint
              ? [
                  {
                    label: clipboardPoint.length > 1 ? `Paste ${clipboardPoint.length} Points` : "Paste Point",
                    action: () => handlePastePoint(contextUutId, p.measurementAreaId, null, p.id),
                    icon: faPaste,
                  },
                ]
              : []),
            ...(selectedSidebarPointIds.length <= 1
              ? [
                  {
                    label: "Copy Budget",
                    action: () => handleCopyBudget(p),
                    icon: faCopy,
                  },
                ]
              : []),
            ...(clipboardKind === "budget" && clipboardBudget
              ? [
                  {
                    label: "Paste Budget",
                    action: () =>
                      handlePasteBudget(
                        selectedSidebarPointIds.includes(p.id)
                          ? selectedSidebarPointIds
                          : [p.id],
                      ),
                    icon: faPaste,
                  },
                ]
              : []),
            {
              label: `Delete ${
                selectedSidebarPointIds.includes(p.id)
                  ? selectedSidebarPointIds.length
                  : 1
              } Point${
                selectedSidebarPointIds.includes(p.id) &&
                selectedSidebarPointIds.length !== 1
                  ? "s"
                  : ""
              }`,
              action: () =>
                handleDeleteTestPoint(
                  selectedSidebarPointIds.includes(p.id)
                    ? selectedSidebarPointIds
                    : p.id,
                ),
              icon: faTrashAlt,
              className: "destructive",
            },
          ],
        });
      }}
    />
    );
  };

  const sidebarColumnHeaders = useMemo(() => {
    const gridTemplateColumns = getSidebarGridTemplate(
      visibleSidebarColumns,
      sidebarValueColumnWidth,
      sidebarRenderedColumnWidths,
      sidebarColumnOrder,
      workspacePane === "points" && !sidebarAutoFit,
      sidebarColumnWidths,
    );
    const orderedVisibleColumns = getVisibleSidebarColumnOrder(
      visibleSidebarColumns,
      sidebarColumnOrder,
    );
    const headerConfig = {
      uut: ["UUT"],
      section: ["Sect.", { align: "center", title: "Section" }],
      value: [
        "Value",
        {
          className:
            orderedVisibleColumns[0] === "value" ? "sidebar-value-sticky" : "",
        },
      ],
      qualifier: ["Qual."],
      tolerance: ["Tolerance (±)"],
      lowLimit: ["UUT Low", { title: "UUT Low Limit" }],
      highLimit: ["UUT High", { title: "UUT High Limit" }],
      standardUncertainty: [
        "Std. Unc.",
        { align: "center", title: "Standard Uncertainty (combined)" },
      ],
      measurementUncertainty: [
        "Exp. Unc.",
        { align: "center", title: "Measurement Uncertainty (expanded)" },
      ],
      tmdeLow: ["TMDE Low"],
      tmdeHigh: ["TMDE High"],
      uutBias: ["UUT Bias"],
      tmdeBias: ["TMDE Bias"],
      tur: ["TUR", { align: "center" }],
      tar: ["TAR", { align: "center" }],
      observedReop: [
        "REOP @ TUR",
        { align: "center", title: "REOP at Test-Point TUR" },
      ],
      pfa: ["PFA", { align: "center" }],
      pfr: ["PFR", { align: "center" }],
      maxReop: ["Max REOP", { align: "center", title: "Maximum REOP" }],
      trueReop: ["R_meas", { align: "center" }],
      gbMult: ["GB Mult", { align: "center" }],
      gbLow: ["GB Low", { title: "GB Lower Limit" }],
      gbHigh: ["GB High", { title: "GB Upper Limit" }],
      gbPfa: ["PFA + GB", { align: "center", title: "PFA with Guardband" }],
      gbPfr: ["PFR + GB", { align: "center", title: "PFR with Guardband" }],
      gbCalInt: [
        "Cal Int + GB",
        { align: "center", title: "Calibration Interval with Guardband" },
      ],
      gbMeasRel: [
        "Target REOP + GB",
        { align: "center", title: "Targeted REOP with Guardband" },
      ],
      noGbPfa: [
        "PFA no GB",
        { align: "center", title: "PFA without Guardband" },
      ],
      noGbPfr: [
        "PFR no GB",
        { align: "center", title: "PFR without Guardband" },
      ],
      noGbCalInt: [
        "Cal Int no GB",
        { align: "center", title: "Calibration Interval without Guardband" },
      ],
      noGbMeasRel: [
        "Target REOP no GB",
        { align: "center", title: "Targeted REOP without Guardband" },
      ],
    };

    POINT_REQUIREMENT_FIELDS.forEach(field => { headerConfig[requirementColumn(field)] = [field.sidebarLabel, { title: field.tooltip }]; });
    tmdeColumnDefinitions.forEach(column => { headerConfig[column.key] = [column.label]; });
    return (
      <div className="sidebar-column-headers" style={{ gridTemplateColumns }}>
        {orderedVisibleColumns.map((key) =>
          renderSidebarColumnHeader(key, ...(headerConfig[key] || [key])),
        )}
      </div>
    );
  }, [visibleSidebarColumns, sidebarValueColumnWidth, sidebarRenderedColumnWidths,
    sidebarColumnOrder, workspacePane, sidebarAutoFit, sidebarColumnWidths, renderSidebarColumnHeader, tmdeColumnDefinitions]);

  const sidebarSortGroups = getVisibleSidebarColumnOrder(visibleSidebarColumns, sidebarColumnOrder).reduce((groups, key) => {
    const pairs = { lowLimit: ["lowLimit", "highLimit"], highLimit: ["lowLimit", "highLimit"], tmdeLow: ["tmdeLow", "tmdeHigh"], tmdeHigh: ["tmdeLow", "tmdeHigh"], gbLow: ["gbLow", "gbHigh"], gbHigh: ["gbLow", "gbHigh"] };
    const keys = (pairs[key] || [key]).filter(k => sidebarColumns[k]);
    if (!groups.some(g => g.keys.includes(key))) groups.push({ key: keys[0], keys, label: keys.includes("lowLimit") || keys.includes("highLimit") ? "Tolerance (Limits)" : keys.includes("tmdeLow") || keys.includes("tmdeHigh") ? "TMDE Limits" : keys.includes("gbLow") || keys.includes("gbHigh") ? "GB Limits" : tmdeColumnDefinitions.find(column => column.key === key)?.label || SIDEBAR_COLUMN_LABELS[key] });
    return groups;
  }, []);
  const moveSidebarSortGroup = (source, target, addedKeys, position) => {
    const from = sidebarSortGroups.find(g => g.key === source) || (addedKeys && { key: source, keys: addedKeys }), to = sidebarSortGroups.find(g => g.key === target);
    if (!from || from === to) return;
    if (!target) {
      editView({ sidebarColumnOrder: previous => [...previous.filter(key => !from.keys.includes(key)), ...from.keys] });
      return;
    }
    if (!to) return;
    editView({ sidebarColumnOrder: previous => {
      const next = normalizeSidebarColumnOrder([...previous, ...tmdeColumnDefinitions.map(column => column.key)]).filter(key => !from.keys.includes(key));
      const movingDown = position ? position === "after" : sidebarSortGroups.indexOf(from) < sidebarSortGroups.indexOf(to);
      const insertion = movingDown ? next.indexOf(to.keys.at(-1)) + 1 : next.indexOf(to.keys[0]);
      next.splice(insertion, 0, ...from.keys);
      return next;
    } });
  };

  // The tutorial arranges the workspace for a lesson without leaving undo steps:
  // Ctrl+Z should take back only what the user did.
  const arrangeView = patch => {
    const { values, sessionId } = viewHistory.current;
    restoreView(Object.fromEntries(Object.entries(patch).map(([key, update]) =>
      [key, typeof update === "function" ? update(values[key]) : update])), sessionId);
  };
  // What the tutorial can see and do, as of this render.
  const tutorialApp = {
    sessions, session: currentSessionData, updateSession, editView: arrangeView,
    selectedPointIds: selectedSidebarPointIds,
    viewReady: loadedPreferencesSessionId === selectedSessionId,
    view: { isSessionInfoOpen, isRequirementsOpen, sidebarWidth, sidebarAutoFit, workspacePane },
    createSession: addSession,
    selectSession: handleSelectSession,
    deleteSession: removeSession,
    undo: undoLastSessionChange,
    expandArea: key => setExpandedFunctions(previous => previous.has(key) ? previous : new Set(previous).add(key)),
    selectPoint: (point, uutId) => {
      setSelectedTestPointId(point.id);
      setSelectedSidebarPointIds([point.id]);
      setSelectedTestPointContextUutId(uutId ?? null);
      setSelectedUutId(null);
      setVirtualPoint(null);
    },
    // Like Escape: no row stays highlighted, and the open budget stays.
    deselectPoints: () => {
      setDismissedPointId(selectedTestPointId);
      setSidebarSelectionAnchor(null);
      setSelectedSidebarPointIds([]);
      setSelectedTablePointIds([]);
    },
    setWorkspace: (workspace, paneWidth = 560) => {
      setAnalysisMode(workspace === "budget" ? "uncertaintyTool" : "overview");
      // The right pane must also be reachable from full-width test points.
      arrangeView({ workspacePane: "split", sidebarAutoFit: false, instrumentAutoFit: false,
        sidebarWidth: width => Math.min(width, Math.max(300, window.innerWidth - paneWidth)) });
    },
  };

  const cycleWorkspaceFit = () => {
    const next = { workspacePane: "split", sidebarAutoFit: false, instrumentAutoFit: false, sidebarWidth };
    if (sidebarAutoFit) {
      Object.assign(next, { workspacePane: "points", isSessionInfoOpen: false, isRequirementsOpen: false });
    } else if (workspacePane === "points") {
      // Reveal the instrument pane before measuring its tables; a full-width
      // point list otherwise leaves the pane with no measurable content.
      Object.assign(next, { sidebarWidth: 300, instrumentAutoFit: true });
    } else {
      next.sidebarAutoFit = true;
    }
    editView(next);
  };

  const renderFunctionPointActions = (fnGroup) => {
    const settings = getFunctionPointSettings(currentSessionData, fnGroup.id);
    const settingsOpen = openFunctionSettingsId === fnGroup.id;

    return (
      <>
        <div
          className={`function-point-settings${settingsOpen ? " is-open" : ""}`}
          onClick={(event) => event.stopPropagation()}
        >
          <button
            type="button"
            className={`function-point-settings-button${settingsOpen ? " is-active" : ""}`}
            data-tour="function-settings"
            title={`${fnGroup.name} measurement area settings`}
            aria-label={`${fnGroup.name} measurement area settings`}
            aria-haspopup="dialog"
            aria-expanded={settingsOpen}
            onClick={(event) => {
              pointSettingsAnchorRef.current = event.currentTarget;
              setOpenFunctionSettingsId((current) =>
                current === fnGroup.id ? null : fnGroup.id,
              );
            }}
          >
            <FontAwesomeIcon icon={faCog} />
          </button>
          {settingsOpen && (
            <MeasurementAreaPopover anchorRef={pointSettingsAnchorRef} onClose={() => setOpenFunctionSettingsId(null)}>
            <div
              className="function-point-settings-menu"
              data-tour="function-settings-menu"
              role="dialog"
              aria-label={`${fnGroup.name} measurement area settings`}
            >
              <div className="function-point-settings-heading">
                <strong>Measurement Area Settings</strong>
              </div>
              <div className="function-point-type-options" role="radiogroup" aria-label="New point type">
                {[
                  ["direct", "Direct"],
                  ["derived", "Derived"],
                ].map(([value, label]) => (
                  <button
                    key={value}
                    type="button"
                    role="radio"
                    aria-checked={settings.mode === value}
                    className={settings.mode === value ? "is-selected" : ""}
                    onClick={() => updateFunctionPointSettings(fnGroup, { mode: value })}
                  >
                    {label}
                  </button>
                ))}
              </div>
              {settings.mode === "derived" && (
                <label className="function-point-setting-check">
                  <input
                    type="checkbox"
                    checked={settings.reuseEquation}
                    onChange={(event) =>
                      updateFunctionPointSettings(fnGroup, {
                        reuseEquation: event.target.checked,
                      })
                    }
                  />
                  <span>
                    <strong>Reuse the first point's equation</strong>
                    <small>New derived points start with the same equation and variables.</small>
                  </span>
                </label>
              )}
              <label className="function-point-setting-check">
                <input
                  type="checkbox"
                  checked={settings.reuseBudget}
                  onChange={(event) =>
                    updateFunctionPointSettings(fnGroup, {
                      reuseBudget: event.target.checked,
                    })
                  }
                />
                <span>
                  <strong>Reuse the first point's budget</strong>
                  <small>New points carry over entire budget of initial point.</small>
                </span>
              </label>
            </div>
            </MeasurementAreaPopover>
          )}
        </div>
        <SymbolButton
          type="button"
          className="function-point-settings-button function-point-delete-button range-header-action-btn range-header-action-btn--delete"
          title="Delete Measurement Area"
          aria-label={`Delete ${fnGroup.name} measurement area`}
          onClick={event => {
            event.stopPropagation();
            const area = { name: fnGroup.name, key: fnGroup.id };
            const dependencies = getMeasurementAreaDependencies(currentSessionData, area);
            const notification = {
              title: `Delete ${area.name}`,
              message: getMeasurementAreaDeletionConfirmationMessage(dependencies, area),
              confirmText: "Delete",
              secondaryText: "Cancel",
              onSecondary: () => setAppNotification(null),
              onConfirm: () => {
                setAppNotification(null);
                setOpenFunctionSettingsId(null);
                const viewedPoint = currentTestPoints.find(
                  point => String(point.id) === String(selectedTestPointId),
                ) || virtualPoint;
                if (viewedPoint && measurementAreaKeyOf(viewedPoint) === area.key) {
                  returnToInstrumentOverview();
                }
                updateSession(deleteMeasurementArea(currentSessionData, area));
              },
            };
            if (confirmRecordDeletes) setAppNotification(notification);
            else notification.onConfirm();
          }}
         />
        <div
          className="function-point-actions"
          onClick={(event) => event.stopPropagation()}
        >
          <SymbolButton add
            type="button"
            className="btn-icon-only small function-point-add-button"
            data-tour="add-measurement-point"
            onClick={(event) => {
              pointUnitAnchorRef.current = event.currentTarget;
              setExpandedFunctions((previous) =>
                new Set(previous).add(fnGroup.id),
              );
              setPendingPointUnitChoice(null);
              openQuickAddPoint(fnGroup, null, settings);
            }}
            title={
              settings.mode === "derived"
                ? "Add derived point"
                : "Add direct point"
            }
            aria-label={
              settings.mode === "derived"
                ? "Add derived point"
                : "Add direct point"
            }
           />
          {pendingPointUnitChoice?.functionId === fnGroup.id && (
              <MeasurementAreaPopover anchorRef={pointUnitAnchorRef} onClose={() => setPendingPointUnitChoice(null)}>
              <div
                className="budget-settings-menu point-unit-picker function-point-unit-picker"
                data-tour="measurement-point-menu"
                role="menu"
                aria-label="Choose test point unit"
                onClick={(event) => event.stopPropagation()}
              >
                <h5 className="point-unit-picker-title">Choose unit</h5>
                {pendingPointUnitChoice.units.map((unit) => (
                  <button
                    key={unit}
                    type="button"
                    role="menuitem"
                    onClick={() =>
                      handleQuickAddPoint(
                        fnGroup,
                        pendingPointUnitChoice.uutId,
                        pendingPointUnitChoice.settings,
                        unit,
                      )
                    }
                  >
                    {getUnitDisplayLabel(unit)}
                  </button>
                ))}
                <button
                  type="button"
                  className="point-unit-picker-cancel"
                  onClick={() => setPendingPointUnitChoice(null)}
                >
                  Cancel
                </button>
              </div>
              </MeasurementAreaPopover>
            )}
        </div>
      </>
    );
  };

  return (
    <ThemeContext.Provider value={isDarkMode}>
      <TableSizeHistoryContext.Provider value={recordHistoryAction}>
      <SessionUnitsProvider units={currentSessionData?.customUnits || []} onChange={customUnits => { if (currentSessionData) updateSessionCustomUnits(currentSessionData.id, customUnits); }}>
      <div className="App uncertainty-module">
        {/* ... (Existing Modals) ... */}
        {appNotification && (
          <NotificationModal
            isOpen={true}
            onClose={() => {
              if (appNotification?.onClose) appNotification.onClose();
              setAppNotification(null);
            }}
            title={appNotification.title}
            message={appNotification.message}
            confirmText={appNotification.confirmText}
            cancelText={appNotification.cancelText}
            isIconConfirm={appNotification.isIconConfirm}
            onConfirm={appNotification.onConfirm}
            secondaryText={appNotification.secondaryText}
            onSecondary={appNotification.onSecondary}
            secondaryIsPrimary={appNotification.secondaryIsPrimary}
            inputLabel={appNotification.inputLabel}
            inputPlaceholder={appNotification.inputPlaceholder}
            initialInputValue={appNotification.initialInputValue}
            validateInput={appNotification.validateInput}
          />
        )}

        <BugReportModal
          isOpen={isBugReportOpen}
          onClose={() => setIsBugReportOpen(false)}
          reports={bugReports}
          onLoad={loadBugReports}
          loadState={bugReportsLoadState}
          onSave={saveBugReport}
          onDelete={handleDeleteBugReport}
        />
        <GuidedTutorial isOpen={isWalkthroughOpen} onClose={() => setIsWalkthroughOpen(false)} app={tutorialApp} />
        {currentSessionData && (
          <>
            {" "}
            <UnitConverter
              isOpen={isConverterOpen}
              onClose={() => setIsConverterOpen(false)}
            />{" "}
            {isTraceabilityOpen && (
              <Suspense fallback={null}>
                <ReverseTraceabilityTool
                  isOpen
                  onClose={() => setIsTraceabilityOpen(false)}
                />
              </Suspense>
            )}{" "}
          </>
        )}
        <UnresolvedToleranceModal
          isOpen={!!unresolvedToleranceModal}
          matches={unresolvedToleranceModal?.matches}
          instrumentName={unresolvedToleranceModal?.instrumentName}
          onSelect={(selected) => {
            unresolvedToleranceModal.onSelect(selected);
          }}
          onClose={() => setUnresolvedToleranceModal(null)}
        />

        {/* Keep library editors and queued note saves alive while another instrument editor is open. */}
        <InstrumentLibraryModal
          zoom={scopedZoomLevels['instrument-library'] || 1}
          isOpen={isInstrumentBuilderOpen && instrumentModalConfig.mode === "library"}
          onClose={() => setIsInstrumentBuilderOpen(false)}
          instruments={instruments} flushLibraryRef={flushLibraryRef}
          loadError={instrumentLibraryError} onRefresh={refreshInstrumentLibrary}
          libraryDraftRows={libraryDraftRows} onChangeDrafts={changeLibraryDrafts}
          onSaveToLibrary={(instrument, options) => saveInstrument(instrument, { ...options, syncSessionId: currentSessionData?.id })}
          onDelete={deleteInstrument} onBatchAdd={handleBatchAddInstruments}
          onInstrumentSynced={reconcileSyncedInstrument}
        />
        {instrumentModalConfig.mode !== "library" && <UniversalInstrumentModal
          showToast={showToast}
          isOpen={isInstrumentBuilderOpen}
          onClose={() => setIsInstrumentBuilderOpen(false)}
          onSave={handleUniversalModalSave}
          onSaveToLibrary={(instrument, options) => saveInstrument(instrument, { ...options, syncSessionId: currentSessionData?.id })}
          onInstrumentSynced={reconcileSyncedInstrument}
          onDelete={deleteInstrument}
          onBatchAdd={handleBatchAddInstruments}
          instruments={instruments}
          mode={instrumentModalConfig.mode}
          initialData={instrumentModalConfig.data}
        />}

        <NotificationModal
          isOpen={!!confirmationModal}
          onClose={() => setConfirmationModal(null)}
          title={confirmationModal?.title}
          message={confirmationModal?.message}
          confirmText={confirmationModal?.confirmText || "Delete"}
          isIconConfirm
          onConfirm={confirmationModal?.onConfirm}
        />
        {displayData && displayData.id && displayData.viewMode === "point" && (
          <ToleranceToolModal
            isOpen={isToleranceModalOpen}
            onClose={() => setIsToleranceModalOpen(false)}
            onSave={(data) => {
              updateTestPointData(data);
            }}
            testPointData={displayData}
          />
        )}
        <FullBreakdownModal
          isOpen={!!breakdownPoint}
          breakdownData={breakdownPoint}
          onClose={() => setBreakdownPoint(null)}
        />
        <TestPointInfoModal
          isOpen={!!infoModalPoint}
          testPoint={infoModalPoint}
          onClose={() => setInfoModalPoint(null)}
        />
        {contextMenu && (
          <ContextMenu
            menu={contextMenu}
            onClose={() => setContextMenu(null)}
          />
        )}

        <div className="content-area uncertainty-analysis-page" ref={zoomRootRef}>
          {/* Module chrome — mirrors the AC-Shunt module's .app-chrome header
              (brand block on the left, a meta-icon tool cluster on the right).
              The floating draggable toolbar was removed; the global window
              chrome + theme toggle live in the workbench top bar above. */}
          <header className="app-chrome app-chrome-zoom-surface">
            <div className="app-chrome-bar scoped-zoom-content">
              <div className="app-chrome-brand">
                <div
                  className="app-chrome-brand-mark"
                  role="img"
                  aria-label="Uncertalytics"
                >
                  <span className="app-chrome-brand-mark-plate">
                    <div className="app-chrome-brand-mark-img">
                      <HeaderEmblem />
                    </div>
                  </span>
                </div>
                <div className="app-chrome-brand-text">
                  <span className="app-chrome-brand-name">
                    Uncertalytics
                  </span>
                  <div className="app-chrome-brand-eyebrow">
                    <span className="app-chrome-brand-sub">
                      Uncertainty &amp; Risk Analysis Tool
                    </span>
                    <span className="app-chrome-brand-version">v1.0</span>
                  </div>
                </div>
              </div>

              <div
                className="app-chrome-meta app-chrome-meta--nav"
                role="group"
                aria-label="Tools"
              >
                <UiSettings />
                <div
                  className="app-chrome-meta-group app-chrome-meta-group--tools"
                  aria-label="Session tools"
                >
                  <button
                    type="button"
                    className={`app-chrome-meta-icon${isInstrumentBuilderOpen ? " is-active" : ""}`}
                    onClick={() => {
                      if (isInstrumentBuilderOpen) {
                        setIsInstrumentBuilderOpen(false);
                      } else {
                        handleOpenLibrary();
                      }
                    }}
                    title="Instrument Library"
                    aria-label="Instrument Library"
                    data-library-toggle
                    data-ui-toggle
                    aria-expanded={isInstrumentBuilderOpen}
                  >
                    <FontAwesomeIcon icon={faBookOpen} />
                  </button>
                  <button
                    type="button"
                    className={`app-chrome-meta-icon${isTraceabilityOpen ? " is-active" : ""}`}
                    onClick={() => setIsTraceabilityOpen((o) => !o)}
                    title="Reverse traceability"
                    aria-label="Reverse traceability"
                    data-ui-toggle
                    aria-expanded={isTraceabilityOpen}
                  >
                    <FontAwesomeIcon icon={faHistory} />
                  </button>
                  <button
                    type="button"
                    className={`app-chrome-meta-icon${isConverterOpen ? " is-active" : ""}`}
                    onClick={() => setIsConverterOpen((o) => !o)}
                    title="Unit converter"
                    aria-label="Unit converter"
                    data-ui-toggle
                    aria-expanded={isConverterOpen}
                  >
                    <FontAwesomeIcon icon={faRightLeft} />
                  </button>
                  {AcShuntImportTool && <AcShuntImportTool instruments={instruments} onImport={async session => { await importSession(session, new Map(), { requireSaved: true, reuseSharedInstruments: true }); }} />}
                </div>

                <span className="app-chrome-meta-sep" aria-hidden="true" />

                <div
                  className="app-chrome-meta-group app-chrome-meta-group--tools"
                  aria-label="Import and export"
                >
                  <SessionExportButton onExport={handleSaveToFile} />
                  <label
                    className="app-chrome-meta-icon"
                    htmlFor="uncertainty-load-pdf"
                    title="Import session PDF or JSON backup"
                  >
                    <FontAwesomeIcon icon={faFolderOpen} />
                  </label>
                  <input
                    type="file"
                    id="uncertainty-load-pdf"
                    accept=".json,.pdf"
                    aria-label="Import session PDF or JSON backup"
                    style={{ display: "none" }}
                    onChange={handleLoadFromFile}
                  />
                </div>

                <span className="app-chrome-meta-sep" aria-hidden="true" />

                <div
                  className="app-chrome-meta-group app-chrome-meta-group--tools"
                  aria-label="Feedback"
                >
                  <button
                    type="button"
                    className="app-chrome-meta-icon"
                    data-tour="help-walkthrough"
                    onClick={() => setIsWalkthroughOpen(open => !open)}
                    title="Open walkthrough"
                    aria-label="Open walkthrough"
                    data-ui-toggle
                    aria-expanded={isWalkthroughOpen}
                  >
                    <FontAwesomeIcon icon={faQuestionCircle} />
                  </button>
                  {!workbenchIssues && (<button
                    type="button"
                    className="app-chrome-meta-icon"
                    onClick={() => setIsBugReportOpen(open => !open)}
                    title="Report an issue"
                    aria-label="Report an issue"
                    data-ui-toggle
                    aria-expanded={isBugReportOpen}
                  >
                    <FontAwesomeIcon icon={faBug} />
                  </button>)}
                  {headerExtras}
                  {showThemeToggle && (
                    <button
                      type="button"
                      className="app-chrome-meta-icon"
                      data-theme-toggle
                      onClick={toggleTheme}
                      title={
                        theme === "dark"
                          ? "Switch to light mode"
                          : "Switch to dark mode"
                      }
                      aria-label={
                        theme === "dark"
                          ? "Switch to light mode"
                          : "Switch to dark mode"
                      }
                    >
                      <FontAwesomeIcon
                        icon={theme === "dark" ? faSun : faMoon}
                      />
                    </button>
                  )}
                </div>
              </div>
            </div>
          </header>

          <div className={`results-workflow-container workspace-pane-${workspacePane}${sidebarAutoFit ? " workspace-pane-autofit" : ""}${instrumentAutoFit ? " workspace-pane-instrument-fit" : ""}`} ref={resultsContainerRef}>
            <aside
              className="results-sidebar"
              style={{
                width: `${sidebarWidth}px`,
                minWidth: `${sidebarWidth}px`,
                maxWidth: `${sidebarWidth}px`,
                position: "relative",
                display: "flex",
                flexDirection: "column",
              }}
            >
              <div
                className="sidebar-header"
                style={{ alignItems: "flex-end" }}
              >
                <div className="session-controls">
                  <label htmlFor={sessions.length > 0 ? "session-select" : undefined}>
                    Analysis Session
                  </label>
                  {sessions.length > 0 ? (
                    <select
                      id="session-select"
                      className="session-selector"
                      value={selectedSessionId || ""}
                      onChange={(e) =>
                        handleSelectSession(Number(e.target.value))
                      }
                    >
                      {sessions.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <div className="session-empty-label" role="status">
                      {!sessionsLoaded ? "Loading sessions…" : sessionLoadIssue ? "No sessions loaded" : "No sessions yet"}
                    </div>
                  )}
                </div>
                <div className="sidebar-view-controls">
                  <SymbolButton add
                    onClick={handleAddNewSession}
                    data-tour="add-session"
                    title="Add New Session"
                    className="sidebar-action-button"
                   />
                  {sessions.length > 0 && (
                    <SymbolButton
                      onClick={() => handleDeleteSession(selectedSessionId)}
                      title="Delete Session"
                      className="sidebar-action-button delete"
                     />
                  )}
                </div>
              </div>

              <SessionLoadWarning issue={sessionLoadIssue} onRetry={retrySessionLoad} onDismiss={dismissSessionLoadIssue} />

              {/* === SIDEBAR LIST === */}
              <div className="measurement-point-list" onPointerDownCapture={() => claimWorkspaceSelection("points")}
                onContextMenu={openPointListMenu}>
                <div className="sidebar-session-info-zoom-surface">
                  <div className="scoped-zoom-content">
                    {/* Session metadata stays in the sidebar; Instrument Overview
                        now lives in the first workspace tab. */}
                    <SidebarSessionHeader
                      sessionData={currentSessionData}
                      onUpdate={updateSession}
                      isSessionInfoOpen={isSessionInfoOpen}
                      onSessionInfoOpenChange={value => editView({ isSessionInfoOpen: value })}
                      isRequirementsOpen={isRequirementsOpen}
                      onRequirementsOpenChange={value => editView({ isRequirementsOpen: value })}
                    />
                  </div>
                </div>

                <div className="measurement-points-zoom-surface">
                  <div className="scoped-zoom-content">

                {/* 3. MEASUREMENT POINTS */}
                <div className="sidebar-global-actions">
                  <div className="sidebar-section-toggle sidebar-measurement-title-toggle">
                    <span className="sidebar-section-title">
                      Test Points
                    </span>
                  </div>

                  <div className="sidebar-actions-group">
                    {/* Eyeball Button Removed - Moved to HeaderToolbox */}

                      <>
                        {/* Expand/Collapse All */}
                        <button
                          onClick={handleToggleExpandAll}
                          data-ui-toggle
                          aria-pressed={isGlobalExpanded}
                          title={isGlobalExpanded ? "Collapse All" : "Expand All"}
                          className="sidebar-action-btn-organic"
                        >
                          <FontAwesomeIcon
                            icon={
                              isGlobalExpanded
                                ? faCompressArrowsAlt
                                : faExpandArrowsAlt
                            }
                          />
                        </button>

                        <div className="sidebar-column-menu" ref={columnMenuRef}>
                          <button title="Columns" aria-label="Columns" aria-haspopup="dialog" aria-expanded={isColumnMenuOpen}
                            data-tour="sidebar-columns" className={`sidebar-action-btn-organic ${isColumnMenuOpen ? "active" : ""}`}
                            onClick={() => setIsColumnMenuOpen(open => !open)}><ToolbarLayoutIcon reorder /></button>
                          {isColumnMenuOpen && <SidebarColumnPopover savedPosition={columnMenuPosition} onMove={moveColumnMenu} anchorRef={columnMenuRef} onClose={() => setIsColumnMenuOpen(false)}>
                            <PointColumnMenu sections={[
                            {
                              group: "Measurement",
                              cols: [
                                { key: "uut", label: "UUT" },
                                { key: "section", label: "Section" },
                                { key: "value", label: "Value" },
                                { key: "qualifier", label: "Qualifier" },
                                { key: "tolerance", label: "Tolerance (±)" },
                                { key: "lowLimit", keys: ["lowLimit", "highLimit"], label: "Tolerance (Limits)" },
                                {
                                  key: "standardUncertainty",
                                  label: "Comb. Uncertainty",
                                },
                                {
                                  key: "measurementUncertainty",
                                  label: "Exp. Uncertainty",
                                },
                                { key: "uutBias", label: "UUT Bias" },
                                { key: "tmdeBias", label: "TMDE Bias" },
                                { key: "tur", label: "TUR" },
                                { key: "tar", label: "TAR" },
                              ],
                            },
                            ...(tmdeColumnDefinitions.length ? [{ group: "TMDE", cols: tmdeColumnDefinitions }] : []),
                            {
                              group: "Risk",
                              cols: [
                                {
                                  key: "observedReop",
                                  label: "REOP @ test pt TUR",
                                },
                                { key: "pfa", label: "PFA" },
                                { key: "pfr", label: "PFR" },
                                { key: "maxReop", label: "Max REOP" },
                                { key: "trueReop", label: "R_meas" },
                              ],
                            },
                            {
                              group: "Mitigation (GB + Int)",
                              cols: [
                                { key: "gbMult", label: "GB Mult" },
                                { key: "gbLow", keys: ["gbLow", "gbHigh"], label: "GB Limits" },
                                { key: "gbPfa", label: "PFA with GB" },
                                { key: "gbPfr", label: "PFR with GB" },
                                { key: "gbCalInt", label: "Cal Int with GB" },
                                {
                                  key: "gbMeasRel",
                                  label: "Targeted REOP w/ GB",
                                },
                              ],
                            },
                            {
                              group: "Mitigation (Int Only)",
                              cols: [
                                { key: "noGbPfa", label: "PFA w/o GB" },
                                { key: "noGbPfr", label: "PFR w/o GB" },
                                { key: "noGbCalInt", label: "Cal Int w/o GB" },
                                {
                                  key: "noGbMeasRel",
                                  label: "Targeted REOP w/o GB",
                                },
                              ],
                            },
                          { group: "Risk Inputs", cols: RISK_INPUT_FIELDS.map(field => ({ key: requirementColumn(field), label: field.sidebarLabel })) },
                            { group: "Mitigation Inputs", cols: MITIGATION_INPUT_FIELDS.map(field => ({ key: requirementColumn(field), label: field.sidebarLabel })) },
                          ]} columns={sidebarColumns} setColumns={update => editView({ sidebarColumns: update })}
                              selectedGroups={sidebarSortGroups} moveGroup={moveSidebarSortGroup}
                              onClose={() => setIsColumnMenuOpen(false)}
                              onReset={() => { const defaults = getSessionPointColumns(currentSessionData, readPointColumnDefaults()); editView({ sidebarColumnOrder: defaults.order, sidebarColumns: defaults.columns }); }}
                              onSetDefault={() => {
                                try {
                                  const before = localStorage.getItem(POINT_COLUMN_DEFAULTS_KEY);
                                  const after = JSON.stringify({ columns: sidebarColumns, order: sidebarColumnOrder });
                                  const restore = value => value == null
                                    ? localStorage.removeItem(POINT_COLUMN_DEFAULTS_KEY)
                                    : localStorage.setItem(POINT_COLUMN_DEFAULTS_KEY, value);
                                  restore(after);
                                  if (before !== after) recordHistoryAction(before, after, restore, `point-defaults:${++viewEditSequence.current}`);
                                  showToast("Default point columns saved");
                                }
                                catch { showToast("Unable to save default columns", "error"); }
                              }} />
                          </SidebarColumnPopover>}
                        </div>
                      </>
                    <div className="sidebar-add-area-controls sidebar-area-entry">
                      <input aria-label="New Measurement Area name" placeholder="Add Measurement Area" value={newSidebarArea || ""}
                        onChange={event => setNewSidebarArea(event.target.value)}
                        onKeyDown={event => { if (event.key === "Enter" && newSidebarArea?.trim()) handleAddSidebarArea(); if (event.key === "Escape") setNewSidebarArea(""); }} />
                      <SymbolButton add type="button" aria-label="Add Measurement Area from points" title="Add Measurement Area"
                        onClick={event => {
                          if (newSidebarArea?.trim()) handleAddSidebarArea();
                          else event.currentTarget.parentElement.querySelector("input")?.focus();
                        }} />
                    </div>
                  </div>
                </div>

                {sidebarData.length === 0 && (
                  <MeasurementAreaEmptyHint />
                )}

                <div className="sidebar-points-scroll-wrapper measurement-points-table" role="region" aria-label="Test points"
                  style={{ "--point-value-number-width": `${Math.max(3, ...currentTestPoints.map(point => String(point.testPointInfo?.parameter?.value ?? "").length)) * 8 + 14}px`, "--point-diagnostics-width": `${Math.max(1, ...Object.values(pointDiagnosticsMap).map(entries => new Set(entries.map(entry => entry.category)).size)) * 17 - 1}px` }}>
                  <div className="measurement-points-table-content">
                    <PointSelectionOutline />
                    {sidebarData.length > 0 && sidebarColumnHeaders}
                {sidebarData.map((fnGroup) => {
                    const isFnExpanded = expandedFunctions.has(fnGroup.id);
                    // The Unassigned bucket renders its points directly under the
                    // measurement area header (no real UUT to nest under).
                    if (fnGroup.isUnassigned) {
                      const pts = sortSidebarPoints(
                        fnGroup.uutGroups[0]?.points || [],
                      );
                      return (
                        <div
                          key={fnGroup.id}
                          className="measurement-group-container"
                          style={{
                            "--sidebar-function-color":
                              measurementAreaAccent(fnGroup.color) || "var(--primary-color)",
                            "--function-input-accent":
                              measurementAreaAccent(fnGroup.color) || "var(--primary-color)",
                          }}
                        >
                          <div className="area-header-sticky" {...pointAreaHeaderProps(fnGroup, pts)}>
{pts.length > 0 && (
                            <button
                              type="button"
                              className="function-sidebar-collapse-button"
                              onClick={(e) => toggleFunctionExpand(e, fnGroup.id)}
                              title={isFnExpanded ? "Collapse measurement area" : "Expand measurement area"}
                              aria-label={isFnExpanded ? "Collapse measurement area" : "Expand measurement area"}
                              aria-expanded={isFnExpanded}
                            >
                              <FontAwesomeIcon
                                icon={isFnExpanded ? faChevronDown : faChevronRight}
                              />
                            </button>
)}
                            <FontAwesomeIcon
                              icon={faLayerGroup}
                              style={{ opacity: 0.6 }}
                              size="sm"
                            />
                            <span className="area-label">{fnGroup.name}</span>
                          </div>
                          {isFnExpanded && pts.length > 0 && (
                            <div className="tree-branch">
                              <div className="measurement-area-points">
                                {pts.map((tp, index) =>
                                  renderSidebarPointRow(tp, fnGroup, pts, index),
                                )}
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    }

                    const points = sortSidebarPoints(fnGroup.points || []);
                    return (
                      <div
                        key={fnGroup.id}
                        className="measurement-group-container"
                        style={{
                          "--sidebar-function-color":
                            measurementAreaAccent(fnGroup.color) || "var(--primary-color)",
                          "--function-input-accent":
                            measurementAreaAccent(fnGroup.color) || "var(--primary-color)",
                        }}
                      >
                        <div className="area-header-sticky" {...pointAreaHeaderProps(fnGroup, points)}>
{points.length > 0 && (
                          <button
                            type="button"
                            className="function-sidebar-collapse-button"
                            onClick={(e) => toggleFunctionExpand(e, fnGroup.id)}
                            title={isFnExpanded ? "Collapse measurement area" : "Expand measurement area"}
                            aria-label={isFnExpanded ? "Collapse measurement area" : "Expand measurement area"}
                            aria-expanded={isFnExpanded}
                          >
                            <FontAwesomeIcon
                              icon={isFnExpanded ? faChevronDown : faChevronRight}
                            />
                          </button>
)}
                          <label className="sidebar-area-color-swatch" title="Change measurement area color" style={{ backgroundColor: measurementAreaAccent(fnGroup.color) || "#888888" }} onClick={event => event.stopPropagation()}>
                            <input type="color" aria-label={`Color for ${fnGroup.name} measurement area`} value={fnGroup.color || "#888888"} onChange={event => updateSession(setMeasurementAreaColor(currentSessionData, fnGroup, event.target.value))} />
                          </label>
                          <span className="area-label inline-area-header-input function-header-name"
                            contentEditable suppressContentEditableWarning role="textbox" tabIndex={0}
                            aria-label={`Measurement area name: ${fnGroup.name}`} title="Edit measurement area name"
                            style={{ color: measurementAreaNameColor(fnGroup.color) }}
                            onClick={event => event.stopPropagation()}
                            onKeyDown={event => {
                              if (event.key === "Enter") { event.preventDefault(); event.currentTarget.blur(); }
                              if (event.key === "Escape") { event.currentTarget.textContent = fnGroup.name; event.currentTarget.blur(); }
                            }}
                            onBlur={event => {
                              const name = event.currentTarget.textContent.trim();
                              if (!name) { event.currentTarget.textContent = fnGroup.name; return; }
                              if (name !== fnGroup.name) {
                                updateSession(renameMeasurementArea(currentSessionData, { key: fnGroup.id, name: fnGroup.name }, name));
                                setExpandedFunctions(previous => { const next = new Set(previous); if (next.delete(fnGroup.id)) next.add(makeMeasurementAreaKey(name)); return next; });
                              }
                            }}
                          >{fnGroup.name}</span>
                          <span className="function-header-unit-chip">{[...new Set((fnGroup.points || []).map(point => point.testPointInfo?.parameter?.unit).filter(Boolean).map(getUnitDisplayLabel))].join(", ")}</span>
                          {renderFunctionPointActions(fnGroup)}
                        </div>

                        {points.length === 0 && sidebarData.find(area => !area.isUnassigned && !(area.points || []).length)?.id === fnGroup.id && (
                          <div className="measurement-point-empty-hint" onContextMenu={pointAreaHeaderProps(fnGroup, points).onContextMenu}>
                            <div className="empty-hint-label">Click + to add a test point</div><span aria-hidden="true">↑</span>
                          </div>
                        )}
                        {isFnExpanded && points.length > 0 && (
                          <div className="tree-branch">
                            <div className="measurement-area-points">
                              {points.map((tp, index) =>
                                renderSidebarPointRow(tp, fnGroup, points, index),
                              )}
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                  </div>
                </div>
                  </div>
                </div>
              </div>
            </aside>
            <div className="sidebar-resizer" role="separator" aria-orientation="vertical" tabIndex={0}
              aria-label="Resize test point list" aria-valuetext={instrumentAutoFit ? "Auto-fit instrument tables" : sidebarAutoFit ? "Auto-fit test points" : workspacePane === "points" ? "Test points only" : "Free-hand split view"}
              onPointerDown={startResizing}
              onDoubleClick={() => {
                cycleWorkspaceFit();
              }}
              onKeyDown={event => {
                if (event.key === "Enter") {
                  event.preventDefault();
                  cycleWorkspaceFit();
                }
                if (event.key === "Escape") {
                  event.preventDefault();
                  const container = resultsContainerRef.current;
                  const style = window.getComputedStyle(container);
                  const available = container.clientWidth - (parseFloat(style.paddingLeft) || 0) - (parseFloat(style.paddingRight) || 0) - 336;
                  // Auto-fit can occupy the entire workspace. Reserve room for
                  // the instrument pane when returning to a split view.
                  editView({ workspacePane: "split", sidebarAutoFit: false, instrumentAutoFit: false,
                    sidebarWidth: width => Math.max(300, Math.min(width, available)) });
                }
                if (["ArrowLeft", "ArrowRight"].includes(event.key)) {
                  event.preventDefault();
                  const container = resultsContainerRef.current;
                  const style = window.getComputedStyle(container);
                  const available = container.clientWidth - (parseFloat(style.paddingLeft) || 0) - (parseFloat(style.paddingRight) || 0) - 320;
                  editView({ workspacePane: "split", sidebarAutoFit: false, instrumentAutoFit: false,
                    sidebarWidth: width => Math.max(300, Math.min(1800, available, width + (event.key === "ArrowLeft" ? -40 : 40))) });
                }
              }}
              title={`Drag to resize. Double-click to ${sidebarAutoFit ? "expand test points" : workspacePane === "points" ? "auto-fit instrument tables" : "auto-fit test point columns"}.`} />
            <main className="results-content">
              {displayData ? (
                <TestPointDetailView
                  key={displayData.id || `view-${displayData.viewMode}`}
                  testPointData={displayData}
                >
                  <Analysis
                    canDemoteSharedInstruments={canDemoteSharedInstruments}
                    showToast={showToast}
                    sessionData={currentSessionData}
                    testPointData={displayData}
                    onDataSave={handleAnalysisDataSave}
                    onApplyToSessionPoints={handleApplyToSessionPoints}
                    onSessionSave={updateSession}
                    onNotesSave={updateSessionNotes}
                    flushNotesRef={flushNotesRef}
                    recordHistoryAction={recordHistoryAction}
                    sessionImageCache={sessionImageCache}
                    onSessionImageCacheChange={setSessionImageCache}
                    onLoadSessionImages={loadSessionImages}
                    onSaveTestPoint={handleSaveTestPoint}
                    defaultTestPoint={defaultTestPoint}
                    setContextMenu={setContextMenu}
                    setBreakdownPoint={setBreakdownPoint}
                    handleOpenSessionEditor={handleOpenSessionEditor}
                    riskResults={riskResults}
                    setRiskResults={setRiskResults}
                    pendingRiskBreakdown={pendingRiskBreakdown}
                    onConsumePendingRiskBreakdown={() =>
                      setPendingRiskBreakdown(null)
                    }
                    onDeleteTmdeDefinition={handleDeleteTmdeDefinition}
                    onDecrementTmdeQuantity={decrementTmdeQuantity}
                    onDeleteUut={handleDeleteUut}
                    instruments={instruments}
                    onSaveInstrument={saveInstrument}
                    onDeleteLibraryInstrument={deleteInstrument}
                    onInstrumentSynced={reconcileSyncedInstrument}
                    customEquations={customEquations}
                    onLoadCustomEquations={loadCustomEquations}
                    customEquationsLoadState={customEquationsLoadState}
                    onSaveCustomEquation={saveCustomEquation}
                    onDeleteCustomEquation={deleteCustomEquation}
                    onDeleteTestPoint={handleDeleteTestPoint}
                    currentUutSelection={currentUutSelection}
                    setCurrentUutSelection={setCurrentUutSelection}
                    activeRangeIndices={activeRangeIndices}
                    onRangeSelectionChange={setActiveRangeIndices}
                    selectedTablePointIds={selectedTablePointIds}
                    setSelectedTablePointIds={setSelectedTablePointIds}
                    onInstrumentSelection={() => {
                      setSelectedPointArea(null);
                      setSelectedSidebarPointIds([]);
                      setSelectedTablePointIds([]);
                      setSelectedUutId(null);
                    }}
                    preferredAnalysisMode={analysisMode}
                    onAnalysisModeChange={handleAnalysisModeChange}
                    preferredShowContribution={showContribution}
                    onShowContributionChange={value => editView({ showContribution: value })}
                    overviewCollapsedFunctionKeys={collapsedOverviewInstrumentFunctionKeys}
                    setOverviewCollapsedFunctionKeys={setCollapsedOverviewInstrumentFunctionKeys}
                    detailCollapsedFunctionKeys={collapsedDetailInstrumentFunctionKeys}
                    setDetailCollapsedFunctionKeys={setCollapsedDetailInstrumentFunctionKeys}
                    keyboardShortcutsEnabled={!isInstrumentBuilderOpen || instrumentModalConfig.mode === "library"}
                    scrollPositionsRef={analysisScrollPositionsRef}
                    onSelectUut={handleSelectUut}
                    onSelectTestPoint={handleSelectTestPoint}
                    onDefineTestPoint={handleAddNewTestPoint}
                  />
                </TestPointDetailView>
              ) : (
                <div className="placeholder-content">
                  <h3>No Session Available</h3>
                  <p>Create a new session to begin your analysis.</p>
                </div>
              )}
            </main>
          </div>
        </div>
      </div>
      </SessionUnitsProvider>
      </TableSizeHistoryContext.Provider>
    </ThemeContext.Provider>
  );
}

export default App;
