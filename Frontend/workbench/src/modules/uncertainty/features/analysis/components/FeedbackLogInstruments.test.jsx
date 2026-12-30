import React, { useState } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import UncertaintyPanel, { addRangeToItem, collectRangeClipboard, pasteRangeClipboard } from './UncertaintyPanel';
import { resolvePointBudgetComponents } from '../../../utils/resolvePointBudgetComponents';
vi.mock('plotly.js-dist', () => ({ default: {} }));

const uut = () => ({ id: 'u1', description: 'Meter', instrument: { functions: [{ id: 'f', name: 'Voltage', unit: 'V',
  ranges: ['r1', 'r2', 'r3'].map((id, i) => ({ id, min: i * 10, max: (i + 1) * 10, unit: 'V', tolerances: { floor: { high: 1, low: -1, unit: 'V' } } })) }],
tmdeSecondaryUncertainties: [{ id: 's1', name: 'Straightness', kind: 'parametric', tolerance: { floor: { high: '0.2', low: '-0.2', unit: 'V', distribution: '1.732' } } }] } });
function Harness({ viewMode }) {
  const [session, save] = useState({ id: 's', name: 'Test', uuts: [uut()], tmdes: [], testPoints: [], uncReq: {} });
  const [selected, setSelected] = useState([]);
  const point = { id: 'p', viewMode, testPointInfo: { parameter: { name: 'Voltage', value: 5, unit: 'V' } }, associatedUutIds: ['u1'], components: [], tmdeTolerances: [], specifications: {} };
  return <><UncertaintyPanel testPointData={point} sessionData={session} onSessionSave={save} currentUutSelection={selected} setCurrentUutSelection={setSelected} uutNominal={point.testPointInfo.parameter} tmdeTolerancesData={[]} setNotification={() => {}} onInstrumentSynced={() => {}} /><output data-testid="state">{JSON.stringify(session)}</output></>;
}
const saved = () => JSON.parse(screen.getByTestId('state').textContent).uuts[0].instrument;
const sourceRows = () => document.querySelectorAll('tr[data-uncertainty-source-id]');
const row = id => document.querySelector(`tr[data-range-id="${id}"]`);

it('starts an additional range in the unit of the first range of its own function', () => {
  const item = uut();
  item.instrument.functions.push({ id: 'g', name: 'Current', unit: 'mA', ranges: [{ id: 'c1', min: 0, max: 1, unit: 'mA' }, { id: 'c2', min: 1, max: 2, unit: 'A' }] });
  const { item: next, newRangeId } = addRangeToItem(item, 'c2');
  expect(next.instrument.functions[1].ranges.find(range => range.id === newRangeId).unit).toBe('mA');
});

it.each(['session', 'point'])('adds, copies, pastes and cuts UUT additional uncertainties in %s view', viewMode => {
  render(<Harness viewMode={viewMode} />);
  expect(sourceRows()).toHaveLength(1);
  fireEvent.contextMenu(sourceRows()[0].querySelector('.cell-tolerance'));
  fireEvent.click(screen.getByText('Copy Uncertainty'));
  fireEvent.contextMenu(sourceRows()[0].querySelector('.cell-tolerance'));
  fireEvent.click(screen.getByText('Paste Uncertainty'));
  expect(saved().tmdeSecondaryUncertainties.map(source => source.name)).toEqual(['Straightness', 'Straightness']);
  expect(new Set(saved().tmdeSecondaryUncertainties.map(source => source.id)).size).toBe(2);
  fireEvent.contextMenu(sourceRows()[1].querySelector('.cell-tolerance'));
  fireEvent.click(screen.getByText('Cut Uncertainty'));
  expect(saved().tmdeSecondaryUncertainties.map(source => source.id)).toEqual(['s1']);
  expect(saved().functions[0].ranges).toHaveLength(3);
});

it.each(['session', 'point'])('deletes every selected range from the menu in %s view', viewMode => {
  render(<Harness viewMode={viewMode} />);
  const expand = screen.queryByRole('button', { name: 'Edit ranges' });
  if (expand) fireEvent.click(expand);
  fireEvent.mouseDown(row('r1').querySelector('[data-range-cell]'));
  fireEvent.mouseDown(row('r2').querySelector('[data-range-cell]'), { ctrlKey: true });
  fireEvent.contextMenu(row('r2').querySelector('[data-range-cell]'));
  fireEvent.click(screen.getByText('Delete 2 Selected Ranges'));
  expect(saved().functions[0].ranges.map(range => range.id)).toEqual(['r3']);
});

it.each(['session', 'point'])('offers every highlighted row, whichever cells highlighted them, in %s view', viewMode => {
  render(<Harness viewMode={viewMode} />);
  const expand = screen.queryByRole('button', { name: 'Edit ranges' });
  if (expand) fireEvent.click(expand);
  fireEvent.mouseDown(row('r1').querySelector('.cell-tolerance'));
  fireEvent.mouseDown(row('r2').querySelector('.cell-tolerance'), { ctrlKey: true });
  fireEvent.mouseDown(sourceRows()[0].querySelector('.cell-tolerance'), { ctrlKey: true });
  fireEvent.contextMenu(row('r2').querySelector('[data-range-cell]'));
  expect(screen.getByText('Copy 3 Selected Rows')).toBeInTheDocument();
  expect(screen.getByText('Cut 3 Selected Rows')).toBeInTheDocument();
  fireEvent.click(screen.getByText('Delete 3 Selected Rows'));
  expect(saved().functions[0].ranges.map(range => range.id)).toEqual(['r3']);
  expect(saved().tmdeSecondaryUncertainties).toEqual([]);
});

it('deletes every range when each was highlighted on its own', () => {
  render(<Harness viewMode="session" />);
  fireEvent.mouseDown(row('r1').querySelector('.cell-tolerance'));
  for (const target of [row('r2'), row('r3'), sourceRows()[0]]) fireEvent.mouseDown(target.querySelector('.cell-tolerance'), { ctrlKey: true });
  fireEvent.contextMenu(row('r1').querySelector('[data-range-cell]'));
  expect(screen.getByText('Delete 4 Selected Rows')).toBeInTheDocument();
});

it('keeps the range menu to one range when the whole instrument is selected', () => {
  render(<Harness viewMode="session" />);
  fireEvent.mouseDown(row('r1').querySelector('.cell-description'));
  expect(document.querySelectorAll('[data-range-selected="true"]')).toHaveLength(4);
  fireEvent.contextMenu(row('r2').querySelector('[data-range-cell]'));
  fireEvent.click(screen.getByText('Delete Range'));
  expect(saved().functions[0].ranges.map(range => range.id)).toEqual(['r1', 'r3']);
});

it('copies an uncertainty between instruments without sharing its identity', () => {
  const from = uut(), to = { ...uut(), id: 'u2' };
  to.instrument.tmdeSecondaryUncertainties = [];
  const clip = collectRangeClipboard([{ kind: 'uut', source: from, id: 'uncertainty:s1' }]);
  const { item } = pasteRangeClipboard(to, 'r1', clip);
  expect(clip.uncertainties).toHaveLength(1);
  expect(item.instrument.tmdeSecondaryUncertainties[0].id).not.toBe('s1');
});

it('resolves a budget row linked to a UUT additional uncertainty, and reports a deleted UUT', () => {
  const link = { id: 'b1', isBudgetInstance: true, budgetSourceKind: 'uut', tmdeBudgetSourceId: 'u1', tmdeUncertaintySourceId: 's1', tmdeBudgetComponentKind: 'accuracy', tmdeBudgetRangeId: 'r1' };
  const point = { id: 'p', measurementType: 'direct', testPointInfo: { parameter: { name: 'Voltage', value: 5, unit: 'V' } }, associatedUutIds: ['u1'], components: [link], tmdeTolerances: [] };
  const find = session => resolvePointBudgetComponents(point, session).find(component => String(component.id).startsWith('b1'));
  const resolved = find({ uuts: [uut()], tmdes: [] });
  expect(resolved.value).toBeGreaterThan(0);
  expect(JSON.stringify(find({ uuts: [], tmdes: [] }))).toContain('linked UUT is missing');
});
