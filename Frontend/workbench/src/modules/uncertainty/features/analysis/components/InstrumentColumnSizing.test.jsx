import React from 'react';
import { fireEvent, render, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import UncertaintyPanel from './UncertaintyPanel';

vi.mock('plotly.js-dist', () => ({ default: {} }));
afterEach(() => { localStorage.clear(); vi.restoreAllMocks(); });

it('keyboard resizing round-trips the saved width despite a temporarily expanded instrument column', () => {
  const key = 'uncertalytics:uut:instrument-column-widths:v2';
  const widths = { __absolute: true, description: 200, range: 80, tolerance: 140, resolution: 140, sync: 96 };
  localStorage.setItem(key, JSON.stringify(widths));
  const session = { id: 'column-sizing', simplifiedInstrumentTables: false, uuts: [{ id: 'meter', description: 'Meter',
    instrument: { functions: [{ id: 'f', name: 'Voltage', unit: 'V', ranges: [{ id: 'r', min: 0, max: 10, unit: 'V' }] }] } }], tmdes: [], testPoints: [], uncReq: {} };
  const { container } = render(<UncertaintyPanel sessionData={session} onSessionSave={vi.fn()} tmdeTolerancesData={[]}
    testPointData={{ id: 'p', viewMode: 'session', components: [], tmdeTolerances: [], specifications: {} }} />);
  const table = container.querySelector('[data-tour="uut-table"] table');
  Object.defineProperty(table, 'offsetWidth', { configurable: true, value: 1000 });
  table.getBoundingClientRect = () => ({ width: 1000 });
  for (const header of table.querySelectorAll('thead [data-instrument-column]')) {
    header.getBoundingClientRect = () => ({ width: header.dataset.instrumentColumn === 'description' ? 400 : widths[header.dataset.instrumentColumn] });
  }
  const handle = within(table).getByRole('button', { name: 'Resize Description column', exact: true });
  fireEvent.keyDown(handle, { key: 'ArrowRight' });
  expect(JSON.parse(localStorage.getItem(key))).toEqual({ ...widths, description: 212, __fillColumn: 'sync' });
  fireEvent.keyDown(handle, { key: 'ArrowLeft' });
  expect(JSON.parse(localStorage.getItem(key))).toEqual({ ...widths, __fillColumn: 'sync' });
});

const qualifiedSession = { id:'qualifier-sizing', simplifiedInstrumentTables:false, uuts:[{id:'meter',description:'Meter',
  instrument:{functions:[{id:'f',name:'Voltage',unit:'V',ranges:[{id:'r',min:0,max:10,unit:'V',
    qualifier:{id:'q1',text:'Test2',qualifier:{id:'q2',text:'Test6',qualifier:{id:'q3',text:'Test7'}}}}]}]}}],tmdes:[],testPoints:[],uncReq:{} };
const renderQualifiers = () => render(<UncertaintyPanel sessionData={qualifiedSession} onSessionSave={vi.fn()} tmdeTolerancesData={[]}
  testPointData={{id:'p',viewMode:'session',components:[],tmdeTolerances:[],specifications:{}}}/>);
const qualifierCols = table => [...table.querySelectorAll('thead [data-instrument-column]')].flatMap((header,index) =>
  header.dataset.instrumentColumn.startsWith('qualifier') ? [table.querySelectorAll(':scope > colgroup > col')[index]] : []);

it('keeps new qualifier columns automatic when another column is resized, until that qualifier is explicitly narrowed', () => {
  const {container}=renderQualifiers();
  const table=container.querySelector('[data-tour="uut-table"] table');
  expect(qualifierCols(table).map(col=>col.dataset.qualifierAuto)).toEqual(['true','true','true']);
  fireEvent.keyDown(within(table).getByRole('button',{name:'Resize Description column',exact:true}),{key:'ArrowLeft'});
  expect(JSON.parse(localStorage.getItem('uncertalytics:uut:instrument-column-widths:v2')).__qualifierWidths).toEqual([]);
  expect(qualifierCols(table).map(col=>col.dataset.qualifierAuto)).toEqual(['true','true','true']);
  fireEvent.keyDown(within(table).getAllByRole('button',{name:'Resize Qualifier column',exact:true})[2],{key:'ArrowLeft'});
  expect(JSON.parse(localStorage.getItem('uncertalytics:uut:instrument-column-widths:v2')).__qualifierWidths).toEqual(['qualifier3']);
  expect(qualifierCols(table).map(col=>col.dataset.qualifierAuto)).toEqual(['true','true',undefined]);
});

it('preserves a legacy narrow qualifier but gives newly added depths a full automatic default', () => {
  localStorage.setItem('uncertalytics:uut:instrument-column-widths:v2',JSON.stringify({__absolute:true,description:200,range:160,qualifier:80,tolerance:180,resolution:160,sync:80}));
  const {container}=renderQualifiers();
  const cols=qualifierCols(container.querySelector('[data-tour="uut-table"] table'));
  expect(cols.map(col=>col.style.width)).toEqual(['80px','220px','220px']);
  expect(cols.map(col=>col.dataset.qualifierAuto)).toEqual([undefined,'true','true']);
});
