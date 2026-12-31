import { describe, expect, it } from "vitest";
import {
  getBudgetRangeWarnings,
  getPointDiagnostics,
  getPointDiagnosticEntries,
} from "./pointDiagnostics";

const session = { uncReq: { reliability: 95, reqPFA: 2 } };
const point = {
  testPointInfo: { parameter: { value: 5, unit: "V" } },
  uutTolerance: {
    floor: {
      high: 1,
      low: -1,
      unit: "V",
      symmetric: true,
      distribution: "1.732",
    },
  },
  components: [{ id: "manual", name: "Repeatability", value: 100, dof: 9 }],
};
const source = {
  id: "accuracy",
  name: "DMM accuracy",
  isBudgetInstance: true,
  tmdeBudgetRangeId: "r",
  tmdeBudgetRange: { min: 10, max: 20, unit: "V" },
  value: 10,
};

it("shows nonlinear propagation as a standard point warning only for the linear method", () => {
  const derived = { ...point, measurementType: 'derived', equationString: 'x^2/r',
    variableMappings: { x: 'Voltage', r: 'Resistance' }, variableNominals: { x: { value: 1, unit: 'V' }, r: { value: 1, unit: 'ohm' } },
    testPointInfo: { parameter: { value: 1, unit: 'W' } },
    components: [{ id: 'input', name: 'Voltage uncertainty', variableType: 'Voltage', value_native: .5, unit_native: 'V' }] };
  expect(getPointDiagnosticEntries(derived, session)).toContainEqual(expect.objectContaining({ category: 'warning', message: expect.stringMatching(/second-order/i) }));
  expect(getPointDiagnosticEntries({ ...derived, budgetPropagationMethod: 'montecarlo' }, session).some(entry => /second-order/i.test(entry.message))).toBe(false);
});

it("explains an impossible assumed reliability even when mitigation columns are hidden", () => {
  const entries = getPointDiagnosticEntries(point, session, {
    riskMetrics: { riskAvailability: 'unavailable' },
    riskStatus: { core: 'Assumed REOP (99.50%) exceeds maximum achievable REOP (99.00%) at TUR Needed = 4.. MAX REOP at actual test-point TUR = 99.00%.', maxReop: 99 },
  });
  expect(entries).toContainEqual(expect.objectContaining({
    category: 'warning', message: expect.stringContaining('reference TUR can support'),
  }));
});

it("rejects an unknown-measurement PFA boundary target at 50%", () => {
  const unknown = { ...point, uutTolerance: { singleSided: { measurement: 'unknown', direction: 'high', limit: 10 } } };
  expect(getPointDiagnostics(unknown, { uncReq: { reqPFA: 50 } }).join(' ')).toContain('strictly between 0% and 50%');
});

describe("point diagnostics", () => {
  it("evaluates legacy derived source tolerances in their input units", () => {
    const legacy = {
      ...point,
      testPointInfo: { parameter: { value: 10, unit: "W" } },
      uutTolerance: { floor: { high: 1, low: -1, unit: "W", symmetric: true } },
      measurementType: "derived",
      equationString: "x * y",
      variableMappings: { x: "Voltage", y: "Current" },
      components: [],
      tmdeTolerances: [
        {
          id: "v",
          variableType: "Voltage",
          measurementPoint: { value: 5, unit: "V" },
          tolerance: {
            floor: {
              high: 0.01,
              low: -0.01,
              unit: "V",
              symmetric: true,
              distribution: "1.732",
            },
          },
        },
        {
          id: "i",
          variableType: "Current",
          measurementPoint: { value: 2, unit: "A" },
          tolerance: {
            floor: {
              high: 0.01,
              low: -0.01,
              unit: "A",
              symmetric: true,
              distribution: "1.732",
            },
          },
        },
      ],
    };
    expect(getPointDiagnostics(legacy, session)).toEqual([]);
  });

  it("identifies the nominal and exact range and includes every offending source", () => {
    const warnings = getBudgetRangeWarnings({
      components: [source, { ...source, id: "second" }],
      directNominal: { value: 5, unit: "V" },
    });
    expect(warnings.final).toHaveLength(2);
    expect(warnings.final[0].reason).toContain(
      "Test Point 5 V does not fall within error source range: 10 to 20 V.",
    );
    expect(
      getPointDiagnostics({ ...point, components: [source] }, session).join(
        " ",
      ),
    ).toContain("DMM accuracy: Test Point 5 V");
  });
  it("converts unit prefixes and accepts zero and inclusive range boundaries", () => {
    for (const value of [0, 1000])
      expect(
        getBudgetRangeWarnings({
          components: [
            { ...source, tmdeBudgetRange: { min: 0, max: 1, unit: "V" } },
          ],
          directNominal: { value, unit: "mV" },
        }),
      ).toEqual({});
  });
  it("uses a derived input's nominal, not the output nominal", () => {
    const warnings = getBudgetRangeWarnings({
      components: [{ ...source, variableType: "Voltage" }],
      measurementType: "derived",
      directNominal: { value: 15, unit: "W" },
      groups: [
        {
          kind: "input",
          variableType: "Voltage",
          nominalPoint: { value: 5, unit: "V" },
        },
      ],
    });
    expect(warnings.Voltage[0].reason).toContain("Equation input Voltage 5 V");
  });
  it("reports missing equation values and empty budgets together", () => {
    const messages = getPointDiagnostics(
      {
        ...point,
        measurementType: "derived",
        equationString: "a * b",
        variableMappings: { a: "Voltage", b: "Current" },
        variableNominals: { a: { value: 5, unit: "V" } },
        components: [],
      },
      session,
    );
    expect(messages.join(" ")).toContain("nominal value and unit");
    expect(messages.join(" ")).toContain("Current");
    expect(messages.join(" ")).toContain("No error sources");
  });
  it("flags a derived result that differs from the point and clears it after correction", () => {
    const derived = {
      ...point,
      measurementType: "derived",
      equationString: "a * b",
      variableMappings: { a: "Voltage", b: "Current" },
      variableNominals: {
        a: { value: 5, unit: "V" },
        b: { value: 2, unit: "A" },
      },
      testPointInfo: { parameter: { value: 12, unit: "W" } },
    };
    expect(getPointDiagnostics(derived, session).join(" ")).toContain(
      "Equation result 10 W does not equal Test Point 12 W",
    );
    expect(
      getPointDiagnostics(
        { ...derived, testPointInfo: { parameter: { value: 10, unit: "W" } } },
        session,
      ).join(" "),
    ).not.toContain("does not equal");
  });
  it("explains incompatible equation units", () => {
    const derived = {
      ...point,
      measurementType: "derived",
      equationString: "a * b",
      variableMappings: { a: "Voltage", b: "Current" },
      variableNominals: {
        a: { value: 5, unit: "V" },
        b: { value: 2, unit: "A" },
      },
    };
    expect(getPointDiagnostics(derived, session).join(" ")).toContain(
      "Unit mismatch",
    );
  });
  it("does not warn for a complete direct budget", () => {
    expect(getPointDiagnostics(point, session)).toEqual([]);
  });
  it("explains bad limits and session settings without hiding other warnings", () => {
    const messages = getPointDiagnostics(
      { ...point, uutTolerance: {}, components: [] },
      { uncReq: { reliability: 100 } },
    );
    expect(messages.join(" ")).toContain("No error sources");
    expect(messages.join(" ")).toContain("distinct lower and upper limits");
    expect(messages.join(" ")).toContain("REOP Required");
  });
  it("accepts PFA-only unknown-measurement cases without demanding two limits or REOP", () => {
    const unknown = {
      ...point,
      uutTolerance: {
        singleSided: { measurement: "unknown", direction: "high", limit: 10 },
      },
    };
    expect(getPointDiagnostics(unknown, { uncReq: { reqPFA: 2 } })).toEqual([]);
  });
});

it("distinguishes refresh notices and missing inputs from warnings", () => {
  const entries = getPointDiagnosticEntries({}, {}, { riskMetrics: { mcStale: true } });
  expect(entries).toContainEqual(expect.objectContaining({ category: "input", message: "Enter a numeric test point value." }));
  expect(entries).toContainEqual(expect.objectContaining({ category: "refresh" }));
});
it("marks unsupported single-sided mitigation fields as information", () => {
  const entries = getPointDiagnosticEntries({ ...point, uutTolerance: { singleSided: { measurement: "unknown", direction: "high", limit: 6 } } }, session,
    { riskMetrics: { riskAvailability: "pfa-boundary-only" }, visibleColumns: { gbCalInt: true } });
  expect(entries).toContainEqual(expect.objectContaining({ category: "info", message: expect.stringContaining("not calculated for this case") }));
});

it("clears a stale out-of-range warning when the linked instrument range changes", () => {
  const component = { ...source, tmdeBudgetSourceId: "meter" };
  const master = { id: "meter", instrument: { functions: [{ id: "voltage", name: "Voltage", unit: "V", ranges: [{ id: "r", min: 0, max: 20, unit: "V" }] }] } };
  expect(getBudgetRangeWarnings({ components: [component], directNominal: { value: 5, unit: "V" }, tmdes: [master] })).toEqual({});
  master.instrument.functions[0].ranges[0].max = 1;
  expect(getBudgetRangeWarnings({ components: [component], directNominal: { value: 5, unit: "V" }, tmdes: [master] }).final).toHaveLength(1);
});

describe("explicitly selected qualified budget sources", () => {
  const range = {
    id: "r", min: 0, max: 3, unit: "gpm", qualifierGroupId: "flow",
    qualifier: { name: "Frequency", text: "100 Hz", qualifier: { name: "Interval", text: "24 Month" } },
  };
  const component = { ...source, tmdeBudgetSourceId: "meter", tmdeBudgetRange: range };
  const master = { id: "meter", instrument: { functions: [
    { id: "flow", name: "Flow", unit: "gpm", ranges: [range] },
  ] } };
  const budget = { components: [component], directNominal: { value: 1, unit: "gpm" } };

  it.each([undefined, {}, { value: "" }, { value: "100 Hz" }])(
    "does not demand duplicate qualifiers for a selected leaf (%j)", (qualifier) => {
      // Both saved snapshots and live instrument data follow the same rule.
      for (const tmdes of [[], [master]]) {
        expect(getBudgetRangeWarnings({ ...budget, qualifier, tmdes })).toEqual({});
      }
    },
  );

  it("keeps explicit parent and nested qualifier mismatches visible", () => {
    for (const qualifier of [
      { value: "1000 Hz" },
      { value: "100 Hz", qualifier: { value: "60 Month" } },
    ]) {
      expect(getBudgetRangeWarnings({ ...budget, qualifier }).final[0].reason)
        .toBe("The point does not match this qualifier.");
    }
    expect(getBudgetRangeWarnings({ ...budget,
      qualifier: { value: "100 Hz", qualifier: { value: "24 Month" } },
    })).toEqual({});
  });

  it("still warns about bounds and units when the point has no qualifier", () => {
    expect(getBudgetRangeWarnings({ ...budget, directNominal: { value: 4, unit: "gpm" } })
      .final[0].reason).toContain("exceeds");
    expect(getBudgetRangeWarnings({ ...budget, directNominal: { value: 1, unit: "V" } })
      .final[0].reason).toContain("not compatible");
  });

  it("checks a derived input's own qualifier", () => {
    const derived = { ...budget, measurementType: "derived",
      components: [{ ...component, variableType: "Flow" }],
      groups: [{ kind: "input", variableType: "Flow",
        nominalPoint: { value: 1, unit: "gpm", qualifier: { value: "1000 Hz" } },
      }],
    };
    expect(getBudgetRangeWarnings(derived).Flow[0].reason)
      .toBe("The point does not match this qualifier.");
  });

  it("also accepts an explicitly selected transfer input without duplicate qualifiers", () => {
    const transfer = { ...component, tmdeTransferSources: [
      { sourceId: "meter", functionId: "flow", rangeId: "r", nominal: budget.directNominal },
    ] };
    expect(getBudgetRangeWarnings({ components: [transfer], tmdes: [master] })).toEqual({});
    transfer.tmdeTransferSources[0].nominal = { value: 4, unit: "gpm" };
    expect(getBudgetRangeWarnings({ components: [transfer], tmdes: [master] }).final)
      .toHaveLength(1);
  });

  it("clears the same warning from point diagnostics", () => {
    const diagnostics = getPointDiagnostics({ ...point,
      testPointInfo: { parameter: budget.directNominal },
      components: [component],
    }, session);
    expect(diagnostics.some(message => message.includes("Define the test point qualifier"))).toBe(false);
  });
});


it("refreshes equation mismatch diagnostics after temperature input units change", () => {
  const derived = {
    measurementType: "derived", equationString: "a+b",
    variableMappings: { a: "First", b: "Second" },
    variableNominals: { a: { value: 1, unit: "degC" }, b: { value: 1, unit: "degC" } },
    testPointInfo: { parameter: { value: 2, unit: "degF" } },
    components: ["First", "Second"].map(variableType => ({
      id: variableType, name: variableType, variableType, type: "B",
      value: .01, nominal: 0, unit: "degC", unit_native: "degC", distributionDivisor: "1",
    })),
  };
  expect(getPointDiagnostics(derived, session).join(" ")).toContain("does not equal Test Point");
  derived.variableNominals = { a: { value: 1, unit: "degF" }, b: { value: 1, unit: "degF" } };
  expect(getPointDiagnostics(derived, session).join(" ")).not.toContain("does not equal Test Point");
});
