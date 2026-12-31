import { describe, expect, it } from "vitest";
import { computeRiskEvaluationMap } from "./riskCompute";
import { getPointDiagnostics } from "./pointDiagnostics";
import { explainRiskConstraint, getMitigationDiagnostics } from "./mitigationDiagnostics";

const point = {
  id: "p",
  measurementType: "direct",
  testPointInfo: { parameter: { value: 10, unit: "V" } },
  uutTolerance: {
    floor: {
      high: 1,
      low: -1,
      unit: "V",
      symmetric: true,
      distribution: "1.732",
    },
  },
  tmdeTolerances: [
    {
      id: "t",
      measurementPoint: { value: 10, unit: "V" },
      floor: {
        high: 0.2,
        low: -0.2,
        unit: "V",
        symmetric: true,
        distribution: "1.732",
      },
    },
  ],
  components: [],
};
const requirements = {
  reliability: 85,
  measRelCalcAssumed: 90,
  reqPFA: 2,
  neededTUR: 4,
  uncertaintyConfidence: 95,
  calInt: 12,
  guardBandMultiplier: 1,
};
const visibleColumns = {
  gbPfa: true,
  gbCalInt: true,
  noGbPfa: true,
  noGbCalInt: true,
};
const evaluate = (overrides = {}, target = point) => {
  const session = { uncReq: { ...requirements, ...overrides } };
  const { metrics, statuses } = computeRiskEvaluationMap(
    [target],
    session,
    true,
  );
  return {
    metrics: metrics.p,
    status: statuses.p,
    warnings: getPointDiagnostics(target, session, {
      riskMetrics: metrics.p,
      riskStatus: statuses.p,
      visibleColumns,
    }),
  };
};

describe("mitigation diagnostics through the sidebar calculation", () => {
  it("returns uncertainty and risk from the same live budget and clears both on removal", () => {
    const session = { uncReq: requirements };
    const stalePoint = { ...point, expanded_uncertainty_absolute_base: 999 };
    const populated = computeRiskEvaluationMap([stalePoint], session);
    expect(populated.metrics.p.pfa).toEqual(expect.any(Number));
    expect(populated.uncertainties.p.expanded_uncertainty_absolute_base).toBeGreaterThan(0);
    expect(populated.uncertainties.p.expanded_uncertainty_absolute_base).toBeLessThan(1);
    const removed = computeRiskEvaluationMap([{ ...stalePoint, tmdeTolerances: [] }], session);
    expect(removed.metrics.p).toBeNull();
    expect(removed.uncertainties.p).toBeNull();
  });

  it("retains a valid uncertainty when risk-specific requirements are missing", () => {
    const result = computeRiskEvaluationMap([point], { uncReq: { ...requirements, reliability: "" } });
    expect(result.uncertainties.p.expanded_uncertainty_absolute_base).toBeGreaterThan(0);
  });
  it("explains infeasible targets separately for both mitigation groups", () => {
    const target = {
      ...point,
      tmdeTolerances: [
        {
          ...point.tmdeTolerances[0],
          floor: { ...point.tmdeTolerances[0].floor, high: 1, low: -1 },
        },
      ],
    };
    const result = evaluate(
      { reliability: 95, measRelCalcAssumed: 85 },
      target,
    );
    expect(result.metrics.pfa).toEqual(expect.any(Number));
    expect(result.metrics.gbPfa).toBeUndefined();
    expect(result.metrics.noGbPfa).toBeUndefined();
    expect(result.status).toMatchObject({
      gb: "solution not found",
      interval: "solution not found",
    });
    expect(result.warnings.join(" ")).toContain(
      "No feasible guard-band and interval solution",
    );
    expect(result.warnings.join(" ")).toContain(
      "holding the current guard band fixed",
    );
  });
  it("keeps successful GB + Int results when only interval-only mitigation fails", () => {
    const result = evaluate({ guardBandMultiplier: 0.1 });
    expect(result.metrics.gbPfa).toEqual(expect.any(Number));
    expect(result.status.interval).toBe("solution not found");
    expect(result.warnings).toHaveLength(1);
    expect(result.warnings[0]).toMatch(/^Int Only/);
  });
  it("explains missing calibration intervals while preserving calculated risk", () => {
    const result = evaluate({ calInt: "" });
    expect(result.metrics.gbPfa).toEqual(expect.any(Number));
    expect(result.status.gb).toContain("interval input error");
    expect(result.warnings.join(" ")).toContain(
      "GB + Int — calibration interval: Enter Cal Int",
    );
    expect(result.warnings.join(" ")).toContain(
      "Int Only — calibration interval: Enter Cal Int",
    );
  });
  it.each([
    ["reqPFA", "Set PFA Required"],
    ["reliability", "Set REOP Required"],
  ])("explains a blank %s once when it blanks both mitigation groups but not the risk", (key, reason) => {
    const result = evaluate({ [key]: "" });
    expect(result.metrics.pfa).toEqual(expect.any(Number));
    expect(result.metrics.gbPfa).toBeUndefined();
    expect(result.metrics.noGbPfa).toBeUndefined();
    expect(result.warnings).toEqual([expect.stringContaining(reason)]);
  });
  it("explains an impossible target once", () => {
    expect(evaluate({ reqPFA: 150 }).warnings).toEqual([expect.stringContaining("Set PFA Required")]);
  });
  it("does not add a mitigation warning to a point that is only missing inputs", () => {
    const blank = { ...point, testPointInfo: { parameter: { value: "", unit: "V" } } };
    expect(evaluate({}, blank).warnings).toEqual(["Enter a numeric test point value."]);
  });
  it("gives a bias beyond the tolerance as the only reason, without blaming the targets", () => {
    const biased = { ...point, uutBias: { mode: "override", value: 3, unit: "V", kind: "absolute" } };
    expect(evaluate({}, biased).warnings).toEqual([expect.stringContaining("bias moves the expected value")]);
  });
  it("does not warn for successful results, hidden columns, or valid zeros", () => {
    expect(evaluate().warnings).toEqual([]);
    expect(getMitigationDiagnostics({ metrics: {}, requirements })).toEqual([]);
    expect(
      getMitigationDiagnostics({
        metrics: { gbPfa: 0, noGbPfa: 0 },
        visibleColumns: { gbPfa: true, noGbPfa: true },
        requirements,
      }),
    ).toEqual([]);
  });
  it.each([0, -12, "bad"])("explains an invalid interval (%s)", (calInt) => {
    const result = evaluate({ calInt });
    expect(result.warnings.join(" ")).toMatch(
      /Cal Int.*positive number of months/,
    );
    expect(evaluate().warnings).toEqual([]);
  });
  it("explains intentionally unavailable unknown-measurement metrics and preserves the PFA boundary", () => {
    const result = evaluate(
      {},
      {
        ...point,
        uutTolerance: {
          singleSided: { direction: "high", limit: 11, measurement: "unknown" },
        },
      },
    );
    expect(result.metrics.gbPfa).toBeUndefined();
    expect(result.metrics.gbHigh).toEqual(expect.any(Number));
    expect(result.warnings.join(" ")).toContain(
      "acceptance limits based on required PFA",
    );
    expect(result.warnings.join(" ")).not.toContain(
      "PFA acceptance boundary could not be calculated",
    );
  });
  it("explains the unused bound of a known single-sided tolerance", () => {
    expect(
      getMitigationDiagnostics({
        metrics: { gbHigh: 11 },
        visibleColumns: { gbHigh: true, gbLow: true },
        requirements,
        tolerance: { singleSided: { direction: "high", measurement: "known" } },
      }),
    ).toEqual([expect.stringContaining("only an upper limit")]);
  });
  it("names the interval model failure without calling valid risk values missing", () => {
    const warnings = getMitigationDiagnostics({
      metrics: { gbPfa: 0.1 },
      status: { gb: "solution found; target R outside (0,1)" },
      visibleColumns: { gbCalInt: true, gbPfa: true },
      requirements,
    });
    expect(warnings).toEqual([
      expect.stringContaining(
        "GB + Int — calibration interval: The interval model requires the calculated target reliability",
      ),
    ]);
  });
});

it("explains the V8.02 status messages in the user's terms", () => {
  expect(explainRiskConstraint("Assumed REOP (90.00%) exceeds maximum achievable REOP (89.46%) at TUR Needed = 1.. MAX REOP at actual test-point TUR = 100.00%."))
    .toContain("reference TUR can support");
  expect(explainRiskConstraint("TUR missing or invalid")).toContain("positive TUR");
  expect(explainRiskConstraint("Assumed REOP missing; MAX REOP only")).toContain("needs an assumed reliability");
  // A valid answer, not a problem to fix.
  expect(explainRiskConstraint("interval-only fallback; original GB retained")).toBe("");
});
