import { renderHook, waitFor } from "@testing-library/react";
import { it, expect, vi } from "vitest";
import { useUncertaintyCalculation } from "./useUncertaintyCalculation";
import { computeUncertaintyForPoint } from "../../../utils/riskCompute";

const manual = [
  { id: "a", variableType: "X", nominal: 10, value_native: 3, unit_native: "V" },
  { id: "b", variableType: "X", nominal: 10, value_native: 4, unit_native: "V" },
  { id: "c", variableType: "Y", nominal: 5, value_native: 2, unit_native: "V" },
].map(component => ({ ...component, name: component.id, type: "B", distribution: "1", dof: Infinity }));
const session = { uncReq: { uncertaintyConfidence: 95 }, tmdes: [] };
const emptySources = [], tolerance = {}, save = vi.fn();
const makePoint = (rho, method = "equation") => ({
  id: "sources", measurementType: "derived", equationString: "x-y", variableMappings: { x: "X", y: "Y" },
  variableNominals: { x: { value: 10, unit: "V" }, y: { value: 5, unit: "V" } },
  testPointInfo: { parameter: { value: 5, unit: "V" } }, components: manual,
  budgetPropagationMethod: method, monteCarloTrials: 10000,
  sourceCorrelations: { "X|Y": { "a|c": rho } },
});

it("propagates source covariance through Taylor and the sidebar, and updates after edits", async () => {
  const { result, rerender } = renderHook(({ point }) => useUncertaintyCalculation(point, session, emptySources,
    tolerance, point.testPointInfo.parameter, manual, save), { initialProps: { point: makePoint(.5) } });
  // u_x=5, u_y=2, rho_xy=.5*3*2/(5*2)=.3; x-y => variance 25+4-6=23.
  await waitFor(() => expect(result.current.calcResults?.combined_uncertainty_absolute_base).toBeCloseTo(Math.sqrt(23), 9));
  expect(computeUncertaintyForPoint(makePoint(.5), session)?.combined_uncertainty_absolute_base).toBeCloseTo(Math.sqrt(23), 9);
  rerender({ point: makePoint(-.5) });
  await waitFor(() => expect(result.current.calcResults?.combined_uncertainty_absolute_base).toBeCloseTo(Math.sqrt(35), 9));
});

it("uses the calculated input coefficient in Monte Carlo and sidebar sampling", async () => {
  const point = makePoint(.5, "montecarlo");
  const { result } = renderHook(() => useUncertaintyCalculation(point, session, emptySources,
    tolerance, point.testPointInfo.parameter, manual, save));
  await waitFor(() => expect(result.current.calcResults?.combined_uncertainty_absolute_base).toBeGreaterThan(0));
  expect(result.current.calcResults.monteCarlo.correlationMatrix).toEqual([[1, .3], [.3, 1]]);
  // The production engine intentionally samples afresh. Share the persisted
  // hash-matched run, just as the point/sidebar do after saving the calculation.
  const saved = save.mock.calls.at(-1)[0];
  const sidebar = computeUncertaintyForPoint({ ...point, ...saved }, session);
  expect(sidebar.combined_uncertainty_absolute_base).toBe(result.current.calcResults.combined_uncertainty_absolute_base);
});
