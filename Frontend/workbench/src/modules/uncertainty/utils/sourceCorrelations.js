import { correlationKey, combineWithCorrelation, unitSystem } from "./uncertaintyMath";
import { belongsToInput } from "./budgetScope";
import { getBudgetComponentsFromTolerance } from "../features/analysis/utils/budgetUtils";

export const sourcePairKey = (left, right) => correlationKey(left, right);
export const sourceGroupPairKey = (left, right) => correlationKey(left.sourceId || left.id, right.sourceId || right.id);
export const sourceComponentId = (component, variable, tmde, fallbackIndex, useIndex) =>
  `${component.id}_${variable}_${tmde.id ?? fallbackIndex}_${useIndex}`;

export function buildCorrelationSourceGroups(breakdown, tmdes, manualComponents, mappings) {
  return correlationSourceGroups((breakdown || []).map(item => ({
    kind: "input", componentId: item.componentId, variable: item.variable,
    variableType: item.type, unit: item.unit, standardUncertaintyBase: item.ui_absolute_base,
    components: [
      ...(tmdes || []).filter(tmde => belongsToInput(tmde, item.variable, mappings)).flatMap((tmde, index) =>
        Array.from({ length: Math.max(1, Math.floor(Number(tmde.quantity) || 1)) }, (_, useIndex) =>
          getBudgetComponentsFromTolerance(tmde, tmde.measurementPoint).map(component => ({
            ...component, id: sourceComponentId(component, item.variable, tmde, index, useIndex),
          }))).flat()),
      ...(manualComponents || []).filter(component => belongsToInput(component, item.variable, mappings)).map((component, index) => ({
        ...component, id: component.id || `manual_${item.variable}_${index}`,
      })),
    ],
  })));
}

export function correlationSourceGroups(budgetGroups = []) {
  return budgetGroups.filter(group => group.kind === "input" && group.componentId).map(group => ({
    id: group.componentId,
    sourceId: `input:${group.variable}`,
    label: `${group.variableType || group.variable} (${group.variable})`,
    standardUncertainty: group.standardUncertaintyBase,
    sources: (group.components || []).filter(component => !component.missingTolerance).map(component => ({
      id: component.id,
      label: component.name || component.sourcePointLabel || component.id,
      uncertainty: component.isBaseUnitValue ? Number(component.value)
        : unitSystem.toBaseUnit(Number(component.value_native ?? component.value), component.unit_native || group.unit),
    })).filter(source => Number.isFinite(source.uncertainty) && source.uncertainty >= 0),
  }));
}

// ── frmErrorSourceCorrelation › RecalculateRij / RSSOfArray / ValidateSourceCorrelationMatrix ──
// Workbook frmErrorSourceCorrelation: inputs retain independent source budgets;
// only source pairs ACROSS the two inputs contribute to their covariance.
export function sourcePairCorrelation(left, right, sourceMatrix = {}) {
  const contributions = [...left.sources.map(source => ({ id: `left:${source.id}`, contribution: source.uncertainty })),
    ...right.sources.map(source => ({ id: `right:${source.id}`, contribution: source.uncertainty }))];
  const validationMatrix = {};
  let covariance = 0;
  for (const a of left.sources) for (const b of right.sources) {
    const raw = sourceMatrix[sourcePairKey(a.id, b.id)];
    const rho = raw == null || raw === "" ? 0 : Number(raw);
    if (!Number.isFinite(rho) || Math.abs(rho) > 1) throw new Error("Source correlations must be between -1 and +1.");
    validationMatrix[correlationKey(`left:${a.id}`, `right:${b.id}`)] = rho;
    covariance += rho * a.uncertainty * b.uncertainty;
  }
  // Validate the complete block matrix, including zero covariance within each
  // input. Testing just the final variance would admit impossible source sets.
  combineWithCorrelation(contributions, validationMatrix);
  const denominator = left.standardUncertainty * right.standardUncertainty;
  if (!(denominator > 0)) return 0;
  const rho = covariance / denominator;
  if (Math.abs(rho) > 1 + 1e-10) throw new Error("Source covariance exceeds the combined input uncertainties.");
  return Math.max(-1, Math.min(1, rho));
}
// ── end ──

export function resolveSourceCorrelations(groups, sourceMatrices = {}, inputCorrelations = {}) {
  const resolved = { ...inputCorrelations };
  const activeGroups = new Set();
  for (let i = 0; i < groups.length; i++) for (let j = i + 1; j < groups.length; j++) {
    const key = correlationKey(groups[i].id, groups[j].id);
    const sourceKey = sourceGroupPairKey(groups[i], groups[j]);
    const sourceMatrix = sourceMatrices[sourceKey] ?? sourceMatrices[key];
    if (sourceMatrix) {
      resolved[key] = sourcePairCorrelation(groups[i], groups[j], sourceMatrix);
      activeGroups.add(groups[i]);
      activeGroups.add(groups[j]);
    }
  }
  // Pairwise PSD is necessary but insufficient for three or more inputs. Check
  // the global source matrix too. A directly authored aggregate-only pair has
  // no source decomposition, so do not invent one for that mixed model.
  const active = [...activeGroups];
  const globalSources = active.flatMap(group => group.sources.map(source => ({
    id: JSON.stringify([group.id, source.id]), contribution: source.uncertainty,
  })));
  const globalMatrix = {};
  let hasUnspecifiedAggregate = false;
  for (let i = 0; i < active.length; i++) for (let j = i + 1; j < active.length; j++) {
    const key = correlationKey(active[i].id, active[j].id);
    const sourceMatrix = sourceMatrices[sourceGroupPairKey(active[i], active[j])] ?? sourceMatrices[key];
    if (!sourceMatrix && Number(inputCorrelations[key])) hasUnspecifiedAggregate = true;
    for (const left of active[i].sources) for (const right of active[j].sources) {
      globalMatrix[correlationKey(JSON.stringify([active[i].id, left.id]), JSON.stringify([active[j].id, right.id]))] =
        sourceMatrix?.[sourcePairKey(left.id, right.id)] || 0;
    }
  }
  if (!hasUnspecifiedAggregate && active.length > 2) combineWithCorrelation(globalSources, globalMatrix);
  return resolved;
}
