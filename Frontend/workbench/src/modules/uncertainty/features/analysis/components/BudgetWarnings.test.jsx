import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import DynamicBudgetComponentRow from "./DynamicBudgetComponentRow";
import UncertaintyBudgetTable from "./UncertaintyBudgetTable";
import UncertaintyPanel from "./UncertaintyPanel";
import { createDynamicComponent, createDynamicDefinition } from "../../../utils/dynamicBudgetComponents";

const tableRow = (rows, distribution = "1") => {
  const base = createDynamicDefinition("table", { unit: "V" });
  const columnId = base.columns[0].id;
  const definition = { ...base, mode: "standard", distribution, rows: rows.map(([point, value], index) =>
    ({ ...base.rows[0], id: `r${index}`, point, values: { [columnId]: { value } } })) };
  return render(<table><tbody><DynamicBudgetComponentRow component={createDynamicComponent(definition)}
    referencePoint={{ value: 5, unit: "V" }} onCommit={vi.fn()} /></tbody></table>);
};

it("marks a table source with no entry for this point, and leaves a blank or matching one unmarked", () => {
  const other = tableRow([[9, 0.2]]);
  expect(other.container.querySelector(".budget-pending-uncertainty")).toHaveAccessibleName(/.+/);
  other.unmount();
  const blank = tableRow([["", ""]]);
  expect(blank.container.querySelector(".budget-pending-uncertainty")).toBeNull();
  expect(blank.container).toHaveTextContent("Not Set");
  blank.unmount();
  expect(tableRow([[5, 0.2]]).container.querySelector(".budget-pending-uncertainty")).toBeNull();
});

it("shows a range warning on the budget of an unnamed equation input only", () => {
  const group = symbol => ({ id: `input_${symbol}`, kind: "input", variable: symbol, variableSymbol: symbol, variableType: "",
    label: `${symbol} Uncertainty Budget`, unit: "V", components: [], results: {} });
  const { container } = render(<UncertaintyBudgetTable components={[]} calcResults={{ calculatedBudgetGroups: [group("a"), group("b")] }}
    referencePoint={{ name: "Power", unit: "W" }} measurementType="derived" hasTmde onAddManualComponent={vi.fn()} onAddTmdeToBudget={vi.fn()}
    uncertaintyConfidence={95} rangeWarningsByGroup={{ a: [{ name: "Meter", reason: "Out of range." }] }} />);
  const warnings = container.querySelectorAll(".budget-range-warning");
  expect(warnings).toHaveLength(1);
  expect(warnings[0]).toHaveAttribute("title", "Meter: Out of range.");
});

it("marks only the picker choices whose range or error limit does not fit the measurement", () => {
  const limits = unit => ({ floor: { high: 1, low: -1, unit, symmetric: true, distribution: "1.732" } });
  const tmde = (id, unit, limitUnit) => ({ id, name: id, instrument: { functions: [{ id: "f", name: "Voltage", unit, ranges: [{ id: "r", min: 0, max: 10, unit, tolerances: limits(limitUnit) }] }] } });
  const point = { id: "p", measurementType: "direct", testPointInfo: { parameter: { name: "Voltage", value: 5, unit: "V" } }, components: [] };
  render(<UncertaintyPanel testPointData={point} uutNominal={point.testPointInfo.parameter} tmdeTolerancesData={[]} onUpdateTestPoint={vi.fn()}
    sessionData={{ id: "s", uuts: [], tmdes: [tmde("Good", "V", "mV"), tmde("Wrong range", "A", "A"), tmde("Wrong limit", "V", "A")], testPoints: [], measurementAreas: [], uncReq: {} }}
    calcResults={{ combined_uncertainty: 0, expanded_uncertainty: 0, k_value: 2, effective_dof: Infinity }} />);
  fireEvent.click(screen.getByRole("button", { name: "Add component to budget" }));
  const marked = [...document.querySelectorAll(".budget-tmde-picker-single")].filter(option => option.querySelector('[data-icon="triangle-exclamation"]'));
  expect(marked.map(option => option.textContent)).toEqual([expect.stringContaining("Wrong limit"), expect.stringContaining("Wrong range")]);
});
