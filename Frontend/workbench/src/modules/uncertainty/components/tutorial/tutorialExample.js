// The tutorial's worked example: a 5 m cotton string measured with a tape
// measure. Every stage has a check (`is…`) that accepts whatever the user typed
// and a pure `apply` that fills in only what is missing, so "Do it for me",
// chapter selection and hands-on work all reach the same data. Nothing here
// touches the DOM or React.
import { v4 as uuid } from "uuid";
import { getInstrumentRangeRows } from "../../utils/instrumentFunctionSelection";
import { getPointUutRanges, resolvePointRange } from "../../utils/pointUutRange";
import { getBudgetComponentsFromTolerance } from "../../features/analysis/utils/budgetUtils";
import { formatErrorSourceDescription, formatTmdeBudgetLabel } from "../../utils/instrumentIdentity";
import { resolveRepeatabilityComponent } from "../../utils/repeatabilityComponent";
import { recalculatePointUncertaintyFields } from "../../utils/riskCompute";
import { makeMeasurementAreaKey, newMeasurementAreaColor } from "../../utils/measurementAreaGrouping";

export const AREA = "Length";
export const TUTORIAL_SESSION_NAME = "Tutorial Session";
export const STRING = { manufacturer: "Payne Scientific", model: "CS-5", description: "Cotton String" };
export const STRING_SET = { manufacturer: "Payne Scientific", model: "CS-567", description: "Cotton String Set" };
export const TAPE = { manufacturer: "Mak Technologies", model: "LT08", description: "Tape Measure" };
export const CUSTOM_COLUMN = "ICP Use Code";
export const SOURCE_NAME = "Straightness";
export const SET_TAG = "Set";
export const READINGS = [5.016, 5.019, 5.018, 5.016, 5.017, 5.019, 5.020, 5.015, 5.017, 5.013];
const NORMAL_K2 = "2.000", RECTANGULAR = "1.732", TRIANGULAR_RESOLUTION = "4.899";
const METERS = { mm: 1e-3, cm: 1e-2, m: 1 };

const text = value => String(value ?? "").trim().toLowerCase();
export const sameText = (a, b) => text(a) === text(b);
const isNumber = (value, expected) => String(value ?? "").trim() !== "" && Math.abs(Number(value) - expected) < 1e-9;
const inMeters = (value, unit) => METERS[unit] === undefined || String(value ?? "").trim() === "" ? NaN : Number(value) * METERS[unit];
const sameLength = (value, unit, meters) => Math.abs(inMeters(value, unit) - meters) < 1e-9;
const replace = (list, item) => list.map(entry => entry.id === item.id ? item : entry);

// The tutorial's own sessions; one the user renames is no longer one of them.
export const isTutorialName = name => /^tutorial session( \d+)?$/i.test(String(name || "").trim());
export const tutorialName = (sessions) => {
  let name = TUTORIAL_SESSION_NAME;
  for (let count = 2; sessions.some(session => sameText(session.name, name)); count += 1) name = `${TUTORIAL_SESSION_NAME} ${count}`;
  return name;
};
// What the "+" button makes, before anyone has worked in it.
export const isBlankSession = session => /^new session/i.test(session?.name || "")
  && ["uuts", "tmdes", "testPoints", "measurementAreaGroups", "measurementAreas"].every(key => !session[key]?.length);

// ---- Reading the example out of a session -------------------------------
const uuts = session => session?.uuts || [];
const modelOf = item => item?.instrument?.model;
export const nameOf = item => item?.instrument?.description || item?.description || item?.name || "";
export const findString = session => uuts(session).find(item => sameText(modelOf(item), STRING.model))
  || uuts(session).find(item => !sameText(modelOf(item), STRING_SET.model));
export const findStringSet = session => uuts(session).find(item => sameText(modelOf(item), STRING_SET.model))
  || uuts(session).find(item => item !== findString(session));
export const findTape = session => (session?.tmdes || []).find(item => sameText(modelOf(item), TAPE.model)) || session?.tmdes?.[0];
export const rangesOf = item => (item?.instrument?.functions || []).flatMap(group => group.ranges || []);
export const sourcesOf = item => item?.instrument?.tmdeSecondaryUncertainties || [];
export const customColumn = session => {
  const columns = session?.instrumentCustomColumns?.uut || [];
  return columns.find(column => sameText(column.label, CUSTOM_COLUMN)) || columns.at(-1);
};
export const pointsOf = session => session?.testPoints || [];
const pointValue = point => inMeters(point.testPointInfo?.parameter?.value, point.testPointInfo?.parameter?.unit);
const pointUutId = point => point.activeUutId || point.associatedUutIds?.[0];
export const examplePoint = session => pointsOf(session).find(point => pointUutId(point) === findString(session)?.id && pointValue(point) === 5)
  || pointsOf(session)[0];

// The three points made in chapter 5 for the new string set: the copy of the
// first 5 m point, then 6 m and 7 m.
export const setPoints = session => {
  const original = examplePoint(session);
  return [5, 6, 7].map(meters => pointsOf(session).find(point => point !== original && pointValue(point) === meters)).filter(Boolean);
};

const isFixedRange = (range, meters) => {
  const values = [range?.min, range?.max, range?.value].filter(value => String(value ?? "").trim() !== "");
  return values.length > 0 && values.every(value => sameLength(value, range.unit, meters));
};
// Halves of a goal that is entered in two places, so each ticks off by itself.
const holds = (range, expected) => [range?.min, range?.max, range?.value].some(value => isNumber(value, expected));
const termIs = (term, unit, expected) => term?.unit === unit
  && isNumber(term.high ?? term.value, expected) && isNumber(term.low ?? -expected, -expected);

// A value left in another row (IV instead of Floor, say) would change the example.
const isOnlyTerm = (tolerances, key) => ["reading", "range", "floor", "db"].every(other => other === key
  || [tolerances?.[other]?.high, tolerances?.[other]?.low].every(value => !(Math.abs(Number(value)) > 0)));
export const hasStrayTerm = (item, key) => rangesOf(item).some(range => !isOnlyTerm(range.tolerances, key));

export const check = {
  area: session => (session?.measurementAreaGroups || []).some(area => sameText(area.name, AREA)),
  uut: session => uuts(session).length > 0,
  identity: (item, expected, field) => sameText(field === "description" ? nameOf(item) : item?.instrument?.[field], expected[field]),
  rangeValue: (item, value) => rangesOf(item).some(range => holds(range, value)),
  fixedRange: (item, meters) => rangesOf(item).some(range => isFixedRange(range, meters)),
  floorValue: session => rangesOf(findString(session)).some(range => isNumber(range.tolerances?.floor?.high, 50)
    || sameLength(range.tolerances?.floor?.high, range.tolerances?.floor?.unit, 0.05)),
  stringTolerance: session => rangesOf(findString(session)).some(range => {
    const floor = range.tolerances?.floor;
    return isOnlyTerm(range.tolerances, "floor") && sameLength(floor?.high, floor?.unit, 0.05) && sameLength(floor?.low, floor?.unit, -0.05);
  }),
  tape: session => (session?.tmdes || []).length > 0,
  tapeRange: session => rangesOf(findTape(session)).some(range => sameLength(range.min, range.unit, 0) && sameLength(range.max, range.unit, 8)),
  tapeUncertainty: session => rangesOf(findTape(session)).some(range => termIs(range.tolerances?.reading, "%", 0.1) && isOnlyTerm(range.tolerances, "reading")),
  tapeDistribution: session => rangesOf(findTape(session)).some(range => isNumber(range.tolerances?.reading?.distribution, 2)),
  tapeResolution: session => rangesOf(findTape(session)).some(range => sameLength(range.measuringResolution ?? range.resolution, range.measuringResolutionUnit || range.resolutionUnit || range.unit, 0.001)),
  tapeResolutionDistribution: session => rangesOf(findTape(session)).some(range => isNumber(range.measuringResolutionDistribution ?? range.resolutionDistribution, 4.899)),
  biasValue: session => rangesOf(findString(session)).some(range => isNumber(range.tolerances?.bias?.value, -0.2)),
  bias: session => rangesOf(findString(session)).some(range => {
    const bias = range.tolerances?.bias;
    return isNumber(bias?.value, -0.2) && bias.kind === "percent";
  }),
  source: session => sourcesOf(findString(session)).length > 0,
  sourceName: session => sourcesOf(findString(session)).some(source => sameText(source.name, SOURCE_NAME)),
  sourceValue: session => sourcesOf(findString(session)).some(source => termIs(source.tolerance?.reading, "%", 0.2)),
  sourceDistribution: session => sourcesOf(findString(session)).some(source => isNumber(source.tolerance?.reading?.distribution ?? source.tolerance?.bandDistribution, 1.732)),
  point: session => pointsOf(session).length > 0,
  pointValue: session => pointsOf(session).some(point => pointValue(point) === 5),
  pointUut: session => pointsOf(session).some(point => pointValue(point) === 5 && pointUutId(point) === findString(session)?.id),
  tapeInBudget: session => budgetHas(session, component => !component.isResolution && isTapeComponent(session, component)),
  resolutionInBudget: session => budgetHas(session, component => component.isResolution && isTapeComponent(session, component)),
  sourceInBudget: session => budgetHas(session, component => isStraightness(session, component)),
  repeatability: session => {
    const saved = repeatabilityOf(session);
    return saved.length === 1 && saved[0].savedInputs.readings.length === READINGS.length
      && [...saved[0].savedInputs.readings].map(Number).sort().every((value, index) => Math.abs(value - [...READINGS].sort()[index]) < 1e-9);
  },
  secondUut: session => uuts(session).length > 1,
  setOnTop: session => uuts(session).length > 1 && uuts(session).indexOf(findStringSet(session)) < uuts(session).indexOf(findString(session)),
  threeRanges: session => rangesOf(findStringSet(session)).length >= 3,
  column: session => Boolean(customColumn(session)),
  columnName: session => sameText(customColumn(session)?.label, CUSTOM_COLUMN),
  columnValue: (session, item) => {
    const key = customColumn(session)?.key;
    return Boolean(key && item) && rangesOf(item).every(range => sameText(item.rangeCustomFields?.[range.id]?.[key] ?? item.customFields?.[key], "A"));
  },
  points: (session, meters, count = 1) => pointsOf(session).filter(point => pointValue(point) === meters).length >= count,
  setAssigned: (session, meters) => pointsOf(session).some(point => pointValue(point) === meters && pointUutId(point) === findStringSet(session)?.id),
  tag: session => sameText(findStringSet(session)?.nickname, SET_TAG),
};
const budgetHas = (session, test) => (examplePoint(session)?.components || []).some(test);
export const repeatabilityOf = session => (examplePoint(session)?.components || []).filter(component => component.type === "A" && component.savedInputs?.readings);
const isStraightness = (session, component) => sourcesOf(findString(session)).some(source => source.id === component.tmdeUncertaintySourceId);
const isTapeComponent = (session, component) => component.tmdeBudgetSourceId === findTape(session)?.id && !isStraightness(session, component);

// ---- Building the example -----------------------------------------------
// Keep the area's own spelling when the user typed "length".
const areaName = session => (session.measurementAreaGroups || []).find(area => sameText(area.name, AREA))?.name || AREA;
const blankInstrument = session => ({
  id: uuid(), name: "", description: "", measurementAreaNames: [areaName(session)],
  instrument: { id: uuid(), scope: "session", manufacturer: "", model: "", description: "",
    functions: [{ name: "", unit: "", ranges: [{ id: uuid(), min: "", max: "", unit: "", resolution: "", tolerances: {} }] }] },
});
const describe = (item, identity) => ({ ...item, name: "", description: identity.description, instrument: { ...item.instrument, ...identity } });
const matches = (item, identity) => Object.keys(identity).every(field => check.identity(item, identity, field));
const editRanges = (item, edit) => {
  let index = 0;
  return { ...item, instrument: { ...item.instrument, functions: (item.instrument?.functions || []).map(group => ({
    ...group, ranges: (group.ranges || []).map(range => edit(range, index++)) })) } };
};
const editFirstRange = (item, changes) => editRanges(item, (range, index) => index ? range : {
  ...range, ...changes, tolerances: Object.fromEntries(Object.entries({ ...range.tolerances, ...changes.tolerances }).filter(([, term]) => term !== undefined)) });
const fixedRange = meters => ({ min: String(meters), max: String(meters), value: String(meters), unit: "m", unitless: false, isSingleValue: true });
const NO_TERMS = { reading: undefined, range: undefined, floor: undefined, db: undefined };
const readingTerm = (percent, distribution) => ({ value: percent, high: percent, low: `-${percent}`, unit: "%", distribution, symmetric: true });
const setUut = (session, item) => ({ ...session, uuts: replace(session.uuts, item) });
const setTape = (session, item) => ({ ...session, tmdes: replace(session.tmdes, item) });

const newPoint = (session, meters, uut, existing = {}) => {
  let id = Date.now();
  while (pointsOf(session).some(point => String(point.id) === String(id))) id += 1;
  const point = {
    id, section: "", tmdeDescription: "", tmdeTolerances: [], measurementAreaId: null,
    specifications: { mfg: { uncertainty: "", k: 2 }, navy: { uncertainty: "", k: 2 } },
    components: [], is_detailed_uncertainty_calculated: false, measurementType: "direct", equationName: "", variableNominals: {},
    ...existing,
    testPointInfo: { measurementArea: areaName(session), parameter: { name: areaName(session), value: String(meters), unit: "m", unitless: false } },
  };
  return assignUut(point, uut);
};
const assignUut = (point, uut) => ({ ...point, associatedUutIds: [uut.id], activeUutId: uut.id,
  uutTolerance: resolvePointRange(getPointUutRanges(uut), point.testPointInfo) });
const setPoint = (session, point) => ({ ...session, testPoints: replace(session.testPoints, recalculatePointUncertaintyFields(point, session)) });

// Mirrors the budget "+" menu, which stores a resolved, independently editable
// copy of the instrument's specification.
const budgetComponents = (session, owner, range, wanted, ownerLink = { sourceTmdeId: owner.id }) => {
  const nominal = examplePoint(session).testPointInfo.parameter;
  const identity = formatErrorSourceDescription(owner);
  const source = { ...range, includeResolutionInBudget: true, tolerances: { ...range.tolerances, includeResolutionInBudget: true } };
  return getBudgetComponentsFromTolerance(source, nominal).filter(wanted).map(component => {
    const kind = component.isResolution ? "Resolution" : component.tmdeUncertaintySourceName || String(component.name || "Accuracy").split(" - ").slice(-1)[0];
    const id = `tmde_${component.isResolution ? "resolution" : "budget"}_${owner.id}_${Date.now()}_${uuid()}`;
    return {
      ...component, id, componentId: id, name: formatTmdeBudgetLabel(owner, component, kind),
      ...ownerLink, tmdeBudgetSourceId: owner.id, tmdeBudgetRangeId: range.rangeId ?? range.id ?? "",
      tmdeBudgetRange: { rangeId: range.rangeId ?? range.id ?? "", functionId: range.functionId ?? "", functionName: range.functionName ?? "",
        min: range.min ?? "", max: range.max ?? "", unit: range.unit || "" },
      tmdeBudgetFunctionId: range.functionId ?? "", tmdeBudgetFunctionName: range.functionName ?? "", tmdeBudgetComponentKind: kind,
      tmdeIdentity: identity, isBudgetInstance: true, quantity: 1, sourcePointLabel: `${identity} · ${nominal.value} ${nominal.unit}`,
      isCore: !component.isResolution,
      ...(component.isResolution ? {} : { originalInput: { inputMode: "tolerance",
        toleranceLimit: Math.abs(Number(component.value_native) * Number(component.distributionDivisor)),
        errorDistributionDivisor: component.distributionDivisor, unit: component.unit_native || nominal.unit, useFiniteDof: false } }),
    };
  });
};
const addComponents = (session, components) => {
  const point = examplePoint(session);
  return setPoint(session, { ...point, components: [...(point.components || []), ...components] });
};
const repeatabilityComponent = nominal => {
  const mean = READINGS.reduce((sum, value) => sum + value, 0) / READINGS.length;
  const stdDev = Math.sqrt(READINGS.reduce((sum, value) => sum + (value - mean) ** 2, 0) / (READINGS.length - 1));
  return resolveRepeatabilityComponent({
    id: `repeatability_${Date.now()}_${uuid()}`, name: "Repeatability", sourcePointLabel: `N=${READINGS.length}, Mean=${mean.toPrecision(5)}`,
    type: "A", value_native: stdDev, unit_native: "m", dof: READINGS.length - 1, distribution: "Normal (Std. Unc.)", isCore: false,
    savedInputs: { stdDev, standardUncertainty: stdDev, samplesPerObservation: 1, mean, dof: READINGS.length - 1, unit: "m", count: READINGS.length, readings: READINGS },
  }, nominal);
};

// Applied in order; each entry assumes the ones before it.
export const apply = {
  area: session => check.area(session) ? session : { ...session, measurementAreaGroups: [...(session.measurementAreaGroups || []),
    { name: AREA, unit: "", color: newMeasurementAreaColor(session) }] },
  uut: session => check.uut(session) ? session : { ...session, uuts: [...uuts(session), blankInstrument(session)] },
  uutDescription: session => matches(findString(session), STRING) ? session : setUut(session, describe(findString(session), STRING)),
  uutRange: session => check.fixedRange(findString(session), 5) ? session : setUut(session, editFirstRange(findString(session), fixedRange(5))),
  uutTolerance: session => check.stringTolerance(session) ? session : setUut(session, editFirstRange(findString(session), { tolerances: {
    ...NO_TERMS, floor: { high: "50", low: "-50", unit: "mm", distribution: "not_set", symmetric: true, _unitExplicit: true } } })),
  tape: session => {
    if (matches(findTape(session), TAPE) && check.tapeRange(session) && check.tapeUncertainty(session)) return session;
    const tape = describe(findTape(session) || { ...blankInstrument(session), quantity: 1, assetId: "", isInstrumentBased: false }, TAPE);
    const filled = check.tapeRange({ tmdes: [tape] }) && check.tapeUncertainty({ tmdes: [tape] }) ? tape : editFirstRange({ ...tape, name: TAPE.description }, {
      min: "0", max: "8", value: "", unit: "m", unitless: false, isSingleValue: false,
      tolerances: { ...NO_TERMS, reading: readingTerm("0.1", rangesOf(tape)[0]?.tolerances?.reading?.distribution || "not_set") } });
    return { ...session, tmdes: findTape(session) ? replace(session.tmdes, filled) : [filled] };
  },
  tapeDistribution: session => check.tapeDistribution(session) ? session : setTape(session, editFirstRange(findTape(session), {
    tolerances: { reading: { ...rangesOf(findTape(session))[0].tolerances.reading, distribution: NORMAL_K2 } } })),
  tapeResolution: session => {
    if (check.tapeResolution(session) && check.tapeResolutionDistribution(session)) return session;
    const resolution = { resolution: "1", measuringResolution: "1", resolutionUnit: "mm", measuringResolutionUnit: "mm",
      resolutionDistribution: TRIANGULAR_RESOLUTION, measuringResolutionDistribution: TRIANGULAR_RESOLUTION };
    return setTape(session, editFirstRange(findTape(session), { ...resolution, tolerances: resolution }));
  },
  bias: session => check.bias(session) ? session : setUut(session, editFirstRange(findString(session), {
    tolerances: { bias: { value: "-0.2", unit: "m", corrected: false, kind: "percent" } } })),
  source: session => {
    if (check.sourceName(session) && check.sourceValue(session) && check.sourceDistribution(session)) return session;
    const uut = findString(session), sources = sourcesOf(uut);
    const id = (sources.find(source => sameText(source.name, SOURCE_NAME)) || sources.at(-1))?.id || uuid();
    const source = { id, name: SOURCE_NAME, kind: "parametric", tolerance: { reading: readingTerm("0.2", RECTANGULAR), bandDistribution: RECTANGULAR } };
    return setUut(session, { ...uut, instrument: { ...uut.instrument,
      tmdeSecondaryUncertainties: sources.length ? replace(sources, source) : [source] } });
  },
  point: session => {
    if (check.pointUut(session)) return session;
    const uut = findString(session), unfinished = pointsOf(session).find(point => !pointUutId(point) || !(pointValue(point) > 0));
    const base = unfinished ? session : { ...session, testPoints: [...pointsOf(session), { id: "pending" }] };
    const point = newPoint(session, 5, uut, unfinished);
    return { ...base, testPoints: base.testPoints.map(entry => entry === unfinished || entry.id === "pending" ? point : entry) };
  },
  errorSources: session => {
    let next = session;
    const add = (owner, wanted, link) => { next = addComponents(next, budgetComponents(next, owner, getInstrumentRangeRows(owner)[0], wanted, link)); };
    const isSource = component => component.tmdeUncertaintySourceId && component.tmdeUncertaintySourceId !== "primary";
    if (!check.tapeInBudget(next)) add(findTape(next), component => !component.isResolution && !isSource(component));
    if (!check.resolutionInBudget(next)) add(findTape(next), component => component.isResolution);
    if (!check.sourceInBudget(next)) add(findString(next), isSource, { budgetSourceKind: "uut" });
    return next;
  },
  repeatability: session => {
    if (check.repeatability(session)) return session;
    // Readings saved with a typo are replaced, not added to.
    const point = examplePoint(session), wrong = repeatabilityOf(session);
    const cleared = setPoint(session, { ...point, components: (point.components || []).filter(component => !wrong.includes(component)) });
    return addComponents(cleared, [repeatabilityComponent(point.testPointInfo.parameter)]);
  },
  duplicateUut: session => {
    const string = findString(session), set = uuts(session).length > 1 && findStringSet(session);
    if (set && matches(set, STRING_SET)) return session;
    if (set) return setUut(session, describe(set, STRING_SET));
    const copy = describe({ ...structuredClone(string), id: uuid() }, STRING_SET);
    return { ...session, uuts: [...session.uuts, { ...copy, instrument: { ...copy.instrument, id: uuid(), scope: "session" } }] };
  },
  duplicateRanges: session => {
    const set = findStringSet(session);
    if ([5, 6, 7].every(meters => check.fixedRange(set, meters))) return session;
    const ranges = rangesOf(set), first = ranges[0];
    const next = [5, 6, 7].map((meters, index) => ({ ...(ranges[index] || { ...structuredClone(first), id: uuid() }), ...fixedRange(meters) }));
    return setUut(session, { ...set, instrument: { ...set.instrument, functions: set.instrument.functions.map((group, index) => index ? group
      : { ...group, ranges: [...next, ...(group.ranges || []).slice(3)] }) } });
  },
  reorder: session => {
    if (check.setOnTop(session)) return session;
    const set = findStringSet(session);
    return { ...session, uuts: [set, ...session.uuts.filter(item => item !== set)] };
  },
  column: session => {
    if (check.columnName(session)) return session;
    const columns = session.instrumentCustomColumns?.uut || [], existing = customColumn(session);
    const column = { key: existing?.key || `field-${uuid().slice(0, 8)}`, insertAfter: existing?.insertAfter || "tolerance", label: CUSTOM_COLUMN };
    return { ...session, instrumentCustomColumns: { ...session.instrumentCustomColumns,
      uut: existing ? columns.map(entry => entry === existing ? { ...entry, ...column } : entry) : [...columns, column] } };
  },
  columnValues: session => {
    if (uuts(session).every(item => check.columnValue(session, item))) return session;
    const key = customColumn(session).key;
    return { ...session, uuts: session.uuts.map(item => ({ ...item, customFields: { ...item.customFields, [key]: "A" },
      rangeCustomFields: { ...item.rangeCustomFields, ...Object.fromEntries(rangesOf(item).map(range =>
        [range.id, { ...item.rangeCustomFields?.[range.id], [key]: "A" }])) } })) };
  },
  duplicatePoint: session => {
    if (check.points(session, 5, 2)) return session;
    const original = examplePoint(session);
    const { id: _id, ...copy } = structuredClone(original);
    const point = newPoint(session, 5, findString(session), copy), points = [...pointsOf(session)];
    points.splice(points.indexOf(original) + 1, 0, point);
    return setPoint({ ...session, testPoints: points }, point);
  },
  morePoints: session => [6, 7].reduce((next, meters) => {
    if (check.points(next, meters)) return next;
    const point = newPoint(next, meters, findString(next));
    return { ...next, testPoints: [...next.testPoints, point] };
  }, session),
  assignSet: session => {
    const set = findStringSet(session);
    return setPoints(session).reduce((next, point) =>
      check.setAssigned(next, pointValue(point)) ? next : setPoint(next, assignUut(point, set)), session);
  },
  tag: session => {
    if (check.tag(session)) return session;
    const set = findStringSet(session);
    return setUut(session, { ...set, nickname: SET_TAG });
  },
  deletePoint: session => ({ ...session, testPoints: pointsOf(session).slice(0, -1) }),
};
export const lengthAreaKey = makeMeasurementAreaKey(AREA);
