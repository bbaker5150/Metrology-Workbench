import React from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import axios from 'axios';
import InstrumentLibraryModal from './InstrumentLibraryModal';
import { DEFAULT_LIBRARY_SORT, compareLibraryRows } from './InstrumentLibraryFilter';

vi.mock('axios', () => ({ default: { get: vi.fn(), post: vi.fn() } }));
vi.mock('plotly.js-dist', () => ({ default: {} }));
beforeEach(() => { axios.get.mockReset().mockResolvedValue({ data: { canValidate: false, reviews: [] } }); });
afterEach(cleanup);
const instruments = [
  { id: 'one', scope: 'local', manufacturer: 'Acme', model: 'M10', description: 'Meter 10', nickname: 'REF' },
  { id: 'two', scope: 'pending', manufacturer: 'ACME', model: 'M2', description: 'Meter 2' },
  { id: 'three', scope: 'validated', manufacturer: 'Beta', model: 'M2', description: 'Bridge', nickname: 'REF' },
  { id: 'four', scope: 'shared', manufacturer: 'Beta', model: 'M20', description: 'Source', nickname: 'FIELD' },
];
const open = async props => { await act(async () => { render(<InstrumentLibraryModal isOpen instruments={instruments} onClose={vi.fn()} {...props} />); }); };
const rows = () => [...document.querySelectorAll('.instrument-library-window tr[data-instrument-id]')].map(row => row.dataset.instrumentId);
const trigger = () => screen.getByRole('button', { name: 'Filter and sort instruments' });
const dialog = () => screen.queryByRole('dialog', { name: 'Filter and sort instruments' });
// Opens the menu, and the named section unless it was left open.
const filter = (label = 'Manufacturer') => {
  fireEvent.click(trigger());
  const section = within(dialog()).getByRole('button', { name: label, exact: true });
  if (section.getAttribute('aria-expanded') === 'false') fireEvent.click(section);
  return within(dialog());
};
const check = (menu, name) => fireEvent.click(menu.getByRole('checkbox', { name, exact: true }));
const done = menu => fireEvent.click(menu.getByRole('button', { name: 'Done' }));

it('filters shared and validated together and combines Status with distinct Description categories', async () => {
  await open();
  const status = filter('Status');
  expect(within(status.getByRole('group', { name: 'Status values' })).getAllByRole('checkbox').map(input => input.getAttribute('aria-label'))).toEqual(['Local', 'Awaiting validation', 'Shared']);
  check(status, 'Select all Status values'); check(status, 'Shared'); done(status);
  expect(rows()).toEqual(['three', 'four']);
  expect(trigger()).toHaveClass('is-filtered');
  let description = filter();
  expect(within(description.getByRole('group', { name: 'Manufacturer values' })).getAllByRole('checkbox').map(input => input.getAttribute('aria-label'))).toEqual(['Acme', 'Beta']);
  check(description, 'Acme');
  fireEvent.click(description.getByRole('button', { name: 'Model', exact: true }));
  check(description, 'Select all Model values'); check(description, 'M2'); done(description);
  expect(rows()).toEqual(['three']);
  description = filter();
  check(description, 'Select all Manufacturer values'); check(description, 'Select all Model values');
  expect(rows()).toEqual(['three', 'four']);
  expect(trigger()).toHaveClass('is-filtered');
  fireEvent.click(description.getByRole('button', { name: 'Clear filters' })); done(description);
  expect(trigger()).not.toHaveClass('is-filtered');
  expect(rows()).toEqual(['two', 'one', 'three', 'four']);
});

it('filters Name and blank Tag values, searches checkbox choices and preserves hidden selections', async () => {
  await open();
  const menu = filter();
  fireEvent.change(menu.getByRole('searchbox', { name: 'Search Manufacturer values' }), { target: { value: 'acme' } });
  check(menu, 'Select all Manufacturer values');
  expect(rows()).toEqual(['three', 'four']);
  fireEvent.change(menu.getByRole('searchbox', { name: 'Search Manufacturer values' }), { target: { value: '' } });
  expect(menu.getByRole('checkbox', { name: 'Beta', exact: true })).toBeChecked();
  expect(menu.getByRole('checkbox', { name: 'Select all Manufacturer values' }).indeterminate).toBe(true);
  fireEvent.click(menu.getByRole('button', { name: 'Clear filters' }));
  fireEvent.click(menu.getByRole('button', { name: 'Name', exact: true }));
  check(menu, 'Select all Name values'); check(menu, 'Meter 2'); check(menu, 'Meter 10');
  fireEvent.click(menu.getByRole('button', { name: 'Tag', exact: true }));
  check(menu, 'Select all Tag values'); check(menu, '(Not set)'); done(menu);
  expect(rows()).toEqual(['two']);
  fireEvent.change(screen.getByRole('textbox', { name: 'Search instruments' }), { target: { value: 'Bridge' } });
  expect(screen.getByText(/No instruments match/)).toBeInTheDocument();
  fireEvent.change(screen.getByRole('textbox', { name: 'Search instruments' }), { target: { value: '' } });
  expect(rows()).toEqual(['two']);
});

it('sorts by each relevant description field and status without saving instruments', async () => {
  const save = vi.fn(); await open({ onSaveToLibrary: save });
  const menu = filter();
  fireEvent.click(menu.getByRole('button', { name: 'Sort Manufacturer descending' }));
  expect(rows()).toEqual(['three', 'four', 'two', 'one']);
  fireEvent.click(menu.getByRole('button', { name: 'Model', exact: true }));
  fireEvent.click(menu.getByRole('button', { name: 'Sort Model ascending' }));
  expect(rows()).toEqual(['two', 'three', 'one', 'four']);
  fireEvent.click(menu.getByRole('button', { name: 'Tag', exact: true }));
  fireEvent.click(menu.getByRole('button', { name: 'Sort Tag ascending' }));
  expect(rows()).toEqual(['four', 'one', 'three', 'two']);
  fireEvent.click(menu.getByRole('button', { name: 'Sort Tag descending' }));
  expect(rows()).toEqual(['one', 'three', 'four', 'two']);
  fireEvent.click(menu.getByRole('button', { name: 'Name', exact: true }));
  fireEvent.click(menu.getByRole('button', { name: 'Sort Name descending' }));
  expect(rows()).toEqual(['four', 'one', 'two', 'three']); done(menu);
  const status = filter('Status'); fireEvent.click(status.getByRole('button', { name: 'Sort Status ascending' }));
  expect(rows()).toEqual(['one', 'two', 'three', 'four']);
  expect(trigger()).toHaveAttribute('title', 'Filter and sort instruments (sorted by status, ascending)');
  expect(document.querySelectorAll('.instrument-library-sort-mark')).toHaveLength(1);
  fireEvent.click(status.getByRole('button', { name: 'Sort Status descending' }));
  expect(rows()).toEqual(['three', 'four', 'two', 'one']);
  expect(document.querySelectorAll('tr.selected-row, tr.instrument-selected')).toHaveLength(0);
  expect(save).not.toHaveBeenCalled();
});

it('reads in the order of its descriptions, with missing values last and a new draft first', () => {
  const list = [
    { id: 'unnamed', description: 'Weight' }, { id: 'draft', scope: 'session' },
    { id: 'm10', manufacturer: 'Fluke', model: '100' }, { id: 'm2', manufacturer: 'fluke', model: '87' }, { id: 'agilent', manufacturer: 'Agilent' },
  ];
  const order = sort => [...list].sort((a, b) => compareLibraryRows(a, b, sort)).map(item => item.id);
  expect(order(DEFAULT_LIBRARY_SORT)).toEqual(['draft', 'agilent', 'm2', 'm10', 'unnamed']);
  expect(order({ field: 'manufacturer', direction: 'desc' })).toEqual(['draft', 'm2', 'm10', 'agilent', 'unnamed']);
  expect(order({ field: 'status', direction: 'desc' })[0]).toBe('draft');
});

it('keeps a new draft in place while its description is filled in', async () => {
  await open({ onChangeDrafts: vi.fn() });
  fireEvent.click(screen.getByRole('button', { name: 'Add instrument' }));
  const draft = rows()[0];
  expect(instruments.map(item => item.id)).not.toContain(draft);
  const cell = () => document.querySelector(`tr[data-instrument-id="${draft}"] .cell-description`);
  if (!cell().querySelector('input')) fireEvent.click(cell().querySelector('.inline-desc-combined'));
  const inputs = () => [...cell().querySelectorAll('.inline-desc-fields input')];
  expect(inputs()).toHaveLength(4);
  for (const [index, value] of ['Zeta', 'Z9', 'Zoom meter', 'ZZ'].entries()) {
    const input = inputs()[index];
    fireEvent.focus(input);
    fireEvent.change(input, { target: { value } });
    fireEvent.blur(input, { relatedTarget: inputs()[index + 1] });
    expect(rows()[0]).toBe(draft);
  }
  expect(inputs()[0]).toHaveValue('Zeta');
});

it('keeps expanded ranges when Escape closes a filter and dismisses only when the reader scrolls outside it', async () => {
  const ranges = [1, 2, 3, 4].map(id => ({ id, min: 0, max: id, unit: 'V', tolerances: {} }));
  await open({ instruments: [{ ...instruments[0], functions: [{ id: 'f', name: 'Voltage', unit: 'V', ranges }] }] });
  fireEvent.click(screen.getByRole('button', { name: /^Show all ranges for/ }));
  let menu = filter();
  fireEvent.wheel(menu.getByRole('group', { name: 'Manufacturer values' }));
  expect(dialog()).toBeInTheDocument();
  fireEvent.keyDown(window, { key: 'Escape' });
  expect(dialog()).toBeNull();
  expect(screen.getByRole('button', { name: /^Show fewer ranges for/ })).toHaveAttribute('aria-expanded', 'true');
  expect(trigger()).toHaveFocus();
  menu = filter();
  // Filtering shortens the list, which scrolls it without the reader.
  fireEvent.scroll(document.querySelector('.instrument-table-scroll'));
  expect(dialog()).toBeInTheDocument();
  fireEvent.wheel(document.querySelector('.instrument-table-scroll'));
  expect(dialog()).toBeNull();
});

it('opens by keyboard into the filter and closes from Done or its own button', async () => {
  await open();
  trigger().focus(); fireEvent.keyDown(trigger(), { key: 'ArrowDown' });
  expect(screen.getByRole('searchbox', { name: 'Search Manufacturer values' })).toHaveFocus();
  done(within(dialog()));
  expect(trigger()).toHaveFocus();
  fireEvent.click(trigger());
  expect(dialog()).toBeInTheDocument();
  fireEvent.click(trigger());
  expect(dialog()).toBeNull();
  expect(trigger()).toHaveFocus();
});

it('sits beside the search box, not in the column headings', async () => {
  await open();
  const search = screen.getByRole('textbox', { name: 'Search instruments' }).closest('.instrument-library-search');
  expect(search.nextElementSibling).toBe(trigger());
  expect(document.querySelectorAll('.instrument-library-window thead [aria-haspopup]')).toHaveLength(0);
});

it('hangs from its button inside a scaled app', async () => {
  await open();
  document.documentElement.style.zoom = '1.25';
  try {
    trigger().getBoundingClientRect = () => ({ left: 975, right: 1000, top: 50, bottom: 75, width: 25, height: 25 });
    vi.stubGlobal('innerWidth', 1280);
    filter();
    // Measured on screen, placed in the scaled page: 1000 / 1.25 - 292 and 75 / 1.25 + 4.
    expect(dialog()).toHaveStyle({ left: '508px', top: '64px' });
  } finally { document.documentElement.style.zoom = ''; vi.unstubAllGlobals(); }
});

it('keeps sections open independently while combining their filters', async () => {
  await open();
  const menu = filter();
  const manufacturer = menu.getByRole('button', { name: 'Manufacturer', exact: true });
  const model = menu.getByRole('button', { name: 'Model', exact: true });
  fireEvent.change(menu.getByRole('searchbox', { name: 'Search Manufacturer values' }), { target: { value: 'acme' } });
  fireEvent.click(model);
  expect(manufacturer).toHaveAttribute('aria-expanded', 'true');
  expect(model).toHaveAttribute('aria-expanded', 'true');
  expect(menu.getByRole('searchbox', { name: 'Search Manufacturer values' })).toHaveValue('acme');
  expect(menu.getByRole('searchbox', { name: 'Search Model values' })).toBeInTheDocument();
  check(menu, 'Acme');
  check(menu, 'Select all Model values'); check(menu, 'M2');
  expect(rows()).toEqual(['three']);
  fireEvent.click(manufacturer);
  expect(manufacturer).toHaveAttribute('aria-expanded', 'false');
  expect(model).toHaveAttribute('aria-expanded', 'true');
  expect(menu.queryByRole('searchbox', { name: 'Search Manufacturer values' })).toBeNull();
  expect(menu.getByRole('checkbox', { name: 'M2', exact: true })).toBeChecked();
  expect(rows()).toEqual(['three']);
  fireEvent.click(model);
  done(menu);
  fireEvent.keyDown(trigger(), { key: 'ArrowDown' });
  expect(screen.getByRole('button', { name: 'Manufacturer', exact: true })).toHaveFocus();
  expect(screen.getByRole('button', { name: 'Model', exact: true })).toHaveAttribute('aria-expanded', 'false');
});

it('drops hidden selections and resets column filters when creating a new draft', async () => {
  const remove = vi.fn(); await open({ onDelete: remove });
  fireEvent.mouseDown(document.querySelector('tr[data-instrument-id="one"] .cell-description'));
  const menu = filter('Status'); check(menu, 'Local'); done(menu);
  fireEvent.keyDown(window, { key: 'Delete' });
  expect(screen.queryByRole('alertdialog')).toBeNull();
  expect(remove).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Add instrument' }));
  expect(trigger()).not.toHaveClass('is-filtered');
  expect(document.querySelector('.inline-sync-badge--red')).toBeInTheDocument();
});

it('keeps independent filters for the library and review inbox', async () => {
  axios.get.mockResolvedValue({ data: { canValidate: true, reviews: instruments.slice(0, 2).map(row => ({ ...row, scope: 'pending' })) } });
  await open();
  const status = filter('Status'); check(status, 'Select all Status values'); check(status, 'Shared'); done(status);
  fireEvent.click(screen.getByRole('button', { name: 'Validation inbox' }));
  await screen.findByRole('region', { name: 'Pending instrument validations' });
  expect(rows()).toEqual(['review-two', 'review-one']);
  const description = filter(); fireEvent.click(description.getByRole('button', { name: 'Model', exact: true }));
  check(description, 'M10'); done(description);
  expect(rows()).toEqual(['review-two']);
  fireEvent.click(screen.getByRole('button', { name: 'Validation inbox' }));
  await waitFor(() => expect(rows()).toEqual(['three', 'four']));
  fireEvent.click(screen.getByRole('button', { name: 'Validation inbox' }));
  await waitFor(() => expect(rows()).toEqual(['review-two']));
});
