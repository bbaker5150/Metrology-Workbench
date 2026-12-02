import React, { useState } from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { EditableDescriptionCell, GhostRangeRow, ResolutionCellInput, RangeCell } from './UncertaintyPanel';

it('keeps a wrapped qualifier target mounted until the pointer click completes', () => {
  const range={id:'q',text:'Newly added qualifier Test7'};
  render(<RangeCell ranges={[range]} activeRange={range} editable textMode/>);
  const summary=screen.getByTitle('Edit range');
  fireEvent.mouseDown(summary,{button:0});
  expect(summary).toBeInTheDocument();
  expect(screen.queryByLabelText('Qualifier value')).toBeNull();
  fireEvent.mouseUp(summary,{button:0});
  fireEvent.click(summary);
  expect(screen.getByLabelText('Qualifier value')).toHaveFocus();
});

it.each([false, true])('commits a range field on Enter without dismissing its editor (qualifier=%s)', textMode => {
  let saved;
  function Harness() {
    const [range, setRange] = useState({ id:'r', min:0, max:10, unit:'V', ...(textMode ? {text:'Test6'} : {}) });
    saved = range;
    return <RangeCell ranges={[range]} activeRange={range} editable textMode={textMode} onPatchRange={patch => setRange(previous => ({...previous, ...patch}))} />;
  }
  const {container} = render(<Harness/>);
  fireEvent.click(screen.getByTitle('Edit range'));
  const field = textMode ? screen.getByLabelText('Qualifier value') : screen.getByPlaceholderText('min');
  fireEvent.change(field, {target:{value:textMode ? 'Test7' : '2'}});
  fireEvent.keyDown(field,{key:'Enter'});
  expect(textMode ? saved.text : saved.min).toBe(textMode ? 'Test7' : '2');
  expect(container.querySelector('.inline-range-editor.is-editing')).toHaveFocus();
  expect(field).toBeInTheDocument();
  expect(field).not.toHaveFocus();
  fireEvent.keyDown(container.querySelector('.inline-range-editor'),{key:'Escape'});
  expect(container.querySelector('.inline-range-editor.is-editing')).toBeNull();
});

it('commits resolution and leaves its unit and distribution controls expanded', () => {
  const save=vi.fn();
  const {container}=render(<ResolutionCellInput value="0.1" unit="V" editable onCommit={save} onCommitUnit={vi.fn()} onCommitDistribution={vi.fn()}/>);
  fireEvent.click(screen.getByTitle('Edit resolution'));
  const field=container.querySelector('input');
  fireEvent.change(field,{target:{value:'0.2'}});
  fireEvent.keyDown(field,{key:'Enter'});
  expect(save).toHaveBeenCalledWith('0.2');
  expect(container.querySelector('.inline-resolution-editor')).toHaveFocus();
  expect(screen.getByRole('button',{name:'Resolution unit base unit'})).toBeInTheDocument();
  expect(screen.getByRole('button',{name:'Resolution distribution'})).toBeInTheDocument();
});

it('keeps the instrument identity fields expanded after committing one field', async () => {
  const save=vi.fn();
  render(<EditableDescriptionCell make="Bench" model="M1" name="Meter" onCommit={save}/>);
  fireEvent.mouseDown(screen.getByRole('button',{name:/Bench M1 Meter/}));
  const field=screen.getByPlaceholderText('Model');
  act(()=>field.focus());
  fireEvent.change(field,{target:{value:'M2'}});
  fireEvent.keyDown(field,{key:'Enter'});
  expect(save).toHaveBeenCalledWith('model','M2');
  await act(async()=>{await new Promise(resolve=>setTimeout(resolve,160));});
  expect(screen.getByPlaceholderText('Model')).toBeInTheDocument();
  expect(field.closest('.inline-desc-fields')).toHaveFocus();
});

it('still materializes the buffered add-range row on Enter',()=>{
  const save=vi.fn();
  render(<table><tbody><GhostRangeRow unit="V" dataGroup="uut:test" onMaterialize={save}/></tbody></table>);
  const field=screen.getByLabelText('New range minimum');
  act(()=>field.focus());
  fireEvent.change(field,{target:{value:'5'}});
  fireEvent.keyDown(field,{key:'Enter'});
  expect(save).toHaveBeenCalledOnce();
  expect(save.mock.calls[0][0].min).toBe('5');
});
