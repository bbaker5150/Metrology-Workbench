import { resolveRepeatabilityComponent } from "./repeatabilityComponent";
import { inputSymbol } from "./budgetScope";
import { resolveDynamicComponents } from "./dynamicBudgetComponents";
import { budgetUnitMismatch, unresolvedComponent } from "./incompleteBudget";
import { findBudgetSourceInstrument, isUutBudgetSource } from "./budgetInstrumentSource";
import { unitSystem } from "./uncertaintyMath";
import { getInstrumentRangeRows } from "./instrumentFunctionSelection";
import { getBudgetComponentsFromTolerance, getUutResolutionComponent, refreshLinkedTypeBComponents } from "../features/analysis/utils/budgetUtils";
import { normalizeInlineManualComponent, getInlineManualDraft } from "../features/analysis/utils/manualComponentUtils";
import { reconcileTmdeInstances, refreshTmdeInstancesFromMasters } from "./tmdeReconcile";
import { resolveTmdeTransferComponent } from './tmdeTransferComponent';
import { formatTmdeBudgetLabel } from './instrumentIdentity';
import { resolveY5020Resolution } from './y5020Resolution';

// Resolve the same explicit budget sources for the open view, sidebar and exports.
// A resolution row explicitly added to a budget stays included regardless of
// the instrument's default include-resolution setting.
export function resolvePointBudgetComponents(point, sessionData, instruments = []) {
  const uutNominal = point.testPointInfo?.parameter;
  const uutToleranceData = point.uutTolerance || sessionData.uutTolerance;
  const tmdeTolerancesData = refreshTmdeInstancesFromMasters(reconcileTmdeInstances(point.tmdeTolerances || [], sessionData.tmdes || []), sessionData.tmdes || []);
    const rawComponents = resolveDynamicComponents(point.components, point, sessionData);
    const getReferencePoint = (component) => {
      if (point.measurementType === "derived" && (component?.variableSymbol || component?.variableType)) {
        const symbol = inputSymbol(component, point.variableMappings);
        return symbol ? point.variableNominals?.[symbol] : null;
      }
      return uutNominal;
    };
    // TMDE error limits added to a derived input budget remain linked to the
    // instrument definition. Re-resolve their selected range on every render so
    // an inline/builder tolerance or distribution edit immediately updates the
    // already-added budget row without reintroducing equation-variable assignment.
    const refreshedTmdeComponents = rawComponents
      .map((component) => {
        if (component.y5020Resolution) return resolveY5020Resolution(component, sessionData, getReferencePoint(component));
        if (component.tmdeTransferSources) return resolveTmdeTransferComponent(component, sessionData, getReferencePoint(component));
        if (component.type === "A" && component.savedInputs) return resolveRepeatabilityComponent(component, getReferencePoint(component));
        if (component?.uutResolutionBudgetSource) {
          const source = Array.isArray(uutToleranceData)
            ? uutToleranceData.map((tolerance, index) =>
                index === 0
                  ? {
                      ...tolerance,
                      includeResolutionInBudget: true,
                      ...(tolerance?.tolerances &&
                      typeof tolerance.tolerances === "object"
                        ? {
                            tolerances: {
                              ...tolerance.tolerances,
                              includeResolutionInBudget: true,
                            },
                          }
                        : {}),
                    }
                  : tolerance,
              )
            : {
                ...uutToleranceData,
                includeResolutionInBudget: true,
                ...(uutToleranceData?.tolerances &&
                typeof uutToleranceData.tolerances === "object"
                  ? {
                      tolerances: {
                        ...uutToleranceData.tolerances,
                        includeResolutionInBudget: true,
                      },
                    }
                  : {}),
              };
          const replacement = getUutResolutionComponent(source, uutNominal);
          return replacement
            ? {
                ...component,
                ...replacement,
                id: component.id,
                componentId: component.componentId || component.id,
                isCore: false,
                isBudgetInstance: true,
                uutResolutionBudgetSource: true,
              }
            : null;
        }
        if (!component?.tmdeBudgetSourceId) return component?.isInlineManual && !component.inlineDraft
          ? normalizeInlineManualComponent({ component, draft: getInlineManualDraft(component), referencePoint: getReferencePoint(component) })
          : component;
        const master = findBudgetSourceInstrument(component, sessionData);
        if (!master) return unresolvedComponent(component, isUutBudgetSource(component)
          ? "The linked UUT is missing. Select an error source."
          : "The linked TMDE instrument is missing. Select an error source.");
        const ranges = getInstrumentRangeRows(master, {
          flattenTolerances: true,
          rangeIds: component.tmdeBudgetRangeId ? [component.tmdeBudgetRangeId] : null,
        });
        const selectedRange =
          ranges.find(
            (range) =>
              component.tmdeBudgetRangeId &&
              String(range.rangeId ?? range.id) ===
                String(component.tmdeBudgetRangeId) &&
              (!component.tmdeBudgetFunctionId ||
                !range.functionId ||
                String(range.functionId) === String(component.tmdeBudgetFunctionId)),
          ) ||
          (!component.tmdeBudgetRangeId && (ranges.find(
            (range) =>
              component.tmdeBudgetFunctionName &&
              String(range.functionName || "").trim() ===
                String(component.tmdeBudgetFunctionName).trim(),
          ) ||
          ranges[0]));
        if (!selectedRange) return unresolvedComponent(component, "The linked TMDE range is missing. Select an error source range.");
        const referencePoint = getReferencePoint(component);
        const resolutionLinked = component.isResolution ||
          String(component.tmdeBudgetComponentKind || "").toLowerCase() ===
          "resolution";
        const selectedSource = resolutionLinked
          ? {
              ...selectedRange,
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
            }
          : selectedRange;
        const resolved = getBudgetComponentsFromTolerance(
          component.tmdeUncertaintyOverride ? { ...selectedSource, tmdeUncertaintyOverrides: { [component.tmdeUncertaintySourceId]: component.tmdeUncertaintyOverride } } : selectedSource,
          referencePoint,
        );
        // Resolution is a source kind, independent of its display label. The
        // label is now "Resolution – Instrument" and must not drive matching.
        const replacement = resolutionLinked
          ? resolved.find(candidate => candidate.isResolution && (!component.tmdeUncertaintySourceId ||
            (candidate.tmdeUncertaintySourceId || "primary") === component.tmdeUncertaintySourceId))
          : component.tmdeUncertaintySourceId
          ? (resolved.find(candidate => candidate.tmdeUncertaintySourceId === component.tmdeUncertaintySourceId && candidate.tmdeUncertaintyComponentKind === component.tmdeUncertaintyComponentKind)
            || resolved.find(candidate => candidate.tmdeUncertaintySourceId === component.tmdeUncertaintySourceId)
            || (component.tmdeUncertaintySourceId === "primary" ? resolved.find(candidate => !candidate.tmdeUncertaintySourceId && !candidate.isResolution && !candidate.isManual) : null))
          : resolved.find(
          (candidate) =>
            String(candidate.name || "").split(" - ").slice(1).join(" - ") ===
            String(component.tmdeBudgetComponentKind || ""),
        ) || (/^(Accuracy|Tolerance|Error Limit|TMDE Error|dB.*)$/i.test(component.tmdeBudgetComponentKind || "")
          ? resolved.find(candidate => !candidate.isResolution && !candidate.isManual)
          : null);
        if (!replacement) return resolutionLinked ? null : unresolvedComponent({
          ...component, toleranceLimit_native: null, authoredTolerance: null,
          unit_native: selectedRange.unit || "",
        }, "Set an error limit for the selected TMDE range.");
        const divisor = replacement.distributionDivisor;
        const numericDivisor = Number(divisor);
        const toleranceLimit =
          replacement.value_native != null && Number.isFinite(numericDivisor) &&
          Number.isFinite(Number(replacement.value_native))
            ? Math.abs(Number(replacement.value_native) * numericDivisor)
            : "";
        const name = formatTmdeBudgetLabel(master, replacement, String(replacement.name).split(" - ").slice(1).join(" - ") || component.tmdeBudgetComponentKind);
        return {
          ...component,
          // Clear stale shared-definition snapshots when the source changes type.
          dynamicDefinitionId: replacement.dynamicDefinitionId,
          dynamicDefinition: replacement.dynamicDefinition,
          dynamicOutputId: replacement.dynamicOutputId,
          dynamicSummary: replacement.dynamicSummary,
          tmdeUncertaintySourceId: replacement.tmdeUncertaintySourceId || component.tmdeUncertaintySourceId,
          tmdeUncertaintyComponentKind: replacement.tmdeUncertaintyComponentKind || component.tmdeUncertaintyComponentKind,
          tmdeUncertaintySourceName: replacement.tmdeUncertaintySourceName,
          isResolution: Boolean(replacement.isResolution),
          resolution: replacement.resolution,
          resolutionUnit: replacement.resolutionUnit,
          name,
          sourceDisplayName: name,
          pendingReason: replacement.pendingReason || null,
          specOverride: Boolean(replacement.specOverride),
          specBaseline: replacement.specBaseline,
          authoredTolerance: replacement.authoredTolerance,
          toleranceLimit_native: replacement.toleranceLimit_native,
          value: replacement.value,
          isBaseUnitValue: replacement.isBaseUnitValue,
          value_native: replacement.value_native,
          unit_native: replacement.unit_native,
          distribution: replacement.distribution,
          distributionDivisor: replacement.distributionDivisor,
          originalInput: {
            ...(component.originalInput || {}),
            toleranceLimit,
            errorDistributionDivisor: divisor,
            unit: replacement.unit_native || component.originalInput?.unit || "",
          },
        };
      })
      .filter(Boolean);

    return refreshLinkedTypeBComponents({
      components: refreshedTmdeComponents,
      tmdeTolerances: tmdeTolerancesData,
      sessionTmdes: sessionData.tmdes || [],
      instruments,
      getReferencePoint,
    }).map(component => {
      const unit = component.manualUnit || component.originalInput?.unit || component.unit_native || component.unit;
      const reason = [unit, ...Object.values(component.originalInput?.tolerance || {}).map(term => term?.unit)].map(sourceUnit => budgetUnitMismatch(sourceUnit, getReferencePoint(component)?.unit, unitSystem)).find(Boolean);
      return reason ? unresolvedComponent(component, reason) : component;
    });
}
