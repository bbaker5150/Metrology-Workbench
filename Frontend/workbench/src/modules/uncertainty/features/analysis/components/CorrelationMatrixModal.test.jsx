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
  expect(screen.getByRole("button", {name:"Back to input correlations"})).toHaveClass("correlation-modal-icon-button");
  expect(screen.getByRole("button", {name:"Back to input correlations"})).not.toHaveTextContent("Back");
  fireEvent.change(screen.getByRole("spinbutton", {name:"Third source and First source source correlation"}), {target:{value:"0.5"}});
  expect(screen.getByLabelText("Calculated input correlation")).toHaveTextContent("ρ = 0.300000");
  fireEvent.click(screen.getByRole("button", {name:"Back to input correlations"}));
  const sourceButton = screen.getByRole("button", {name:"Source correlations for Weight and Length"});
  expect(sourceButton).toHaveClass("correlation-modal-icon-button");
  expect(sourceButton).not.toHaveTextContent("Sources");
  expect(screen.getByRole("spinbutton", {name:"Correlation between Weight and Length"})).toHaveValue(.3);
  fireEvent.click(screen.getByRole("button", {name:"Apply correlations"}));
  expect(onSave).toHaveBeenCalledWith({"a|b":0.3}, {"a|b":{"one|three":0.5}});
});

it("keeps invalid source correlations visible and prevents applying them", () => {
  const onSave = vi.fn();
  render(<CorrelationMatrixModal isOpen onClose={() => {}} onSave={onSave} components={components}
    sourceGroups={[
      {id:"a",label:"Length",standardUncertainty:5,sources:[{id:"one",label:"First source",uncertainty:3},{id:"two",label:"Second source",uncertainty:4}]},
      {id:"b",label:"Weight",standardUncertainty:2,sources:[{id:"three",label:"Third source",uncertainty:2}]},
    ]} />);
  fireEvent.click(screen.getByRole("button", {name:"Source correlations for Weight and Length"}));
  fireEvent.change(screen.getByRole("spinbutton", {name:"Third source and First source source correlation"}), {target:{value:"0.8"}});
  fireEvent.change(screen.getByRole("spinbutton", {name:"Third source and Second source source correlation"}), {target:{value:"0.8"}});
  expect(screen.getByRole("alert")).toHaveTextContent(/correlation/i);
  expect(screen.getByLabelText("Calculated input correlation")).toHaveTextContent("ρ = —");
  fireEvent.click(screen.getByRole("button", {name:"Apply correlations"}));
  expect(onSave).not.toHaveBeenCalled();
});

it.each([640, 440])("keeps source navigation inside a %ipx viewport", width => {
  const previousWidth = window.innerWidth;
  Object.defineProperty(window, "innerWidth", {configurable:true,value:width});
  try {
    render(<CorrelationMatrixModal isOpen onClose={() => {}} onSave={() => {}} components={components}
      sourceGroups={[
        {id:"a",label:"Length",standardUncertainty:3,sources:[{id:"one",label:"First source",uncertainty:3}]},
        {id:"b",label:"Weight",standardUncertainty:2,sources:[{id:"two",label:"Second source",uncertainty:2}]},
      ]} />);
    const dialog = screen.getByRole("dialog", {name:"Input correlation matrix"});
    const insideViewport = () => {
      const left = Number.parseFloat(dialog.style.left);
      const visibleWidth = Math.min(Number.parseFloat(dialog.style.width), width * .95);
      expect(left).toBeGreaterThanOrEqual(0);
      expect(left + visibleWidth).toBeLessThanOrEqual(width);
    };
    insideViewport();
    fireEvent.click(screen.getByRole("button", {name:"Source correlations for Weight and Length"}));
    insideViewport();
    fireEvent.change(screen.getByRole("spinbutton", {name:"Second source and First source source correlation"}), {target:{value:"0.5"}});
    expect(screen.getByLabelText("Calculated input correlation")).toHaveTextContent("ρ = 0.500000");
    expect(screen.getByRole("button", {name:"Close input correlations"})).toBeVisible();
    fireEvent.click(screen.getByRole("button", {name:"Back to input correlations"}));
    insideViewport();
  } finally { Object.defineProperty(window,"innerWidth",{configurable:true,value:previousWidth}); }
});
