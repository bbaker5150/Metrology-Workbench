import React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import BuilderUnitSelect from "./BuilderUnitSelect";
import { SessionUnitsProvider } from "../../../context/SessionUnitsContext";

describe("builder unit menu", () => {
  it("shows the labeled SI prefix multiplier and changes the selected scale", () => {
    const onChange = vi.fn();
    render(<BuilderUnitSelect value="V" onChange={onChange} controlLabels options={[{ value: "V", label: "V" }]} />);
    expect(screen.getByText("Unit")).toBeInTheDocument();
    expect(screen.getByText("Prefix")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Unit prefix" }));
    const milli = screen.getByRole("option", { name: /^Milli m 10/ });
    expect(milli.querySelector('sup')).toHaveTextContent('-3');
    fireEvent.click(milli);
    expect(onChange).toHaveBeenCalledWith('mV');
  });
  it("focuses search immediately on opening and preserves keyboard selection", () => {
    const onChange = vi.fn();
    render(<BuilderUnitSelect value="V" onChange={onChange}
      options={[{ value: "V", label: "V" }, { value: "A", label: "A" }]} />);
    fireEvent.click(screen.getByRole("button", { name: "Unit base unit" }));
    const search = screen.getByPlaceholderText("Search units...");
    expect(search).toHaveFocus();
    fireEvent.change(search, { target: { value: "A" } });
    expect(search).toHaveFocus();
    fireEvent.keyDown(search, { key: "Enter" });
    expect(onChange).toHaveBeenCalledWith("A");
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Unit base unit" })).toHaveFocus();
  });
  it("creates a compound unit in the current session and reuses it without an unsupported prefix picker", () => {
    function Harness() {
      const [units, setUnits] = React.useState([]), [value, setValue] = React.useState("V");
      return <SessionUnitsProvider units={units} onChange={setUnits}><BuilderUnitSelect value={value} onChange={setValue} options={[{value:"V",label:"V"}]} /></SessionUnitsProvider>;
    }
    render(<Harness />);
    fireEvent.click(screen.getByRole("button", {name:"Unit base unit"}));
    fireEvent.click(screen.getByRole("button", {name:"Custom"}));
    fireEvent.click(screen.getByRole("button", {name:"Edit as text"}));
    fireEvent.change(screen.getByLabelText("Unit expression"), {target:{value:"ft/s^2*(lb/lbf)"}});
    fireEvent.click(screen.getByRole("button", {name:"Use unit"}));
    expect(screen.getByRole("button", {name:"Unit base unit"})).toHaveTextContent("ft/s^2*(lb/lbf)");
    expect(screen.queryByRole("button", {name:"Unit prefix"})).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", {name:"Unit base unit"}));
    expect(screen.getByRole("option", {name:/ft\/s\^2\*\(lb\/lbf\)/})).toBeInTheDocument();
  });
});
