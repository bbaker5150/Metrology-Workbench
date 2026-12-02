import React from "react";
import { render, screen, fireEvent, waitFor, within } from "@testing-library/react";
import { it, expect, vi } from "vitest";
import DynamicBudgetComponentRow from "./DynamicBudgetComponentRow";
import { createDynamicDefinition, createDynamicComponent } from "../../../utils/dynamicBudgetComponents";
import { getBudgetComponentsFromTolerance } from '../utils/budgetUtils';
const setup = (kind) => {
  const definition = createDynamicDefinition(kind,{unit:"V"});
  const onCommit=vi.fn();
  render(<><button>Outside</button><table><tbody><DynamicBudgetComponentRow component={createDynamicComponent(definition)} referencePoint={{value:100,unit:"V"}} onCommit={onCommit}/></tbody></table></>);
  fireEvent.click(document.querySelector('.dynamic-tolerance-cell button'));
  fireEvent.click(screen.getByRole('button', { name: 'Edit error limit distribution' }));
  fireEvent.click(screen.getByRole('option', {name:'Normal (k=1)', exact:true}));
  return {onCommit,definition};
};
it.each(['table','equation'])('inherits numeric and imported distributions from a %s instrument source', kind => {
  const definition = {...createDynamicDefinition(kind,{value:10,unit:'V'}), distribution:2.58,
    equation:'x', variables:{x:{value:.1}}, pointVariable:''};
  definition.rows[0].values = {[definition.columns[0].id]:{value:.1}};
  const [component] = getBudgetComponentsFromTolerance({name:'Meter',tmdeUncertaintyDefinition:definition},{value:10,unit:'V'});
  const onCommit=vi.fn();
  render(<table><tbody><DynamicBudgetComponentRow component={component} referencePoint={{value:10,unit:'V'}} onCommit={onCommit}/></tbody></table>);
  expect(component.distributionDivisor).toBe(2.58);
  expect(component.value_native).toBeCloseTo(.1/2.58);
  expect(screen.getByRole('button',{name:'Edit error limit distribution'})).toHaveTextContent('Normal (99%)');
  fireEvent.click(screen.getByRole('button',{name:'Edit error limit distribution'}));
  expect(screen.getByRole('button',{name:'Error limit distribution'})).toHaveTextContent('Normal (99%)');
  const imported = screen.getByRole('option', {name:'Normal (99%)', exact:true});
  expect(imported).toHaveAttribute('aria-selected', 'true');
  expect(imported).toHaveFocus();
  expect(onCommit).not.toHaveBeenCalled();
  fireEvent.click(imported);
  expect(onCommit.mock.calls.at(-1)[0].distribution).toBe('2.58');
});

it('keeps standard uncertainty explicit and restores keyboard focus after choosing a distribution', async () => {
  const definition = {...createDynamicDefinition('equation', {unit:'V'}), mode:'standard', distribution:'1', equation:'.2'};
  const onCommit = vi.fn();
  render(<table><tbody><DynamicBudgetComponentRow component={createDynamicComponent(definition)}
    referencePoint={{value:1,unit:'V'}} onCommit={onCommit} /></tbody></table>);
  fireEvent.click(screen.getByRole('button', {name:'Edit error limit distribution'}));
  const standard = screen.getByRole('option', {name:'Standard uncertainty (k=1)', exact:true});
  expect(standard).toHaveFocus();
  expect(standard).toHaveAttribute('aria-selected', 'true');
  fireEvent.keyDown(standard, {key:'Escape'});
  expect(screen.queryByRole('listbox')).toBeNull();
  const trigger = screen.getByRole('button', {name:'Error limit distribution'});
  expect(trigger).toHaveFocus();
  expect(onCommit).not.toHaveBeenCalled();
  fireEvent.keyDown(trigger, {key:'ArrowDown'});
  fireEvent.keyDown(document.activeElement, {key:'End'});
  fireEvent.keyDown(document.activeElement, {key:'Enter'});
  expect(onCommit.mock.calls.at(-1)[0]).toMatchObject({mode:'tolerance', distribution:'1.000', equation:'.2'});
  await waitFor(() => expect(screen.getByRole('button', {name:'Edit error limit distribution'})).toHaveFocus());
});
it('shows the live instrument identity for a linked table even when its definition has no name', () => {
  const definition = createDynamicDefinition('table', {unit:'V'});
  const component = {...createDynamicComponent(definition), tmdeBudgetSourceId:'meter', name:'Fluke 5790B - TMDE Error'};
  const view = row => <table><tbody><DynamicBudgetComponentRow component={row} referencePoint={{value:1,unit:'V'}} /></tbody></table>;
  const {rerender} = render(view(component));
  expect(screen.getByRole('button',{name:'Edit error source name'})).toHaveTextContent(component.name);
  rerender(view({...component,name:'Renamed meter - Thermal'}));
  expect(screen.getByRole('button',{name:'Edit error source name'})).toHaveTextContent('Renamed meter - Thermal');
});
it.each(['table', 'equation'])('keeps the uncertainty-first label on a calculated %s instrument source', kind => {
  const definition = { ...createDynamicDefinition(kind, { unit: 'V' }), name: 'Thermal drift' };
  const component = { ...createDynamicComponent(definition), sourceTmdeId: 'instance', sourceTmdeMasterId: 'meter',
    tmdeUncertaintySourceId: 'thermal', name: 'Thermal drift – Fluke 5790B' };
  const view = row => <table><tbody><DynamicBudgetComponentRow component={row} referencePoint={{value:1,unit:'V'}} /></tbody></table>;
  const { rerender } = render(view(component));
  expect(screen.getByRole('button', { name: 'Edit error source name' })).toHaveTextContent(component.name);
  rerender(view({ ...component, name: 'Thermal drift – Renamed reference' }));
  expect(screen.getByRole('button', { name: 'Edit error source name' })).toHaveTextContent('Thermal drift – Renamed reference');
});
it.each(['table', 'equation'])("keeps %s source-name editing single-line and commits with Enter", async kind => {
  const definition = createDynamicDefinition(kind, {unit:'V'});
  definition.name = 'Shared source';
  const onCommit = vi.fn();
  render(<table><tbody><DynamicBudgetComponentRow component={createDynamicComponent(definition)} referencePoint={{value:1,unit:'V'}} onCommit={onCommit}/></tbody></table>);
  fireEvent.click(screen.getByRole('button', {name:'Edit error source name'}));
  const editor=screen.getByRole('textbox', {name:'Error source name'});
  expect(editor).toHaveFocus();
  fireEvent.change(editor, {target:{value:'Renamed\nshared source'}});
  expect(editor).toHaveValue('Renamed shared source');
  fireEvent.keyDown(editor, {key:'Enter'});
  expect(onCommit.mock.calls.at(-1)[0].name).toBe('Renamed shared source');
  expect(screen.queryByRole('textbox', {name:'Error source name'})).not.toBeInTheDocument();
  await waitFor(()=>expect(screen.getByRole('button', {name:'Edit error source name'})).toHaveFocus());
});
it("starts with two columns and one row, grows with Tab, and commits on Enter",async()=>{
  const {onCommit}=setup('table');
  fireEvent.change(screen.getByLabelText('Measurement point row 1'),{target:{value:'100'}});
  const value=screen.getByLabelText('Uncertainty row 1');
  fireEvent.change(value,{target:{value:'.012'}});
  fireEvent.keyDown(value,{key:'Tab'});
  await waitFor(()=>expect(screen.getByLabelText('Measurement point row 2')).toHaveFocus());
  fireEvent.change(screen.getByLabelText('Measurement point row 2'),{target:{value:'200'}});
  fireEvent.change(screen.getByLabelText('Uncertainty row 2'),{target:{value:'.023'}});
  fireEvent.keyDown(screen.getByLabelText('Uncertainty row 2'),{key:'Enter'});
  expect(onCommit.mock.calls.at(-1)[0].rows).toHaveLength(2);
  expect(onCommit.mock.calls.at(-1)[0].rows[1].point).toBe('200');
});
it("pastes measurement and uncertainty columns while keeping one uncertainty per definition",()=>{
  const {onCommit}=setup('table');
  fireEvent.paste(screen.getByLabelText('Measurement point row 1'),{clipboardData:{getData:()=> '100\t.012\n200\t.023'}});
  expect(screen.getByLabelText('Uncertainty row 2')).toHaveValue('.023');
  expect(screen.queryByRole('button',{name:'Uncertainty column'})).not.toBeInTheDocument();
  fireEvent.keyDown(screen.getByLabelText('Measurement point row 1'),{key:'Enter'});
  expect(onCommit.mock.calls.at(-1)[0].columns).toHaveLength(1);
});
it("builds equation variables while typing with one measurement binding",()=>{
  const {onCommit}=setup('equation');
  fireEvent.change(screen.getByLabelText('Uncertainty equation'),{target:{value:'A*B+C'}});
  expect(screen.getByLabelText('Use measurement point for A')).toHaveAttribute('aria-pressed','false');
  fireEvent.click(screen.getByLabelText('Use measurement point for A'));
  expect(screen.getByLabelText('Use measurement point for A')).toHaveAttribute('aria-pressed','true');
  fireEvent.change(screen.getByLabelText('B nominal'),{target:{value:'10'}});
  fireEvent.change(screen.getByLabelText('C nominal'),{target:{value:'2.2'}});
  expect(screen.getByRole('status')).toHaveTextContent('1002.2 V');
  fireEvent.keyDown(screen.getByLabelText('C nominal'),{key:'Enter'});
  expect(onCommit.mock.calls.at(-1)[0].pointVariable).toBe('A');
});

it("opens a new definition with a quiet centered source name", () => {
  const definition = createDynamicDefinition('table', { unit: 'V' });
  const opened = vi.fn();
  render(<table><tbody><DynamicBudgetComponentRow component={createDynamicComponent(definition)} referencePoint={{ value: 100, unit: 'V' }} onCommit={vi.fn()} autoEdit onEditorOpened={opened}/></tbody></table>);
  expect(screen.getByRole('group', { name: 'Tabular uncertainty editor' })).toBeInTheDocument();
  expect(screen.queryByLabelText('Error source name')).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Edit error source name' })).toHaveTextContent('Not Set');
  expect(opened).toHaveBeenCalledOnce();
});
it("keeps portaled selectors inside the editing session and Escape discards the draft", () => {
  const { onCommit } = setup('table');
  fireEvent.change(screen.getByLabelText('Measurement point row 1'), { target: { value: '100' } });
  if (screen.queryByRole('button', { name: 'Edit uncertainty unit' })) fireEvent.click(screen.getByRole('button', { name: 'Edit uncertainty unit' }));
  fireEvent.click(screen.getByRole('button', { name: 'Uncertainty unit' }));
  // The full unit catalog has hundreds of options. Find the visible label
  // within its list first, then verify the option's accessible identity;
  // computing every option's accessible name makes jsdom needlessly slow.
  const option = within(screen.getByRole('listbox')).getByText('mV', { exact: true }).closest('[role="option"]');
  expect(option).toHaveAccessibleName('mV');
  option.focus();
  fireEvent.click(option);
  expect(screen.getByRole('group', { name: 'Tabular uncertainty editor' })).toBeInTheDocument();
  expect(onCommit).not.toHaveBeenCalled();
  fireEvent.keyDown(screen.getByLabelText('Measurement point row 1'), { key: 'Escape' });
  expect(screen.queryByRole('group', { name: 'Tabular uncertainty editor' })).not.toBeInTheDocument();
  expect(onCommit).not.toHaveBeenCalled();
});
it("applies the complete latest draft on outside click", async () => {
  const { onCommit } = setup('table');
  fireEvent.paste(screen.getByLabelText('Measurement point row 1'), { clipboardData: { getData: () => '100\t.012\n200\t.024' } });
  fireEvent.click(screen.getByRole('button', { name: 'Edit error source name' }));
  fireEvent.change(screen.getByLabelText('Error source name'), { target: { value: 'Calibration' } });
  fireEvent.click(screen.getByRole('button', { name: 'Outside' }));
  await waitFor(() => expect(onCommit).toHaveBeenCalledOnce());
  expect(onCommit.mock.calls[0][0].name).toBe('Calibration');
  expect(onCommit.mock.calls[0][0].rows).toHaveLength(2);
  expect(screen.queryByRole('group', { name: 'Tabular uncertainty editor' })).not.toBeInTheDocument();
});
it("preserves variable edits while an equation is incomplete and supports fixed values for every variable", () => {
  const { onCommit } = setup('equation');
  const equation = screen.getByLabelText('Uncertainty equation');
  fireEvent.change(equation, { target: { value: 'A*B' } });
  fireEvent.click(screen.getByLabelText('Use measurement point for A'));
  fireEvent.change(screen.getByLabelText('B nominal'), { target: { value: '0.02' } });
  fireEvent.change(screen.getByLabelText('B name'), { target: { value: 'Scale factor' } });
  fireEvent.change(equation, { target: { value: 'A*' } });
  expect(equation).toHaveAttribute('aria-invalid', 'true');
  fireEvent.change(equation, { target: { value: 'A*B+C' } });
  expect(screen.getByLabelText('B nominal')).toHaveValue('0.02');
  expect(screen.getByLabelText('B name')).toHaveValue('Scale factor');
  fireEvent.click(screen.getByLabelText('Use measurement point for A'));
  fireEvent.change(screen.getByLabelText('A nominal'), { target: { value: '50' } });
  fireEvent.change(screen.getByLabelText('C nominal'), { target: { value: '1.000' } });
  fireEvent.change(equation, { target: { value: 'A*B+C+1' } });
  expect(screen.getByLabelText('Use measurement point for A')).toHaveAttribute('aria-pressed', 'false');
  expect(screen.getByRole('status')).toHaveTextContent('3 V');
  fireEvent.keyDown(screen.getByLabelText('C nominal'), { key: 'Enter' });
  expect(onCommit.mock.calls.at(-1)[0].pointVariable).toBe('');
});

it("uses the point unit in the header and supports symmetric and asymmetric table entries", () => {
  const { onCommit } = setup('table');
  expect(screen.queryByRole('button', { name: 'Measurement unit' })).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Values represent' })).not.toBeInTheDocument();
  expect(screen.getByRole('columnheader', { name: 'Point V' })).toBeInTheDocument();
  expect(screen.getByRole('columnheader', { name: 'Uncertainty V' })).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText('Measurement point row 1'), { target: { value: '100' } });
  fireEvent.change(screen.getByLabelText('Uncertainty row 1'), { target: { value: '.2' } });
  fireEvent.click(screen.getByTitle('Asymmetric tolerance'));
  expect(screen.getByLabelText('Low row 1')).toHaveValue('-0.2');
  expect(screen.getByLabelText('High row 1')).toHaveValue('.2');
  fireEvent.change(screen.getByLabelText('Low row 1'), { target: { value: '-.1' } });
  fireEvent.keyDown(screen.getByLabelText('High row 1'), { key: 'Enter' });
  expect(onCommit.mock.calls.at(-1)[0].mode).toBe('limits');
});

it("displays shared table points in the current point unit without changing their stored scale", () => {
  const definition = createDynamicDefinition('table', { unit: 'V' });
  definition.rows[0].point = 1;
  const commit = vi.fn();
  render(<table><tbody><DynamicBudgetComponentRow component={createDynamicComponent(definition)} referencePoint={{ value: 1000, unit: 'mV' }} onCommit={commit} autoEdit /></tbody></table>);
  expect(screen.getByRole('columnheader', { name: 'Point mV' })).toBeInTheDocument();
  const input = screen.getByLabelText('Measurement point row 1');
  expect(input).toHaveValue('1000');
  fireEvent.change(input, { target: { value: '2000' } });
  fireEvent.keyDown(input, { key: 'Enter' });
  expect(commit.mock.calls.at(-1)[0].rows[0].point).toBe(2);
});

it("supports low and high equations and warns about incompatible output units", () => {
  setup('equation');
  fireEvent.change(screen.getByLabelText('Uncertainty equation'), { target: { value: 'x/100' } });
  fireEvent.click(screen.getByLabelText('Use measurement point for x'));
  fireEvent.click(screen.getByTitle('Asymmetric tolerance'));
    fireEvent.click(screen.getByRole('button', { name: 'Edit high error limit equation' }));
  fireEvent.change(screen.getByLabelText('High error limit equation'), { target: { value: 'x/50' } });
  expect(screen.getByRole('status')).toHaveTextContent('-1 to 2 V');
  if (screen.queryByRole('button', { name: 'Edit uncertainty unit' })) fireEvent.click(screen.getByRole('button', { name: 'Edit uncertainty unit' }));
  fireEvent.click(screen.getByRole('button', { name: 'Uncertainty unit' }));
  // Scope this lookup as above instead of naming every unit in the catalog.
  const option = within(screen.getByRole('listbox')).getByText('A', { exact: true }).closest('[role="option"]');
  expect(option).toHaveAccessibleName('A');
  fireEvent.click(option);
  expect(screen.getByRole('img', { name: /incompatible/ })).toBeInTheDocument();
});


it.each(["Enter", "collapse"])("saves a symmetric table limit and distribution on %s", async action => {
  const definition = createDynamicDefinition("table", { value: 1, unit: "degF" });
  const onCommit = vi.fn();
  const component = createDynamicComponent(definition);
  render(<><button>Outside</button><table><tbody><DynamicBudgetComponentRow component={component}
    referencePoint={{ value: 1, unit: "degF" }} onCommit={onCommit} autoEdit /></tbody></table></>);
  expect(screen.getByLabelText('Measurement point row 1')).toHaveValue('1');
  fireEvent.change(screen.getByLabelText('Uncertainty row 1'), { target: { value: '.2' } });
  fireEvent.click(screen.getByTitle('Asymmetric tolerance'));
  fireEvent.click(screen.getByTitle('Symmetric tolerance'));
  fireEvent.click(screen.getByRole('button', { name: 'Edit error limit distribution' }));
  fireEvent.click(screen.getByRole('option', {name:'Rectangular', exact:true}));
  if (action === 'Enter') fireEvent.keyDown(screen.getByLabelText('Uncertainty row 1'), { key: 'Enter' });
  else fireEvent.click(screen.getByRole('button', { name: 'Outside' }));
  await waitFor(() => expect(onCommit).toHaveBeenCalledOnce());
  expect(onCommit.mock.calls[0][0]).toMatchObject({ mode: 'tolerance', distribution: '1.732' });
  expect(document.querySelector('.dynamic-tolerance-cell button')).toHaveTextContent('± 0.2 °F');
  expect(document.querySelector('.budget-standard-uncertainty')).toHaveTextContent('0.115473 °F');
});


it("keeps the saved error limit visible when distribution is selected after Enter", () => {
  const definition = createDynamicDefinition("table", { value: 0, unit: "V" });
  const component = createDynamicComponent(definition), commit = vi.fn();
  render(<table><tbody><DynamicBudgetComponentRow component={component} referencePoint={{ value: 0, unit: "V" }} onCommit={commit} autoEdit /></tbody></table>);
  expect(screen.getByLabelText('Measurement point row 1')).toHaveValue('0');
  fireEvent.change(screen.getByLabelText('Uncertainty row 1'), { target: { value: '.2' } });
  fireEvent.keyDown(screen.getByLabelText('Uncertainty row 1'), { key: 'Enter' });
  expect(document.querySelector('.dynamic-tolerance-cell button')).toHaveTextContent('± 0.2 V');
  expect(document.querySelector('.dynamic-tolerance-cell button')).toHaveAttribute('title', 'Choose an error-limit distribution.');
  expect(document.querySelector('.budget-standard-uncertainty')).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Edit error limit distribution' }));
  fireEvent.click(screen.getByRole('option', {name:'Normal (95.45%, k=2)', exact:true}));
  expect(document.querySelector('.dynamic-tolerance-cell button')).toHaveTextContent('± 0.2 V');
  expect(document.querySelector('.budget-standard-uncertainty')).toHaveTextContent('0.1 V');
  expect(commit.mock.calls.at(-1)[0].rows[0]).toMatchObject({ point: 0, values: { [definition.columns[0].id]: { value: '.2' } } });
});


it.each(["table", "equation"])("opens collapsed %s rows from cell whitespace and highlights only active editors", async kind => {
  const definition = createDynamicDefinition(kind, { value: 1, unit: 'degF' });
  const remove = vi.fn(), move = vi.fn();
  render(<><button>Outside</button><table><tbody><DynamicBudgetComponentRow component={createDynamicComponent(definition)}
    referencePoint={{ value: 1, unit: 'degF' }} onCommit={vi.fn()} onRemove={remove} onMoveUp={move} /></tbody></table></>);
  const row = document.querySelector('.budget-dynamic-row');
  expect(row).not.toHaveClass('is-editing');
  for (const index of [0, 1, 2, 3, 4]) {
    fireEvent.click(row.cells[index]);
    expect(row).toHaveClass('is-editing');
    if (index === 0) expect(screen.getByLabelText('Error source name')).toBeInTheDocument();
    else if (index === 2) expect(screen.getByRole('listbox', {name:'Error limit distribution'})).toBeInTheDocument();
    else expect(screen.getByRole('group', { name: `${kind === 'table' ? 'Tabular' : 'Equation'} uncertainty editor` })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Outside' }));
    await waitFor(() => expect(row).not.toHaveClass('is-editing'));
  }
  fireEvent.click(screen.getByRole('button', { name: 'Move component up' }));
  expect(move).toHaveBeenCalledOnce();
  expect(row).not.toHaveClass('is-editing');
  fireEvent.click(screen.getByRole('button', { name: 'Remove dynamic component' }));
  expect(remove).toHaveBeenCalledOnce();
  expect(row).not.toHaveClass('is-editing');
});

it("keeps the tabular editor compact without informational footer text", () => {
  setup('table');
  expect(screen.getByLabelText('Uncertainty row 1')).toBeInTheDocument();
  expect(screen.queryByRole('status')).not.toBeInTheDocument();
  expect(document.querySelector('.dynamic-editor-footer')).toBeNull();
});
