import React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import UncertaintyPanel from "./UncertaintyPanel";
import { measurementAreaAccent } from "../../../utils/measurementAreaColors";

const renderPicker = (measurementType, color, includeArea = true) => {
  const point = {
    id: "point", measurementType, equationString: "x", variableMappings: { x: "Voltage" },
    variableNominals: { x: { value: 5, unit: "V" } },
    testPointInfo: { measurementArea: "Current Indication", parameter: { name: "Current", value: 5, unit: "A" } },
    components: [],
  };
  return <UncertaintyPanel testPointData={point}
    sessionData={{ id: "session", uuts: [], tmdes: [], testPoints: includeArea ? [point] : [],
      measurementAreaGroups: includeArea ? [
        { name: "Voltage", color: "#225d95" },
        { name: "Current Indication", color },
      ] : [], measurementAreas: [], uncReq: {} }}
    uutNominal={point.testPointInfo.parameter} tmdeTolerancesData={[]}
    onAddManualComponent={vi.fn()} onOpenRepeatability={vi.fn()}
    calcResults={{ combined_uncertainty: 0, expanded_uncertainty: 0, k_value: 2, effective_dof: Infinity,
      ...(measurementType === "derived" ? { calculatedBudgetGroups: [{ id: "Voltage", kind: "input",
        variableType: "Voltage", label: "Voltage", nominalPoint: { value: 5, unit: "V" }, components: [] }] } : {}) }} />;
};

it.each(["direct", "derived"])("keeps the %s Add To portal in the selected measurement area's color", measurementType => {
  const { rerender } = render(renderPicker(measurementType, "#21644a"));
  fireEvent.click(screen.getAllByRole("button", { name: "Add component to budget" })[0]);
  const menu = screen.getByRole("dialog", { name: "Add component to budget" });
  expect(menu.style.getPropertyValue("--budget-picker-accent")).toBe(measurementAreaAccent("#21644a"));
  // A derived input can have a different function/color. The containing
  // measurement area remains the source of the menu's selection cue.
  expect(menu.style.getPropertyValue("--budget-picker-accent")).not.toContain("#225d95");
  rerender(renderPicker(measurementType, "#924412"));
  expect(menu.style.getPropertyValue("--budget-picker-accent")).toBe(measurementAreaAccent("#924412"));
});

it("uses the normal theme accent when an older point has no resolved measurement area", () => {
  render(renderPicker("direct", undefined, false));
  fireEvent.click(screen.getByRole("button", { name: "Add component to budget" }));
  expect(screen.getByRole("dialog", { name: "Add component to budget" }).style
    .getPropertyValue("--budget-picker-accent")).toBe("var(--primary-color)");
});
