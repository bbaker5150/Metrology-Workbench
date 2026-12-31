import React from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import axios from 'axios';
import InstrumentLibraryModal from './InstrumentLibraryModal';

vi.mock('axios', () => ({ default: { get: vi.fn(), post: vi.fn() } }));
vi.mock('plotly.js-dist', () => ({ default: {} }));
beforeEach(() => { localStorage.clear(); axios.get.mockReset().mockResolvedValue({ data: { canValidate: false, reviews: [] } }); });
afterEach(cleanup);

const volts = count => [{ id: 'f', name: 'DC Voltage', unit: 'V', ranges: Array.from({ length: count }, (_, id) => ({ id: `r${id}`, min: id, max: id + 1, unit: 'V', tolerances: {} })) }];
const instruments = [
  { id: 'one', scope: 'local', manufacturer: 'Acme', model: 'M10', description: 'Meter', functions: volts(5) },
  { id: 'two', scope: 'validated', manufacturer: 'Beta', model: 'M2', description: 'Bridge', functions: volts(2) },
];
const open = async props => { let view; await act(async () => { view = render(<InstrumentLibraryModal isOpen instruments={instruments} onClose={vi.fn()} onDelete={vi.fn()} {...props} />); }); return view; };
const toggleView = () => {
  fireEvent.click(screen.getByRole('button', { name: 'Library view' }));
  fireEvent.click(screen.getByRole('checkbox', { name: 'Show simplified view' }));
  fireEvent.click(screen.getByRole('button', { name: 'Library view' }));
};
const headings = () => [...document.querySelectorAll('.instrument-library-window thead th')].map(cell => cell.dataset.instrumentColumn);
const rowsOf = id => document.querySelectorAll(`.instrument-library-window tr[data-instrument-id="${id}"]`);
const specifications = id => within(rowsOf(id)[0]).getByRole('button', { name: /Instrument Specifications/ });

it('starts detailed, offers the simplified view, and remembers the choice', async () => {
  const { unmount } = await open();
  expect(headings()).toContain('range');
  expect(rowsOf('one')).toHaveLength(3);
  toggleView();
  expect(headings()).toEqual(['description', 'notes', 'sync']);
  expect(rowsOf('one')).toHaveLength(1);
  expect(rowsOf('one')[0]).toHaveTextContent('Acme M10 Meter');
  expect(within(rowsOf('one')[0]).getByRole('button', { name: /^Ranges and specifications for/ })).toBeInTheDocument();
  expect(document.querySelector('.instrument-library-window')).not.toHaveTextContent('DC Voltage');
  unmount();
  await open();
  expect(headings()).toEqual(['description', 'notes', 'sync']);
  toggleView();
  expect(headings()).toContain('range');
  expect(rowsOf('one')).toHaveLength(3);
});

it('opens one instrument in full, and closes it from its button or Escape', async () => {
  await open(); toggleView();
  fireEvent.click(specifications('one'));
  expect(headings()).toContain('tolerance');
  expect(rowsOf('one')).toHaveLength(5);
  expect(rowsOf('two')).toHaveLength(1);
  expect(screen.queryByRole('button', { name: /^Show (all|fewer) ranges/ })).toBeNull();
  fireEvent.click(specifications('one'));
  expect(headings()).toEqual(['description', 'notes', 'sync']);
  fireEvent.click(specifications('two'));
  expect(rowsOf('two')).toHaveLength(2);
  fireEvent.keyDown(window, { key: 'Escape' });
  expect(rowsOf('two')).toHaveLength(1);
});

it('closes opened instruments when the view changes', async () => {
  await open(); toggleView();
  fireEvent.click(specifications('one'));
  toggleView();
  expect(rowsOf('one')).toHaveLength(3);
});

it('selects, deletes and filters simplified instruments', async () => {
  const remove = vi.fn().mockResolvedValue();
  await open({ onDelete: remove }); toggleView();
  fireEvent.click(rowsOf('one')[0].querySelector('.cell-description'), { detail: 1 });
  expect(rowsOf('one')[0]).toHaveClass('instrument-selected');
  fireEvent.click(rowsOf('one')[0].querySelector('.cell-description'), { detail: 1 });
  expect(rowsOf('one')[0]).toHaveClass('instrument-selected');
  fireEvent.change(screen.getByRole('textbox', { name: 'Search instruments' }), { target: { value: 'Bridge' } });
  expect(rowsOf('one')).toHaveLength(0);
  fireEvent.change(screen.getByRole('textbox', { name: 'Search instruments' }), { target: { value: '' } });
  fireEvent.click(rowsOf('one')[0].querySelector('.cell-description'), { detail: 1 });
  fireEvent.keyDown(window, { key: 'Delete' });
  const confirm = screen.queryByRole('button', { name: 'Remove' });
  if (confirm) fireEvent.click(confirm);
  await waitFor(() => expect(remove).toHaveBeenCalledWith('one', undefined));
});

it('opens a new instrument ready to fill in, and keeps it open when the view changes', async () => {
  await open({ onChangeDrafts: vi.fn() }); toggleView();
  fireEvent.click(screen.getByRole('button', { name: 'Add instrument' }));
  const id = document.querySelector('.instrument-library-window tbody tr[data-instrument-id]').dataset.instrumentId;
  expect(['one', 'two']).not.toContain(id);
  expect(rowsOf(id)[0]).not.toHaveClass('instrument-simplified-row');
  expect(rowsOf('one')[0]).toHaveClass('instrument-simplified-row');
  toggleView(); toggleView();
  expect(rowsOf(id)[0]).not.toHaveClass('instrument-simplified-row');
});

it('leaves the validation inbox detailed unless it is simplified itself', async () => {
  axios.get.mockResolvedValue({ data: { canValidate: true, reviews: [{ ...instruments[0], scope: 'pending' }] } });
  await open(); toggleView();
  fireEvent.click(screen.getByRole('button', { name: 'Validation inbox' }));
  await screen.findByRole('region', { name: 'Pending instrument validations' });
  expect(headings()).toContain('range');
  toggleView();
  expect(rowsOf('review-one')).toHaveLength(1);
  fireEvent.click(within(rowsOf('review-one')[0]).getByRole('button', { name: /^View Instrument Specifications/ }));
  expect(rowsOf('review-one')).toHaveLength(5);
});
