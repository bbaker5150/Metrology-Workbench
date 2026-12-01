import React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import BuilderUnitSelect from "./BuilderUnitSelect";
import { SessionUnitsProvider } from "../../../context/SessionUnitsContext";

describe("builder unit menu", () => {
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
    fireEvent.click(screen.getByRole("button", {name:"Custom / compound…"}));
    fireEvent.change(screen.getByLabelText("Unit expression"), {target:{value:"ft/s^2*(lb/lbf)"}});
    fireEvent.click(screen.getByRole("button", {name:"Use unit"}));
    expect(screen.getByRole("button", {name:"Unit base unit"})).toHaveTextContent("ft/s^2*(lb/lbf)");
    expect(screen.queryByRole("button", {name:"Unit prefix"})).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", {name:"Unit base unit"}));
    expect(screen.getByRole("option", {name:/ft\/s\^2\*\(lb\/lbf\)/})).toBeInTheDocument();
  });
});
