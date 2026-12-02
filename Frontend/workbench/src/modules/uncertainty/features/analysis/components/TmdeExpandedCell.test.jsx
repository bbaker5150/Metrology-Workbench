import { createDynamicDefinition } from "../../../utils/dynamicBudgetComponents";
import React, { useState } from "react";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { InstrumentUncertaintyRow, InlineToleranceCell, applyToleranceCaseChange, getTmdeAccuracyReadiness } from "./UncertaintyPanel";

it.each([
  ["Shift", {shiftKey:true}], ["Ctrl", {ctrlKey:true}], ["Meta", {metaKey:true}], ["Alt", {altKey:true}],
  ["IME composition", {isComposing:true}], ["IME keyCode 229", {keyCode:229}], ["already handled", {handled:true}],
])("does not dismiss or commit a tolerance field on %s Enter", (_label, flags) => {
  const save=vi.fn(), editing=vi.fn();
  const {container}=render(<div onKeyDownCapture={event=>{if(flags.handled)event.preventDefault();}}>
    <InlineToleranceCell editable openRequested activeRange={{unit:"V"}}
      tolerance={{reading:{high:1,low:-1,unit:"%",symmetric:true}}} onCommit={save} onEditingChange={editing}/>
  </div>);
  const input=container.querySelector('.inline-tolerance-input');
  input.focus();fireEvent.change(input,{target:{value:"2"}});save.mockClear();editing.mockClear();
  fireEvent.keyDown(input,{key:"Enter",...flags});
  expect(input).toHaveFocus();
  expect(container.querySelector('.inline-tolerance-editor')).toBeInTheDocument();
  expect(save).not.toHaveBeenCalled();expect(editing).not.toHaveBeenCalled();
});

it("commits ordinary Enter without dismissing the expanded instrument tolerance", () => {
  let saved;
  function Harness(){
    const [source,setSource]=useState({id:"first",name:"Primary",kind:"parametric",tolerance:{reading:{high:1,low:-1,unit:"%",symmetric:true}}});
    saved=source;
    return <table><tbody>
      <InstrumentUncertaintyRow source={source} activeRange={{unit:"V"}} onChange={setSource}/>
      <InstrumentUncertaintyRow source={{id:"other",name:"Other range",kind:"parametric",tolerance:{}}} activeRange={{unit:"V"}} onChange={()=>{}}/>
    </tbody></table>;
  }
  const {container}=render(<Harness/>);
  const first=container.querySelector('[data-uncertainty-source-id="first"]');
  fireEvent.click(first.querySelector('.cell-tolerance button'));
  const input=first.querySelector('.inline-tolerance-input');
  input.focus();fireEvent.change(input,{target:{value:"2"}});
  expect(fireEvent.keyDown(input,{key:"Enter"})).toBe(false);
  expect(Number(saved.tolerance.reading.high)).toBe(2);
  expect(first.querySelector('.inline-tolerance-editor')).toBeInTheDocument();
  expect(input).not.toHaveFocus();
  expect(container.querySelectorAll('[data-range-id]')).toHaveLength(2);
});

it('commits a source name on Enter without opening another editor or bubbling to the host',()=>{
  const change=vi.fn(), host=vi.fn();
  const {container}=render(<div onKeyDown={host}><table><tbody><InstrumentUncertaintyRow
    source={{id:'source',name:'Thermal',kind:'parametric',tolerance:{}}} activeRange={{unit:'V'}} onChange={change}/>
  </tbody></table></div>);
  fireEvent.click(screen.getByRole('button',{name:'Thermal',exact:true}));
  const field=screen.getByLabelText('Uncertainty name');
  fireEvent.change(field,{target:{value:'Thermal drift'}});
  fireEvent.keyDown(field,{key:'Enter'});
  expect(change).toHaveBeenCalledWith(expect.objectContaining({name:'Thermal drift'}));
  expect(screen.queryByLabelText('Uncertainty name')).not.toBeInTheDocument();
  expect(container.querySelector('.inline-tolerance-editor')).toBeNull();
  expect(host).not.toHaveBeenCalled();
});

it("immediately creates a manual independent row and tabs from its name into the editor", () => {
  let saved;
  function Harness() {
    const [source, setSource] = useState(null);
    saved = source;
    return <table><tbody><tr><td><InlineToleranceCell tolerance={{}} activeRange={{ unit: "V" }} biasRole="tmde" editable openRequested
      onCommit={() => {}} onAddSecondary={kind => setSource({ id: "source", name: "", kind, tolerance: {} })} /></td></tr>
      {source && <InstrumentUncertaintyRow selected showRowActions source={source} activeRange={{ unit: "V" }} onChange={setSource} onRemove={() => setSource(null)} />}
    </tbody></table>;
  }
  render(<Harness />);
  fireEvent.click(screen.getByRole("button", { name: "Add a secondary uncertainty" }));
  expect(saved.kind).toBe("parametric");
  fireEvent.click(screen.getByRole("button", { name: "Uncertainty", exact: true }));
  const input = screen.getByRole("textbox", { name: "Uncertainty name" });
  expect(input).toHaveFocus();
  expect(input).toHaveAttribute("placeholder", "Name");
  fireEvent.change(input, { target: { value: "Thermal Expansion" } });
  fireEvent.keyDown(input, { key: "Tab" });
  const row = screen.getByLabelText("Additional uncertainty").closest("tr");
  expect(saved.name).toBe("Thermal Expansion");
  expect(within(row).getByRole("group", { name: "Tolerance symmetry" })).toBeInTheDocument();
  expect(within(row).queryByRole("button", { name: "Bias", exact: true })).toBeNull();
  expect(within(row).getByText("N/A", { exact: true })).toBeInTheDocument();
  expect(within(row).queryByRole("button", { name: "Uncertainty settings", exact: true })).toBeNull();
  fireEvent.click(within(row).getByRole("button", { name: "Remove Thermal Expansion" }));
  expect(saved).toBeNull();
});

it("preserves equation variable values while an equation is temporarily incomplete", () => {
  let saved;
  function Harness() {
    const [tolerance, setTolerance] = useState({ tmdeUncertaintyDefinition: {
      id: "eq", kind: "equation", equation: "x*a", pointVariable: "x", variables: { x: {}, a: { value: 3 } },
      columns: [{ id: "u" }], measurementUnit: "V", outputUnit: "V", mode: "standard",
    } });
    saved = tolerance;
    return <InlineToleranceCell tolerance={tolerance} biasRole="tmde" editable openRequested
      activeRange={{ id: "r", unit: "V" }} onCommit={(type, value) => setTolerance(previous => applyToleranceCaseChange(previous, type, value))} />;
  }
  render(<Harness />);
  fireEvent.click(screen.getByRole('button',{name:'Edit uncertainty equation'}));
  fireEvent.change(screen.getByRole("textbox", { name: "Uncertainty equation" }), { target: { value: "x*a+" } });
  expect(saved.tmdeUncertaintyDefinition.variables.a.value).toBe(3);
  fireEvent.change(screen.getByRole("textbox", { name: "Uncertainty equation" }), { target: { value: "x*a+1" } });
  expect(screen.getByRole("textbox", { name: "a nominal" })).toHaveValue("3");
});

it("links an additional uncertainty only after a choice and restores its fixed values when unlinked", () => {
  let saved;
  function Harness() {
    const [source, setSource] = useState({ id: "equation-source", name: "Thermal correction", kind: "equation",
      dynamicDefinition: createDynamicDefinition("equation", { value: 5, unit: "V" }) });
    saved = source;
    return <table><tbody><InstrumentUncertaintyRow source={source} activeRange={{ unit: "V" }}
      referencePoint={{ value: 5, unit: "V" }} onChange={setSource} /></tbody></table>;
  }
  const { container } = render(<Harness />);
  fireEvent.click(within(container.querySelector(".cell-tolerance")).getByRole("button", { name: "Set tolerance" }));
  fireEvent.change(screen.getByRole("textbox", { name: "Uncertainty equation" }), { target: { value: "x + a" } });
  expect(saved.dynamicDefinition.pointVariable).toBe("");
  expect(screen.getAllByRole("button", { name: /Use measurement point for/ })).toHaveLength(2);
  for (const [symbol, name, value] of [["x", "Fixed baseline", "0"], ["a", "Correction", "2.5"]]) {
    fireEvent.change(screen.getByRole("textbox", { name: `${symbol} name` }), { target: { value: name } });
    fireEvent.change(screen.getByRole("textbox", { name: `${symbol} nominal` }), { target: { value } });
  }
  const fixedVariables = structuredClone(saved.dynamicDefinition.variables);
  fireEvent.click(screen.getByRole("button", { name: "Use measurement point for x" }));
  expect(saved.dynamicDefinition.pointVariable).toBe("x");
  expect(screen.getAllByRole("button", { name: /Use measurement point for/ })).toHaveLength(1);
  const link = screen.getByRole("button", { name: "Use measurement point for x" });
  expect(link).toHaveAttribute("aria-pressed", "true");
  expect(within(link.closest("tr")).getByText("5", { exact: true })).toBeInTheDocument();
  expect(screen.queryByRole("textbox", { name: "x nominal" })).toBeNull();
  expect(saved.dynamicDefinition.variables).toEqual(fixedVariables);
  fireEvent.click(link);
  expect(saved.dynamicDefinition.pointVariable).toBe("");
  expect(screen.getAllByRole("button", { name: /Use measurement point for/ })).toHaveLength(2);
  expect(screen.getByRole("textbox", { name: "x nominal" })).toHaveValue("0");
  expect(screen.getByRole("textbox", { name: "a nominal" })).toHaveValue("2.5");
  expect(screen.getByRole("textbox", { name: "x name" })).toHaveValue("Fixed baseline");
  expect(screen.getByRole("textbox", { name: "a name" })).toHaveValue("Correction");
  expect(saved).toMatchObject({ id: "equation-source", name: "Thermal correction",
    dynamicDefinition: { equation: "x + a", variables: fixedVariables, pointVariable: "" } });
});

it("lets a reviewer inspect an additional equation's saved link without changing it", () => {
  const save = vi.fn();
  const source = { id: "submitted-equation", name: "Thermal correction", kind: "equation",
    dynamicDefinition: { ...createDynamicDefinition("equation", { value: 5, unit: "V" }), mode: "standard",
      equation: "x * a", pointVariable: "x", variables: {
        x: { name: "Fixed baseline", value: "0" }, a: { name: "Correction", value: "2.5" },
      } } };
  render(<table><tbody><InstrumentUncertaintyRow source={source} readOnly activeRange={{ unit: "V" }}
    referencePoint={{ value: 5, unit: "V" }} onChange={save} /></tbody></table>);
  fireEvent.click(screen.getByTitle("Inspect tolerance"));
  const link = screen.getByRole("button", { name: "Use measurement point for x" });
  expect(link).toBeDisabled();
  expect(link).toHaveAttribute("aria-pressed", "true");
  expect(screen.queryByRole("button", { name: "Use measurement point for a" })).toBeNull();
  expect(within(link.closest("tr")).getByText("5", { exact: true })).toBeInTheDocument();
  expect(screen.getByRole("textbox", { name: "x name" })).toHaveAttribute("readonly");
  expect(screen.getByRole("textbox", { name: "a nominal" })).toHaveAttribute("readonly");
  fireEvent.click(link);
  fireEvent.change(screen.getByRole("textbox", { name: "a nominal" }), { target: { value: "99" } });
  expect(save).not.toHaveBeenCalled();
  expect(source.dynamicDefinition.pointVariable).toBe("x");
  expect(source.dynamicDefinition.variables.a.value).toBe("2.5");
});

it("accepts an authored tabular TMDE primary when adding its accuracy", () => {
  const definition = { kind: "table", mode: "tolerance", distribution: "1.732",
    columns: [{ id: "u" }], rows: [{ point: 10, values: { u: { value: "0.1" } } }] };
  expect(getTmdeAccuracyReadiness({ tolerances: { tmdeUncertaintyDefinition: definition } }))
    .toEqual({ ready: true, reason: null });
  expect(getTmdeAccuracyReadiness({ tolerances: { tmdeUncertaintyDefinition: { ...definition, distribution: "" } } }))
    .toEqual({ ready: false, reason: "distribution" });
});

it("shows a manual secondary's own tolerance in the overview and at a point, merging its range and qualifier cells", () => {
  const source = { id: "load", name: "Added load", kind: "parametric", tolerance: { floor: { high: 2, low: -2 } } };
  const range = { unit: "lb", tolerances: { floor: { high: 12, low: -12, unit: "lb" } } };
  const view = (point, customAnchor) => <table><tbody><InstrumentUncertaintyRow source={source}
    activeRange={range} qualifierEnabled={2} referencePoint={point}
    renderCustomAfter={anchor => anchor === customAnchor ? <td>Custom</td> : null} /></tbody></table>;
  const { container, rerender } = render(view());
  const rangeCell = () => container.querySelector(".cell-range");
  const toleranceCell = () => container.querySelector(".cell-tolerance");
  expect(rangeCell().colSpan).toBe(3);
  expect(rangeCell().nextElementSibling).toBe(toleranceCell());
  expect(toleranceCell()).toHaveTextContent("± 2 lb");
  rerender(view({ value: 5, unit: "lb" }, "qualifier2"));
  expect(toleranceCell()).toHaveTextContent("± 2 lb");
  expect(rangeCell().colSpan).toBe(3);
  expect(rangeCell().nextElementSibling).toHaveTextContent("Custom");
  rerender(view(undefined, "qualifier"));
  expect(rangeCell().colSpan).toBe(1);
  expect(rangeCell().parentElement.cells[2]).toHaveTextContent("Custom");
  expect(rangeCell().parentElement.cells[4]).toBe(toleranceCell());
});

it("shows and saves the range unit on the first floor edit and on pre-existing tolerances with a missing unit", () => {
  let saved;
  function Harness() {
    const [tolerance, setTolerance] = useState({ floor: { high: "3", low: "-3", unit: "" } });
    saved = tolerance;
    return <InlineToleranceCell tolerance={tolerance} activeRange={{ unit: "lb-ft" }} editable
      onCommit={(type, value) => setTolerance(current => applyToleranceCaseChange(current, type, value))} />;
  }
  const { container } = render(<Harness />);
  fireEvent.click(screen.getByRole("button", { name: "± 3 lbf·ft" }));
  const floor = container.querySelector('input[value="3"]');
  fireEvent.change(floor, { target: { value: "4" } });
  fireEvent.blur(floor);
  expect(saved.floor).toMatchObject({ high: "4", unit: "lb-ft" });
});

it("shows Table in overview and the evaluated specification at a measurement point", async () => {
  const source = { id: "head", name: "Head Height", kind: "table", dynamicDefinition: {
    id: "table", kind: "table", mode: "standard", measurementUnit: "V", outputUnit: "V",
    columns: [{ id: "u" }], rows: [{ point: 5, values: { u: { value: .4 } } }],
  } };
  let updated;
  const view = referencePoint => <table><tbody><InstrumentUncertaintyRow source={source}
    activeRange={{ unit: "V" }} referencePoint={referencePoint} onChange={value => { updated = value; }} onRemove={() => {}} /></tbody></table>;
  const { rerender } = render(view());
  expect(screen.getByText("Table", { exact: true })).toBeInTheDocument();
  expect(screen.getByLabelText("Additional uncertainty")).toBeInTheDocument();
  expect(screen.queryByText("(Point Dependent)")).not.toBeInTheDocument();
  rerender(view({ value: 5, unit: "V" }));
  expect(document.querySelector('.cell-tolerance')).toHaveTextContent('0.4 V');
  expect(screen.queryByText("Table", { exact: true })).toBeNull();
  fireEvent.click(screen.getByTitle("Edit distribution"));
  fireEvent.click(await screen.findByRole("option", { name: /^Rectangular k/ }));
  expect(updated.dynamicDefinition).toMatchObject({ mode: "tolerance", distribution: "1.732" });
});

it.each(["parametric", "table", "equation"])("shows the same Not Set placeholder for an empty %s source in both views", kind => {
  const source = { id: "empty", name: "Empty source", kind, tolerance: {},
    dynamicDefinition: { kind, columns: [{ id: "u" }], rows: [], equation: "", measurementUnit: "V", outputUnit: "V" } };
  const view = referencePoint => <table><tbody><InstrumentUncertaintyRow source={source} activeRange={{ unit: "V" }}
    referencePoint={referencePoint} onChange={() => {}} onRemove={() => {}} /></tbody></table>;
  const { rerender, container } = render(view());
  expect(container.querySelector(".cell-tolerance .is-empty")).toHaveTextContent("Not Set");
  rerender(view({ value: 5, unit: "V" }));
  expect(container.querySelector(".cell-tolerance .is-empty")).toHaveTextContent("Not Set");
  expect(container.querySelector(".cell-tolerance")).not.toHaveTextContent(/Enter an equation|No table entry/);
});

it.each(["table", "equation"])("uses budget editor controls and only the adjacent distribution for a %s source", async kind => {
  let saved;
  function Harness() {
    const [source, setSource] = useState({ id: "source", name: "Named source", kind,
      dynamicDefinition: createDynamicDefinition(kind, { value: 5, unit: "V" }) });
    saved = source;
    return <table><tbody><InstrumentUncertaintyRow source={source}
      activeRange={{ unit: "V" }} referencePoint={{ value: 5, unit: "V" }}
      onChange={setSource} onRemove={() => {}} onAddSecondary={() => {}} /></tbody></table>;
  }
  const { container } = render(<Harness />);
  fireEvent.click(within(container.querySelector(".cell-tolerance")).getByRole("button", { name: "Set tolerance" }));
  const editor = container.querySelector(".dynamic-budget-editor");
  expect(editor).toBeInTheDocument();
  expect(within(container.querySelector(".dynamic-symmetry-slot")).getByRole("group", { name: "Error limit symmetry" })).toBeInTheDocument();
  expect(within(editor).queryByRole("button", { name: /distribution|interpretation/i })).toBeNull();
  if (kind === "table") {
    fireEvent.change(within(editor).getByRole("textbox", { name: "Measurement point row 1" }), { target: { value: "5" } });
    fireEvent.change(within(editor).getByRole("textbox", { name: "Uncertainty row 1" }), { target: { value: "0.2" } });
    expect(editor.querySelector(".dynamic-input-table")).toBeInTheDocument();
  } else {
    const equation = within(container.querySelector('.instrument-tolerance-toolbar')).getByRole("textbox", { name: "Uncertainty equation" });
    fireEvent.change(equation, { target: { value: "x / 25" } });
    expect(editor.querySelector(".dynamic-variable-table")).toBeInTheDocument();
    fireEvent.click(within(editor).getByRole("button", { name: "Use measurement point for x" }));
  }
  expect(editor).not.toHaveTextContent("This uncertainty column was removed");
  fireEvent.click(within(container.querySelector(".cell-distribution")).getByTitle("Set distribution"));
  fireEvent.click(await screen.findByRole("option", { name: /^Rectangular k/ }));
  expect(saved.dynamicDefinition.distribution).toBe("1.732");
  expect(saved.dynamicDefinition.mode).toBe("tolerance");
  expect(container.querySelector(".cell-tolerance")).toHaveTextContent("0.2 V");
});

it.each(["table", "equation"])("tabs into the first value field of a new %s source and reopens it with one click", async kind => {
  let saved;
  function Harness() {
    const [source, setSource] = useState({id: "new-source", name: "", kind,
      dynamicDefinition: createDynamicDefinition(kind, {unit: "V"})});
    saved = source;
    return <table><tbody><InstrumentUncertaintyRow source={source} activeRange={{unit:"V"}}
      onChange={setSource} onRemove={() => {}} onAddSecondary={() => {}} /></tbody></table>;
  }
  const {container} = render(<Harness />);
  fireEvent.click(screen.getByRole("button", { name: "Uncertainty", exact: true }));
  const name = screen.getByRole("textbox", {name: "Uncertainty name"});
  fireEvent.change(name, {target:{value:"New uncertainty"}});
  fireEvent.keyDown(name, {key:"Tab"});
  const label = kind === "table" ? "Measurement point row 1" : "Uncertainty equation";
  expect(screen.getByRole("textbox", {name:label})).toHaveFocus();
  expect(saved.name).toBe("New uncertainty");
  expect(container.querySelector(".dynamic-editor-footer")).toBeNull();
  fireEvent.keyDown(document.activeElement, {key:"Escape"});
  fireEvent.click(within(container.querySelector(".cell-tolerance")).getByRole("button", {name:"Set tolerance"}));
  expect(screen.getByRole("textbox", {name:label})).toHaveFocus();
});

it("places whichever-is-greater and bias together below the tolerance terms", () => {
  const {container} = render(<InlineToleranceCell editable openRequested biasRole="tmde"
    activeRange={{unit:"V"}} tolerance={{bias:{value:0.5,unit:"V"}}} onCommit={() => {}} />);
  const footer = container.querySelector(".inline-tolerance-footer");
  expect(within(footer).getByRole("checkbox", {name:"Whichever is greater"})).toBeInTheDocument();
  expect(footer.querySelector(".instrument-bias-editor")).toBeInTheDocument();
  expect(container.querySelector(".inline-tolerance-term-group").compareDocumentPosition(footer) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
});

it.each(["table", "equation"])("commits a new %s name and focuses the editor on the first press without reopening on click", kind => {
  function Harness() {
    const [source, setSource] = useState({id: "new-source", name: "", kind,
      dynamicDefinition: createDynamicDefinition(kind, {unit: "V"})});
    return <table><tbody><InstrumentUncertaintyRow source={source} activeRange={{unit:"V"}}
      onChange={setSource} onRemove={() => {}} onAddSecondary={() => {}} /></tbody></table>;
  }
  const {container} = render(<Harness />);
  fireEvent.click(screen.getByRole("button", { name: "Uncertainty", exact: true }));
  const name = screen.getByRole("textbox", {name:"Uncertainty name"});
  fireEvent.change(name, {target:{value:"Long uncertainty name"}});
  const summary = within(container.querySelector(".cell-tolerance")).getByRole("button", {name:"Set tolerance"});
  expect(fireEvent.mouseDown(summary, {button:0})).toBe(false);
  const editor = screen.getByRole("textbox", {name:kind === "table" ? "Measurement point row 1" : "Uncertainty equation"});
  expect(editor).toHaveFocus();
  expect(container.querySelector(".instrument-source-row-name")).toHaveTextContent("Long uncertainty name");
  fireEvent.mouseUp(summary);
  fireEvent.click(summary);
  expect(editor).toHaveFocus();
  expect(screen.getByRole("textbox", {name:kind === "table" ? "Measurement point row 1" : "Uncertainty equation"})).toBe(editor);
  expect(container.querySelector(".instrument-source-row-name")).toHaveTextContent("Long uncertainty name");
});

it("changes an instrument source type without losing its name, distribution, notes or manual values", () => {
  let saved;
  function Harness() {
    const [source, setSource] = useState({ id: "switch", name: "Thermal", kind: "parametric", notes: "Keep", tolerance: {
      bandDistribution: "2.000", floor: { high: 2, low: -2, unit: "V", distribution: "2.000" }
    } });
    saved = source;
    return <table><tbody><InstrumentUncertaintyRow source={source} activeRange={{ unit: "V" }} referencePoint={{ value: 5, unit: "V" }} onChange={setSource}/></tbody></table>;
  }
  const { container } = render(<Harness/>);
  fireEvent.click(container.querySelector('.cell-tolerance button'));
  for (const [label, kind] of [["Table", "table"], ["Equation", "equation"], ["Manual", "parametric"]]) {
    fireEvent.click(screen.getByRole('button', { name: 'Change uncertainty type' }));
    fireEvent.click(screen.getByRole('button', { name: label, exact: true }));
    expect(saved.kind).toBe(kind);
    expect(saved.name).toBe('Thermal');
    expect(saved.notes).toBe('Keep');
    expect(saved.tolerance.bandDistribution).toBe('2.000');
    expect(container.querySelector('.cell-distribution')).toHaveTextContent('Normal (95.45%)');
    if (kind !== 'parametric') expect(saved.dynamicDefinition.distribution).toBe('2.000');
  }
  expect(saved.tolerance.floor.high).toBe(2);
});

it.each(["table", "equation"])("retains the active %s distribution instead of a stale manual distribution", initialKind => {
  let saved;
  function Harness() {
    const [source, setSource] = useState({ id: "distribution-switch", name: "Thermal", kind: initialKind,
      tolerance: { bandDistribution: "2.000", floor: { high: 2, unit: "V", distribution: "2.000" } },
      dynamicDefinition: { ...createDynamicDefinition(initialKind, { value: 5, unit: "V" }), distribution: "1.414" } });
    saved = source;
    return <table><tbody><InstrumentUncertaintyRow source={source} activeRange={{ unit: "V" }} referencePoint={{ value: 5, unit: "V" }} onChange={setSource}/></tbody></table>;
  }
  const { container } = render(<Harness/>);
  fireEvent.click(container.querySelector('.cell-tolerance button'));
  for (const label of ['Manual', 'Table', 'Equation', 'Manual']) {
    fireEvent.click(screen.getByRole('button', { name: 'Change uncertainty type' }));
    fireEvent.click(screen.getByRole('button', { name: label, exact: true }));
    expect(container.querySelector('.cell-distribution')).toHaveTextContent('U-Shaped');
    expect(saved.tolerance.floor.distribution).toBe('1.414');
    if (saved.kind !== 'parametric') expect(saved.dynamicDefinition.distribution).toBe('1.414');
  }
});

it.each(['table', 'equation'])('hides Bias controls for %s components even when a manual bias was saved', kind => {
  render(<InlineToleranceCell tolerance={{bias:{value:1,unit:'V'},tmdeUncertaintyDefinition:createDynamicDefinition(kind,{unit:'V'})}}
    activeRange={{unit:'V'}} biasRole="tmde" editable openRequested onCommit={()=>{}} />);
  expect(screen.queryByRole('button',{name:/bias/i})).toBeNull();
  expect(document.querySelector('.instrument-bias-editor')).toBeNull();
});
