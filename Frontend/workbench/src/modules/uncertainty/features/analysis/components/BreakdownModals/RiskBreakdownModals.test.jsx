import React from "react";
import { render, screen } from "@testing-library/react";
import { describe, expect, test, vi } from "vitest";
import RiskBreakdownModal from "./RiskBreakdownModals";
import {
  computeKnownAsymmetricRisk8,
  computeKnownMeasurementRisk8,
  computeKnownTwoSidedRisk8,
  toKnownMeasurementSummary,
} from "../../../../utils/risk8/knownMeasurementRisk8";
import { INTERVAL_ONLY_FALLBACK_STATUS } from "../../../../utils/risk8/computeOneRow8";

const engineResult = computeKnownMeasurementRisk8({
  tolerance: {
    singleSided: {
      direction: "low",
      limit: 9,
      measurement: "known",
      unit: "V",
    },
  },
  nominal: 10,
  riskAverage: 10,
  expandedUncertaintyNative: 0.25,
  tur: 4,
  assumedReop: 0.95,
  requiredReop: 0.9,
  reqPFA: 0.02,
  initialGB: 1,
  originalInterval: 12,
});

const results = {
  ...toKnownMeasurementSummary(engineResult),
  nativeUnit: "V",
  nominalValue: 10,
  LLow: 9,
  LUp: undefined,
  riskAverage: 10,
  expandedUncertainty: 0.25,
  tar: 10,
  tmdeToleranceSpan: 0.2,
  gbInputs: {
    reqPFA: 0.02,
    measRelTarget: 0.9,
    measrelCalcAssumed: 0.95,
    calibrationInt: 12,
    initialGB: 1,
    safeRes: 0,
  },
  risk8: {
    meta: engineResult.meta,
    input: engineResult.input,
    out: engineResult.out,
    diagnostics: engineResult.diagnostics,
  },
};

describe("Risk 8.0 breakdown modal", () => {
  test("uses the Risk 8 Type 2 calculation chain for asymmetric PFA", () => {
    const asymmetricEngine = computeKnownAsymmetricRisk8({
      nominal: 20,
      riskAverage: 20,
      lowerLimit: 19,
      upperLimit: 25,
      expandedUncertaintyNative: 1.13159879,
      tur: 2.65,
      assumedReop: 0.85,
      requiredReop: 0.85,
      turNeeded: 4,
      reqPFA: 0.02,
      initialGB: 1,
      originalInterval: 12,
      resolution: 0.01,
    });
    const asymmetricResults = {
      ...toKnownMeasurementSummary(asymmetricEngine),
      nativeUnit: "V",
      nominalValue: 20,
      LLow: 19,
      LUp: 25,
      riskAverage: 20,
      expandedUncertainty: 1.13159879,
      tar: 3,
      tmdeToleranceSpan: 2,
      gbInputs: { reqPFA: 0.02, measRelTarget: 0.85 },
      risk8: {
        meta: asymmetricEngine.meta,
        input: asymmetricEngine.input,
        out: asymmetricEngine.out,
        diagnostics: asymmetricEngine.diagnostics,
      },
    };

    render(
      <RiskBreakdownModal
        isOpen
        onClose={vi.fn()}
        modalType="pfa"
        data={{ results: asymmetricResults, inputs: {} }}
      />,
    );

    expect(
      screen.getByText("Method: two-sided asymmetric measurement known."),
    ).toBeInTheDocument();
    expect(screen.getByText("Normalized Two-Sided Model")).toBeInTheDocument();
    expect(
      screen.getByText("Core risk: decision probabilities"),
    ).toBeInTheDocument();
  });

  test("uses the Risk 8 calculation details for single-sided PFA", () => {
    render(
      <RiskBreakdownModal
        isOpen
        onClose={vi.fn()}
        modalType="pfa"
        data={{ results, inputs: {} }}
      />,
    );

    expect(
      screen.getByText("Probability of False Accept Breakdown"),
    ).toBeInTheDocument();
    expect(screen.getByTestId("risk8-breakdown")).toBeInTheDocument();
    expect(
      screen.getByText("Method: single-sided measurement known."),
    ).toBeInTheDocument();
    expect(screen.getByText("Normalized Single-Sided Model")).toBeInTheDocument();
    expect(
      screen.getByText("Core risk: normalized calibration uncertainty"),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Core risk: recover the UUT population spread"),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Core risk: classify the probability regions"),
    ).toBeInTheDocument();
    expect(screen.queryByText(/bivariate-normal integrals/i)).not.toBeInTheDocument();
  });

  test("explains that TAR is upstream rather than a Risk 8 output", () => {
    render(
      <RiskBreakdownModal
        isOpen
        onClose={vi.fn()}
        modalType="tar"
        data={{ results, inputs: {} }}
      />,
    );

    expect(
      screen.getByText(/TAR compares specification widths.*Risk probabilities use TUR/i),
    ).toBeInTheDocument();
  });

  test("shows the substituted exponential interval equation", () => {
    render(
      <RiskBreakdownModal
        isOpen
        onClose={vi.fn()}
        modalType="gbcalint"
        data={{ results, inputs: {} }}
      />,
    );

    expect(
      screen.getByText("Exponential interval calculation"),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/Decay acts on excess reliability above 50%/i),
    ).toBeInTheDocument();
  });

  test("renders every workbook risk and mitigation metric breakdown", () => {
    const metricExpectations = {
      tur: "Test Uncertainty Ratio",
      tar: "Test Accuracy Ratio",
      pfa: "Probability of False Accept",
      pfr: "Probability of False Reject",
      observedreop: "Observed Reliability at Test-Point TUR",
      maxreop: "Maximum Achievable Reliability",
      truereop: "True UUT Reliability",
      gbmult: "Guardband Multiplier",
      gblow: "Lower Guardband Limit",
      gbhigh: "Upper Guardband Limit",
      gbpfa: "PFA with Guardbanding",
      gbpfr: "PFR with Guardbanding",
      gbcalint: "Calibration Interval with Guardbanding",
      gbmeasrel: "Targeted Reliability with Guardbanding",
      nogbpfa: "PFA without Guardbanding",
      nogbpfr: "PFR without Guardbanding",
      calint: "Calibration Interval without Guardbanding",
      measrel: "Measurement Reliability without Guardbanding",
    };

    Object.entries(metricExpectations).forEach(([modalType, expectedText]) => {
      const { unmount } = render(
        <RiskBreakdownModal
          isOpen
          onClose={vi.fn()}
          modalType={modalType}
          data={{ results, inputs: {} }}
        />,
      );

      expect(screen.getAllByText(expectedText).length).toBeGreaterThan(0);
      expect(screen.getByTestId("risk8-breakdown")).toBeInTheDocument();
      unmount();
    });
  });

  test("uses Risk 8 details for symmetric guardband PFA without legacy fields", () => {
    const symmetricEngine = computeKnownTwoSidedRisk8({
      nominal: 25,
      riskAverage: 25,
      lowerLimit: 24.8,
      upperLimit: 25.2,
      expandedUncertaintyNative: 0.063255766,
      tur: 3.16,
      assumedReop: 0.85,
      requiredReop: 0.85,
      turNeeded: 4,
      reqPFA: 0.02,
      initialGB: 1,
      originalInterval: 12,
      resolution: 0.001,
    });
    const symmetricResults = {
      ...toKnownMeasurementSummary(symmetricEngine),
      nativeUnit: "in",
      nominalValue: 25,
      LLow: 24.8,
      LUp: 25.2,
      riskAverage: 25,
      expandedUncertainty: 0.063255766,
      gbInputs: {
        reqPFA: 0.02,
        measRelTarget: 0.85,
        calibrationInt: 12,
      },
      gbResults: {
        GBPFA: toKnownMeasurementSummary(symmetricEngine).gbPfa,
      },
      risk8: {
        meta: symmetricEngine.meta,
        input: symmetricEngine.input,
        out: symmetricEngine.out,
        diagnostics: symmetricEngine.diagnostics,
      },
    };

    render(
      <RiskBreakdownModal
        isOpen
        onClose={vi.fn()}
        modalType="gbpfa"
        data={{ results: symmetricResults, inputs: {} }}
      />,
    );

    expect(
      screen.getByText("Method: two-sided symmetric measurement known."),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Recommended guardband: decision probabilities"),
    ).toBeInTheDocument();
  });

  test("older saved guardband results fall back safely when intermediates are absent", () => {
    const legacyResults = {
      nativeUnit: "V",
      gbPfa: 2,
      gbPfr: 3.21,
      gbResults: { GBPFA: 2, GBPFR: 3.21 },
    };

    const { unmount } = render(
      <RiskBreakdownModal
        isOpen
        onClose={vi.fn()}
        modalType="gbpfa"
        data={{ results: legacyResults, inputs: {} }}
      />,
    );
    expect(screen.getByText(/Detailed legacy bivariate intermediates were not stored/i)).toBeInTheDocument();
    expect(screen.getByText(/PFA with guardbanding: 2.0000%/i)).toBeInTheDocument();
    unmount();

    render(
      <RiskBreakdownModal
        isOpen
        onClose={vi.fn()}
        modalType="gbpfr"
        data={{ results: legacyResults, inputs: {} }}
      />,
    );
    expect(screen.getByText(/PFR with guardbanding: 3.2100%/i)).toBeInTheDocument();
  });
});

test.each(["tur", "tar"])("%s breakdown keeps nominal geometry separate from UUT bias", (modalType) => {
  render(<RiskBreakdownModal isOpen onClose={vi.fn()} modalType={modalType}
    data={{ results: { ...results, measurementAverage: 10.4, riskAverage: 10.4 }, inputs: {} }} />);
  const distance = screen.getByText("Distance from nominal to active limit");
  expect(distance.nextElementSibling).toHaveTextContent("1.00000 V");
  const equations = Array.from(document.querySelectorAll('annotation[encoding="application/x-tex"]'), node => node.textContent).join("\n");
  expect(equations).toContain("d=|N-L|");
  expect(equations).not.toContain("d=|x-L|");
});

const texSource = () => Array.from(
  document.querySelectorAll('annotation[encoding="application/x-tex"]'), node => node.textContent).join("\n");

function renderFlowmeter(modalType, { upperLimit = 160.4, expandedUncertaintyNative = 0.31121426750953196, resolution }) {
  const engine = computeKnownTwoSidedRisk8({
    nominal: 160, riskAverage: 160, lowerLimit: 159.6, upperLimit, expandedUncertaintyNative,
    tur: (upperLimit - 159.6) / 2 / expandedUncertaintyNative,
    assumedReop: .85, requiredReop: .85, turNeeded: 4, reqPFA: .02, originalInterval: 18, resolution,
  });
  render(<RiskBreakdownModal isOpen onClose={vi.fn()} modalType={modalType}
    data={{ results: { ...toKnownMeasurementSummary(engine), risk8: engine,
      nominalValue: 160, LLow: 159.6, LUp: upperLimit, nativeUnit: "gpm",
      gbInputs: { reqPFA: .02, measRelTarget: .85, safeRes: resolution } }, inputs: {} }} />);
  return engine;
}

test("rounded flowmeter GB is identified as the final width, not the continuous optimum", () => {
  const engine = renderFlowmeter("gbmult", { resolution: .001 });
  expect(engine.out.gbMult).toBeCloseTo(.9725, 10);
  expect(screen.getByText(/reported multiplier is the final rounded width ratio/i)).toBeInTheDocument();
  expect(screen.queryByText("Interval-only solution used")).toBeNull();
  const equations = texSource();
  expect(equations).toContain("g_{continuous}");
  expect(equations).toContain("g_{final}=\\mathbf{0.9725000}");
  expect(equations).toContain("Q(PFA(g,R_g))");
  expect(equations).not.toContain("g^*=\\mathbf{0.9725000}");
});

test("asymmetric guardband limits are derived from the nominal, not the middle of the tolerance", () => {
  const { out } = renderFlowmeter("gblow", { upperLimit: 160.8, expandedUncertaintyNative: .4, resolution: .001 });
  expect([out.physGbLower, out.physGbUpper]).toEqual([159.624, 160.753]);
  expect(texSource()).toContain("GB_L=\\operatorname{roundUp}_{res}\\left(N-g_{continuous}(N-L)\\right)=\\mathbf{159.6240}");
});

// Rounded to 0.1 gpm the guardband earns 4.42 months; Interval-only earns 11.28.
test.each(["gblow", "gbhigh", "gbmult", "gbpfa", "gbpfr", "gbcalint", "gbmeasrel"])(
  "%s explains when V8.02 uses the Interval-only solution", (modalType) => {
    renderFlowmeter(modalType, { resolution: .1 });
    expect(screen.getByText("Interval-only solution used")).toBeInTheDocument();
    expect(screen.getByText(/would not lengthen the calibration interval/)).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/after applying the guardband|recommended guardbanded acceptance limits|needed with guardbanding|risk target with guardbanding/);
    const equations = texSource();
    expect(equations).toContain("I_{int}=\\mathbf{11.27661}");
    expect(equations).not.toContain("g_{continuous}");
    expect(equations).not.toContain("GB_{final}");
    expect(equations).not.toContain("roundUp");
  });

test("a single-sided guardband explains the Interval-only solution too", () => {
  const risk8 = { ...engineResult, out: { ...engineResult.out, statusMit: INTERVAL_ONLY_FALLBACK_STATUS } };
  render(<RiskBreakdownModal isOpen onClose={vi.fn()} modalType="gblow"
    data={{ results: { ...toKnownMeasurementSummary(engineResult), risk8, nominalValue: 10, LLow: 9, nativeUnit: "V", gbInputs: {} }, inputs: {} }} />);
  expect(screen.getByText("Interval-only solution used")).toBeInTheDocument();
  expect(texSource()).toContain("GB=N-g_0(N-L)");
});
