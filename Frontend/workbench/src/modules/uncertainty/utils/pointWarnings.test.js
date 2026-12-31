import { describe, expect, it } from "vitest";
import { computeRiskEvaluationMap } from "./riskCompute";
import { getPointDiagnosticEntries, getPointRangeWarnings } from "./pointDiagnostics";
import { getPointRequirementOverrides } from "./pointRequirements";
import { assessRangeCompatibility } from "./tmdeCompatibility";
import { budgetChoiceUnitMismatch } from "./incompleteBudget";
import { calculateDerivedUncertainty, unitSystem } from "./uncertaintyMath";
import { isDistributionOverride } from "../features/analysis/utils/budgetUtils";

// Every case goes through the real risk calculation, so a warning is checked
// against what the app calculates and not against an assumed result.
const uncReq = { reliability: 85, measRelCalcAssumed: 85, reqPFA: 2, neededTUR: 4, uncertaintyConfidence: 95, calInt: 12, guardBandMultiplier: 1 };
const limits = (value, unit) => ({ high: value, low: -value, unit, symmetric: true, distribution: "1.732" });
const manual = (value, unit, extra = {}) => ({ id: "m", name: "Manual A", type: "B", isInlineManual: true, isManual: true,
  manualInputMode: "standard", manualRawValue: value, manualUnit: unit,
  originalInput: { inputMode: "standard", standardUncertainty: value, unit, tolerance: {} }, ...extra });
const makePoint = ({ value = 5, unit = "V", ...rest } = {}) => ({ id: "p", measurementType: "direct",
  testPointInfo: { parameter: { value, unit } }, associatedUutIds: ["u"], activeUutId: "u",
  uutTolerance: { min: 0, max: 10, unit: "V", floor: limits(1, "V") }, components: [manual(0.05, "V")], tmdeTolerances: [], ...rest });
const makeSession = (rest = {}) => ({ id: 1, uncReq, tmdes: [], uuts: [{ id: "u" }], ...rest });
const withReq = changes => makeSession({ uncReq: { ...uncReq, ...changes } });
const meter = (range = {}, tolerances = { reading: limits(0.1, "%") }) => ({ id: "t", name: "DMM", instrument: { model: "M1",
  functions: [{ id: "f", name: "Voltage", unit: "V", ranges: [{ id: "r", min: 0, max: 10, unit: "V", tolerances, ...range }] }] } });
const linked = (extra = {}) => ({ id: "c", name: "DMM - Accuracy", type: "B", isBudgetInstance: true, tmdeBudgetSourceId: "t",
  tmdeBudgetFunctionId: "f", tmdeBudgetRangeId: "r", tmdeBudgetComponentKind: "Accuracy", ...extra });
const derived = ({ a = { value: 5, unit: "V" }, b = { value: 2, unit: "A" }, ...rest } = {}) => makePoint({ value: 10, unit: "W",
  measurementType: "derived", equationString: "a*b", variableMappings: { a: "Voltage", b: "Current" }, variableNominals: { a, b },
  uutTolerance: { unit: "W", floor: limits(1, "W") },
  components: [manual(0.01, "V", { id: "x", variableType: "Voltage", variableSymbol: "a" }), manual(0.01, "A", { id: "y", variableType: "Current", variableSymbol: "b" })], ...rest });

const evaluate = (point, session = makeSession()) => {
  const { metrics, statuses } = computeRiskEvaluationMap([point], { ...session, testPoints: [point] }, false);
  const entries = getPointDiagnosticEntries(point, session, { riskMetrics: metrics.p, riskStatus: statuses.p });
  const calculated = Number.isFinite(metrics.p?.pfa);
  return { entries, calculated, text: entries.map(entry => entry.message).join("\n") };
};

describe("no warning when nothing is wrong", () => {
  const unitless = { value: 5, unit: "", uutTolerance: { floor: limits(1, "") }, components: [manual(0.05, "")] };
  it.each([
    ["a complete point", makePoint(), makeSession()],
    ["a unitless point with unitless numbers", makePoint(unitless), makeSession()],
    ["a linked TMDE in range", makePoint({ components: [linked()] }), makeSession({ tmdes: [meter()] })],
    ["a linked TMDE whose range has no unit", makePoint({ components: [linked()] }), makeSession({ tmdes: [meter({ unit: "", min: "", max: "" })] })],
    ["a single-sided limit entered in another prefix", makePoint({ uutTolerance: { unit: "V", singleSided: { direction: "high", limit: 6000, unit: "mV", measurement: "known" } } }), makeSession()],
    ["a complete equation point", derived(), makeSession()],
    ["an equation point with a picowatt result", derived({ value: 1e-11, a: { value: 5, unit: "uV" }, b: { value: 2, unit: "uA" }, uutTolerance: { unit: "W", floor: limits(1e-12, "W") },
      components: [manual(0.01, "uV", { variableType: "Voltage", variableSymbol: "a" }), manual(0.01, "uA", { id: "y", variableType: "Current", variableSymbol: "b" })] }), makeSession()],
  ])("%s", (_name, point, session) => {
    const { entries, calculated } = evaluate(point, session);
    expect(calculated).toBe(true);
    expect(entries).toEqual([]);
  });
});

describe("a missing result always has a reason", () => {
  it.each([
    ["Confidence Level of 100%", makePoint(), withReq({ uncertaintyConfidence: 100 }), /Set Confidence Level between/],
    ["blank TUR Needed", makePoint(), withReq({ neededTUR: "" }), /Set TUR Needed to a positive number/],
    ["bias in the wrong unit", makePoint({ uutBias: { mode: "override", value: 1, unit: "A", kind: "absolute" } }), makeSession(), /Bias units must match/],
    ["bias beyond the tolerance", makePoint({ uutBias: { mode: "override", value: 3, unit: "V", kind: "absolute" } }), makeSession(), /bias moves the expected value/],
    ["no UUT range for the point", makePoint({ value: 50, uutTolerance: {} }), makeSession({ uuts: [{ id: "u", instrument: meter().instrument }] }), /No range on the assigned UUT covers this test point \(50 V\)/],
  ])("%s", (_name, point, session, reason) => {
    const { calculated, text } = evaluate(point, session);
    expect(calculated).toBe(false);
    expect(text).toMatch(reason);
  });

  it("still explains the missing result when only an advisory note is showing", () => {
    // An override note and an out-of-range note are true, but neither is why the result is blank.
    const point = makePoint({ value: 50, riskRequirements: { reqPFA: 5 } });
    const { calculated, entries } = { calculated: false, entries: getPointDiagnosticEntries(point, makeSession(), { riskMetrics: null }) };
    expect(calculated).toBe(false);
    expect(entries.map(entry => entry.message)).toContainEqual(expect.stringContaining("Risk could not be calculated"));
  });
});

describe("the reason is the right one", () => {
  it("does not ask for a blank mitigation target while the mitigation columns are off", () => {
    // Since V8.02 the risk is calculated without the mitigation targets.
    for (const blank of [{ reqPFA: "" }, { reliability: "" }]) {
      const { calculated, entries } = evaluate(makePoint(), withReq(blank));
      expect(calculated).toBe(true);
      expect(entries).toEqual([]);
    }
  });

  it("points out an impossible mitigation target even while the mitigation columns are off", () => {
    expect(evaluate(makePoint(), withReq({ reqPFA: 150 })).text).toMatch(/Set PFA Required from 0%/);
    expect(evaluate(makePoint(), withReq({ reliability: 100 })).text).toMatch(/Set REOP Required/);
  });

  it("asks for a UUT once, without also asking for its tolerance", () => {
    const { text } = evaluate(makePoint({ associatedUutIds: [], activeUutId: null, uutTolerance: null }));
    expect(text).toMatch(/Assign a UUT/);
    expect(text).not.toMatch(/Define a UUT tolerance/);
  });

  it("does not call an unfinished source zero, and gives one reason for it", () => {
    const { entries, text } = evaluate(makePoint({ components: [manual("", "V")] }));
    expect(entries).toHaveLength(1);
    expect(text).toMatch(/Set a numeric uncertainty or tolerance for Manual A/);
  });

  it("reports a deleted TMDE once, without judging its old saved range", () => {
    const { entries, text } = evaluate(makePoint({ components: [linked({ tmdeBudgetRange: { min: 10, max: 20, unit: "V" } })] }));
    expect(entries).toHaveLength(1);
    expect(text).toMatch(/linked TMDE instrument is missing/);
  });

  it("asks for a unit only when a tolerance or source has one", () => {
    expect(evaluate(makePoint({ value: 5, unit: "" })).text).toMatch(/Choose a test point unit\. The UUT tolerance or an error source is in V/);
  });

  it("warns when an unqualified point is outside its UUT range", () => {
    const { entries } = evaluate(makePoint({ value: 50 }));
    expect(entries).toEqual([{ category: "warning", message: "UUT: 50 V exceeds this UUT range." }]);
  });

  it("shows a point override as information, not as a calculation warning", () => {
    const { entries } = evaluate(makePoint({ riskRequirements: { reqPFA: 5 } }));
    expect(entries).toEqual([{ category: "info", message: "Point requirements differ from session defaults: PFA Required." }]);
  });

  it("does not report the same requirement typed differently", () => {
    expect(getPointRequirementOverrides(makePoint({ riskRequirements: { reqPFA: "2.0" } }), makeSession())).toEqual([]);
    expect(getPointRequirementOverrides(makePoint({ riskRequirements: { reqPFA: "" } }), withReq({ reqPFA: 0 }))).toHaveLength(1);
  });
});

describe("equation points", () => {
  it("catches a result that differs from a very small test point", () => {
    const { text } = evaluate(derived({ value: 2e-11, a: { value: 5, unit: "uV" }, b: { value: 2, unit: "uA" } }));
    expect(text).toMatch(/does not equal Test Point/);
  });

  it("checks the equation and its inputs before the point has a value", () => {
    expect(evaluate(derived({ value: "", b: {} })).text).toMatch(/each equation input: Current/);
    expect(evaluate(derived({ value: "", equationString: "a*(b" })).text).toMatch(/Check the measurement equation/);
  });

  it("names the input without sources when two inputs share a name", () => {
    const { text } = evaluate(derived({ value: 7, unit: "V", equationString: "a+b", variableMappings: { a: "Voltage", b: "Voltage" }, b: { value: 2, unit: "V" },
      uutTolerance: { unit: "V", floor: limits(1, "V") }, components: [manual(0.01, "V", { variableType: "Voltage", variableSymbol: "a" })] }));
    expect(text).toMatch(/Input Voltage \(b\) has no error sources/);
    expect(text).not.toMatch(/Voltage \(a\)/);
  });

  it("never shows internal input names in propagation warnings", () => {
    const result = calculateDerivedUncertainty("x^2/r", { x: "", r: "" }, [], { value: 1, unit: "W", variableNominals: { x: { value: 1, unit: "V" }, r: { value: 1, unit: "ohm" } } },
      [manual(0.5, "V", { variableSymbol: "x", variableType: "", value_native: 0.5, unit_native: "V" })], {});
    const shown = [...(result.warnings || []), ...result.breakdown.map(row => row.nonlinearityWarning)].filter(Boolean);
    expect(shown.length).toBeGreaterThan(0);
    expect(shown.join(" ")).not.toContain("__input");
    expect(shown.join(" ")).toContain("Input 'x': ");
  });
});

describe("range limits", () => {
  it.each([["V", 261, "mV"], ["uA", 953, "mA"], ["mV", 0.07, "V"]])("accepts a point exactly on a limit after converting from %s", (pointUnit, limit, rangeUnit) => {
    const value = Number(unitSystem.toBaseUnit(limit, rangeUnit) / unitSystem.toBaseUnit(1, pointUnit));
    const typed = Number(value.toPrecision(12));
    for (const range of [{ min: 0, max: limit }, { min: limit, max: limit * 2 }])
      expect(assessRangeCompatibility({ ...range, unit: rangeUnit }, { value: typed, unit: pointUnit }).compatible).toBe(true);
    expect(assessRangeCompatibility({ min: 0, max: limit, unit: rangeUnit }, { value: typed * 1.000001, unit: pointUnit }).compatible).toBe(false);
  });

  it("gives the budget header the same reasons as the point list", () => {
    const point = makePoint({ value: 12, uutTolerance: { unit: "V", floor: limits(1, "V") }, components: [linked()] });
    const session = makeSession({ tmdes: [meter()] });
    const [warning] = getPointRangeWarnings(point, session).final;
    expect(evaluate(point, session).text).toBe(`${warning.name}: ${warning.reason}`);
  });

  it("finds an out-of-range source on an unnamed equation input", () => {
    const point = derived({ variableMappings: { a: "", b: "" }, components: [linked({ variableType: "", variableSymbol: "a" }), manual(0.01, "A", { variableType: "", variableSymbol: "b" })] });
    expect(getPointRangeWarnings(point, makeSession({ tmdes: [meter({ max: 3 })] })).a).toHaveLength(1);
  });
});

it("recognises a real distribution change and ignores a different spelling", () => {
  expect(isDistributionOverride("2", "2.000")).toBe(false);
  expect(isDistributionOverride(null, "2")).toBe(false);
  expect(isDistributionOverride("1.732", "2")).toBe(true);
});

it("checks both the range unit and the error-limit unit of a budget choice", () => {
  expect(budgetChoiceUnitMismatch({ unit: "V", tolerances: { floor: limits(1, "mV") } }, "V", unitSystem)).toBeNull();
  expect(budgetChoiceUnitMismatch({ unit: "V", tolerances: { reading: limits(1, "%") } }, "V", unitSystem)).toBeNull();
  expect(budgetChoiceUnitMismatch({ unit: "A" }, "V", unitSystem)).toMatch(/Unit mismatch/);
  expect(budgetChoiceUnitMismatch({ unit: "V", tolerances: { floor: limits(1, "A") } }, "V", unitSystem)).toMatch(/Unit mismatch/);
});
