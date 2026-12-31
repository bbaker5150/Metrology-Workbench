import { describe, expect, it } from "vitest";
import { normalizeInlineManualComponent } from "../features/analysis/utils/manualComponentUtils";
import { computePointRiskMetrics, computeUncertaintyForPoint } from "./riskCompute";
import { getAbsoluteLimits } from "./uncertaintyMath";

const session = { tmdes: [], uncReq: { reliability: 85, measRelCalcAssumed: 85, neededTUR: 4, reqPFA: 2, calInt: 12, uncertaintyConfidence: 95 } };
const term = (value, unit) => ({ high: String(value), low: String(-value), unit, symmetric: true, distribution: "1.732" });
const pointAt = (value, unit, extra) => ({ id: "p", measurementType: "direct", testPointInfo: { parameter: { value, unit } }, tmdeTolerances: [], components: [], ...extra });

describe("a manual error source at a test point of 0", () => {
  const manual = (tolerance, value = 0, draft = {}) => normalizeInlineManualComponent({
    component: { id: "m" }, referencePoint: { value, unit: "V" }, draft: { tolerance, errorDistributionDivisor: "1.732", unit: "V", ...draft },
  });

  it("gives an uncertainty and a TUR", () => {
    const source = manual({ floor: term(0.05, "V") });
    expect(source.inlineValidation).toBeNull();
    const point = pointAt(0, "V", { components: [source], uutTolerance: { floor: term(1, "V") } });
    const uc = 0.05 / Math.sqrt(3);
    expect(computeUncertaintyForPoint(point, session).combined_uncertainty_absolute_base).toBeCloseTo(uc, 12);
    expect(computePointRiskMetrics(point, session, true).tur).toBeCloseTo(1 / (uc * 1.959963984540054), 8);
  });

  it("converts units, and matches the same source at any other test point", () => {
    expect(manual({ floor: term(50, "mV") }).value).toBeCloseTo(0.05 / Math.sqrt(3), 12);
    expect(manual({ floor: term(50, "mV") }).value_native).toBeCloseTo(manual({ floor: term(50, "mV") }, 7).value_native, 12);
  });

  it("counts a percentage of the reading as nothing, and keeps what was typed", () => {
    const tolerance = { reading: term(1, "%"), floor: term(0.05, "V") };
    const source = manual(tolerance);
    expect(source.value).toBeCloseTo(0.05 / Math.sqrt(3), 12);
    expect(source.originalInput.tolerance).toEqual(tolerance);
    const onlyRelative = manual({ reading: term(1, "%") });
    expect([onlyRelative.value, onlyRelative.inlineValidation]).toEqual([0, null]);
  });

  it("accepts a standard uncertainty", () => {
    expect(manual({}, 0, { inputMode: "standard", standardUncertainty: "0.02" }).value).toBeCloseTo(0.02, 12);
    expect(manual({}, 0, { inputMode: "standard", standardUncertainty: "0.02", unit: "%" }).value).toBe(0);
  });
});

it("leaves the limit empty until a single-sided limit is entered", () => {
  for (const measurement of ["known", "unknown"]) for (const direction of ["low", "high"]) {
    const uutTolerance = { singleSided: { measurement, direction, limit: "", unit: "V" } };
    expect(getAbsoluteLimits(uutTolerance, { value: 5, unit: "V" })).toEqual({ high: "N/A", low: "N/A" });
    const point = pointAt(5, "V", { uutTolerance, components: [{ id: "u", type: "B", value_native: 0.03, unit_native: "V", dof: Infinity }] });
    expect(computePointRiskMetrics(point, session, true)).toBeNull();
  }
});

it("includes the UUT resolution of a point without a unit", () => {
  const uutTolerance = { floor: term(1, ""), includeResolutionInBudget: true, measuringResolution: 0.1 };
  const components = [{ id: "u", type: "B", value_native: 0.03, unit_native: "", dof: Infinity }];
  const combined = (value) => computeUncertaintyForPoint(pointAt(value, "", { uutTolerance, components }), session).combined_uncertainty_absolute_base;
  expect(combined(10)).toBeCloseTo(Math.hypot(0.03, 0.1 / Math.sqrt(12)), 12);
  expect(combined(0)).toBeCloseTo(Math.hypot(0.03, 0.1 / Math.sqrt(12)), 12);
});
