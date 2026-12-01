import React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import CorrelationMatrixModal from "./CorrelationMatrixModal";

const components = [
  { id: "a", label: "Length", signedContribution: 1 },
  { id: "b", label: "Weight", signedContribution: 2 },
];

describe("CorrelationMatrixModal", () => {
  it("keeps the matrix primary and uses compact icon-only actions", () => {
    const onSave = vi.fn();
    const onClose = vi.fn();
    render(
      <CorrelationMatrixModal
        isOpen
        components={components}
        correlations={{}}
        onSave={onSave}
        onClose={onClose}
      />,
    );

    expect(screen.getByRole("dialog", { name: "Input correlation matrix" }))
      .toBeInTheDocument();
    expect(screen.queryByRole("heading")).not.toBeInTheDocument();
    expect(screen.queryByText("Reset")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Reset all correlations" }));
    expect(onSave).toHaveBeenCalledWith({}, {});

    fireEvent.change(screen.getByRole("spinbutton"), { target: { value: "0.5" } });
    fireEvent.click(screen.getByRole("button", { name: "Apply correlations" }));
    expect(onSave).toHaveBeenLastCalledWith({ "a|b": 0.5 }, {});

    fireEvent.click(screen.getByRole("button", { name: "Close input correlations" }));
    expect(onClose).toHaveBeenCalledOnce();
  });
});

it("opens source pairs and saves their weighted coefficient with the source model", () => {
  const onSave = vi.fn();
  render(<CorrelationMatrixModal isOpen onClose={() => {}} onSave={onSave} components={components}
    sourceGroups={[
      {id:"a",label:"Length",standardUncertainty:5,sources:[{id:"one",label:"First source",uncertainty:3},{id:"two",label:"Second source",uncertainty:4}]},
      {id:"b",label:"Weight",standardUncertainty:2,sources:[{id:"three",label:"Third source",uncertainty:2}]},
    ]} />);
  fireEvent.click(screen.getByRole("button", {name:"Source correlations for Weight and Length"}));
  fireEvent.change(screen.getByRole("spinbutton", {name:"Third source and First source source correlation"}), {target:{value:"0.5"}});
  expect(screen.getByText("Calculated input correlation: 0.300000")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", {name:"Apply correlations"}));
  expect(onSave).toHaveBeenCalledWith({"a|b":0.3}, {"a|b":{"one|three":0.5}});
});
