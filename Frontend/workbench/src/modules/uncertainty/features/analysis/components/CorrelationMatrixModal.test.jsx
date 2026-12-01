import React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import CorrelationMatrixModal from "./CorrelationMatrixModal";

const components = [
  { id: "a", label: "Length", signedContribution: 1 },
  { id: "b", label: "Weight", signedContribution: 2 },
];
const sourceGroups = [
  {id:"a",label:"Length",standardUncertainty:5,sources:[{id:"one",label:"First source",uncertainty:3},{id:"two",label:"Second source",uncertainty:4}]},
  {id:"b",label:"Weight",standardUncertainty:2,sources:[{id:"three",label:"Third source",uncertainty:2}]},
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
    expect(screen.queryByText(/opposed.*independent.*correlated/)).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Reset all correlations" }));
    expect(onSave).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByRole("dialog", { name: "Input correlation matrix" })).toBeInTheDocument();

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

it("retains source navigation and edits through fresh calculation props, but initializes a new point", () => {
  const onSave = vi.fn();
  const props = () => ({ isOpen:true, editorKey:"point-1", onClose:vi.fn(), onSave,
    components:components.map(component=>({...component})), correlations:{}, sourceCorrelations:{},
    sourceGroups:sourceGroups.map(group=>({...group,sources:group.sources.map(source=>({...source}))})),
  });
  const {rerender} = render(<CorrelationMatrixModal {...props()} />);
  fireEvent.click(screen.getByRole("button", {name:"Source correlations for Weight and Length"}));
  const inputName = "Third source and First source source correlation";
  fireEvent.change(screen.getByRole("spinbutton", {name:inputName}), {target:{value:"-0.5"}});
  for(let index=0;index<5;index++) {
    rerender(<CorrelationMatrixModal {...props()} />);
    expect(screen.getByRole("spinbutton", {name:inputName})).toHaveValue(-.5);
    expect(screen.getByLabelText("Calculated input correlation")).toHaveTextContent("ρ = -0.300000");
  }
  fireEvent.click(screen.getByRole("button", {name:"Apply correlations"}));
  expect(onSave).toHaveBeenLastCalledWith({"a|b":-.3},{"a|b":{"one|three":-.5}});
  rerender(<CorrelationMatrixModal {...props()} editorKey="point-2" correlations={{"a|b":.25}} />);
  expect(screen.queryByRole("button", {name:"Back to input correlations"})).not.toBeInTheDocument();
  expect(screen.getByRole("spinbutton", {name:"Correlation between Weight and Length"})).toHaveValue(.25);
});

it("resets both correlation levels in place and persists only when applied", () => {
  const onSave=vi.fn(), onClose=vi.fn();
  render(<CorrelationMatrixModal isOpen components={components} sourceGroups={sourceGroups} onSave={onSave} onClose={onClose}
    correlations={{"a|b":.3}} sourceCorrelations={{"a|b":{"one|three":.5}}} />);
  fireEvent.click(screen.getByRole("button", {name:"Source correlations for Weight and Length"}));
  fireEvent.click(screen.getByRole("button", {name:"Reset all correlations"}));
  expect(onSave).not.toHaveBeenCalled();expect(onClose).not.toHaveBeenCalled();
  expect(screen.getByRole("button", {name:"Back to input correlations"})).toBeInTheDocument();
  expect(screen.getByLabelText("Calculated input correlation")).toHaveTextContent("ρ = 0.00000");
  expect(screen.getByRole("spinbutton", {name:"Third source and First source source correlation"})).toHaveValue(0);
  fireEvent.click(screen.getByRole("button", {name:"Apply correlations"}));
  expect(onSave).toHaveBeenCalledWith({},{});
});

it("allows negative coefficients without coercing an unfinished numeric draft, and rejects out-of-range values", () => {
  const onSave=vi.fn();
  render(<CorrelationMatrixModal isOpen components={components} onSave={onSave} onClose={vi.fn()} />);
  const input=screen.getByRole("spinbutton", {name:"Correlation between Weight and Length"});
  fireEvent.change(input,{target:{value:""}});
  expect(input).toHaveValue(null);
  fireEvent.change(input,{target:{value:"-1"}});
  fireEvent.click(screen.getByRole("button", {name:"Apply correlations"}));
  expect(onSave).toHaveBeenLastCalledWith({"a|b":-1},{});
  onSave.mockClear();
  fireEvent.change(input,{target:{value:"-1.2"}});
  expect(input).toHaveValue(-1.2);expect(input).toHaveAttribute("aria-invalid","true");
  fireEvent.click(screen.getByRole("button", {name:"Apply correlations"}));
  expect(onSave).not.toHaveBeenCalled();expect(screen.getByRole("alert")).toHaveTextContent("between -1 and +1");
});

it("replaces a typed aggregate draft with the source-derived value after drilling down", () => {
  render(<CorrelationMatrixModal isOpen components={components} sourceGroups={sourceGroups} onSave={vi.fn()} onClose={vi.fn()} />);
  fireEvent.change(screen.getByRole("spinbutton", {name:"Correlation between Weight and Length"}),{target:{value:"0.5"}});
  fireEvent.click(screen.getByRole("button", {name:"Source correlations for Weight and Length"}));
  fireEvent.change(screen.getByRole("spinbutton", {name:"Third source and First source source correlation"}),{target:{value:"-1"}});
  fireEvent.click(screen.getByRole("button", {name:"Back to input correlations"}));
  expect(screen.getByRole("spinbutton", {name:"Correlation between Weight and Length"})).toHaveValue(-.6);
});
