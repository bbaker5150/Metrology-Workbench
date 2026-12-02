import { useState } from 'react';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { EditableDescriptionCell, RangeCell, UnitSelect } from './UncertaintyPanel';
import BiasValueEditor from '../../../components/common/BiasValueEditor';
import SessionUnitsProvider from '../../../context/SessionUnitsContext';
import { biasInUnit } from '../../../utils/measurementBias';

it('shows instrument suggestions only after typing and uses status icons without a heading or fallback area label', () => {
 const instruments = ['validated', 'local', 'pending'].map(scope => ({ id: scope, scope, description: `Test ${scope}`, ranges: [{ id: 'r', min: 0, max: 10, unit: 'A' }] }));
 render(<EditableDescriptionCell instruments={instruments} onPickLibrary={vi.fn()} onCommit={vi.fn()} />);
 fireEvent.click(screen.getByRole('button', { name: 'Click to add description' }));
 expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
 fireEvent.change(screen.getByPlaceholderText('Name'), { target: { value: 'Test' } });
 const menu = screen.getByRole('listbox', { name: 'Choose instrument' });
 expect(menu.closest('.inline-desc-search').querySelector('.instrument-menu-heading')).toBeNull();
 expect(within(menu).queryByText('Measurement')).not.toBeInTheDocument();
 expect(within(menu).getByRole('img', { name: 'Validated shared' })).toBeInTheDocument();
 expect(within(menu).getByRole('img', { name: 'My library' })).toBeInTheDocument();
 expect(within(menu).getByRole('img', { name: 'Awaiting validation' })).toBeInTheDocument();
 fireEvent.change(screen.getByPlaceholderText('Name'), { target: { value: '' } });
 expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
});

it.each(['Range UUT bias', 'Range TMDE bias'])('stores and calculates %s in the selected SI prefix', label => {
 let stored;
 function Harness() {
  const [spec, setSpec] = useState({ value: '-2', unit: 'A', corrected: false }); stored = spec;
  return <BiasValueEditor label={label} value={spec} unit="A" onChange={setSpec} />;
 }
 render(<Harness />);
 fireEvent.click(screen.getByRole('button', { name: `${label} prefix` }));
 fireEvent.click(screen.getByRole('option', { name: /^Milli m 10/ }));
 expect(stored).toMatchObject({ value: '-2', unit: 'mA', kind: 'absolute', corrected: false });
 expect(biasInUnit(stored, { value: 5, unit: 'A' })).toBeCloseTo(-.002);
 fireEvent.click(screen.getByRole('button', { name: `${label} units` }));
 fireEvent.click(screen.getByRole('option', { name: '%' }));
 expect(screen.queryByRole('button', { name: `${label} prefix` })).not.toBeInTheDocument();
 fireEvent.click(screen.getByRole('button', { name: `${label} units` }));
 fireEvent.click(screen.getByRole('option', { name: 'A', exact: true }));
 expect(stored.unit).toBe('mA');
});

it.each(['ft/s^2*(lb/lbf)', '(m/s)^-2'])('types and reuses %s without closing the range editor', async expression => {
 let expectedExpression = expression;
 let savedUnits;
 let savedRange;
 function Harness() {
  const [units, setUnits] = useState([]); savedUnits = units;
  const [range, setRange] = useState({ id: 'r', min: 0, max: 10, unit: 'm' }); savedRange = range;
  return <SessionUnitsProvider units={units} onChange={setUnits}>
   <RangeCell ranges={[range]} activeRange={range} editable onEditUnit={unit => setRange(previous => ({ ...previous, unit }))} />
   <UnitSelect ariaLabel="Another unit" onChange={vi.fn()} />
  </SessionUnitsProvider>;
 }
 render(<Harness />);
 fireEvent.click(screen.getByTitle('Edit range'));
 fireEvent.click(screen.getByRole('button', { name: 'Range unit base unit' }));
 fireEvent.click(screen.getByRole('button', { name: 'Custom' }));
 const field = screen.getByRole('combobox', { name: 'Unit expression' });
 await waitFor(() => expect(field).toHaveFocus());
 expect(screen.queryByRole('button', { name: 'Edit as text' })).not.toBeInTheDocument();
 expect(screen.queryByRole('button', { name: 'Multiply' })).not.toBeInTheDocument();
 if (expression === 'ft/s^2*(lb/lbf)') {
  fireEvent.change(field, { target: { value: 'ft/s^2*(lb/l' } });
  const menu = await screen.findByRole('listbox', { name: 'Unit suggestions' });
  const suggestion = within(menu).getByRole('option', { name: /^lbf(?:\s|$)/ });
  fireEvent.mouseDown(suggestion);
  fireEvent.click(suggestion);
  await waitFor(() => expect(field).toHaveValue('ft/s^2*(lb/lbf'));
  expect(field).toHaveFocus();
  expect(screen.getByPlaceholderText('min')).toBeInTheDocument();
 }
 fireEvent.change(field, { target: { value: expression } });
 fireEvent.mouseDown(document.body);
 act(() => field.blur());
 fireEvent.mouseUp(document.body);
 fireEvent.click(document.body);
 fireEvent.click(await screen.findByRole('button', { name: 'Edit unit equation' }));
 expect(screen.getByRole('dialog', { name: 'Custom unit' })).toBeInTheDocument();
 expect(screen.getByPlaceholderText('min')).toBeInTheDocument();
 fireEvent.keyDown(screen.getByRole('combobox', { name: 'Unit expression' }), { key: 'Enter' });
 const preview = await screen.findByRole('button', { name: 'Edit unit equation' });
 expect(screen.getByRole('group', { name: 'Unit equation' }).querySelector('.katex')).not.toBeNull();
 expect(savedUnits).toEqual([]);
 expect(savedRange.unit).toBe('m');
 if (expression === 'ft/s^2*(lb/lbf)') {
  fireEvent.click(await screen.findByRole('button', { name: 'Change unit 2: lb' }));
  fireEvent.change(await screen.findByPlaceholderText('Search units...'), { target: { value: 'kg' } });
  fireEvent.keyDown(screen.getByPlaceholderText('Search units...'), { key: 'Enter' });
  await screen.findByRole('button', { name: 'Change unit 2: kg' });
  expect(screen.getByPlaceholderText('min')).toBeInTheDocument();
  expectedExpression = 'ft/s^2*(kg/lbf)';
 }
 fireEvent.click(preview);
 expect(screen.getByRole('combobox', { name: 'Unit expression' })).toHaveValue(expectedExpression);
 fireEvent.click(screen.getByRole('button', { name: 'Use unit' }));
 expect(savedUnits).toEqual([expectedExpression]);
 expect(savedRange.unit).toBe(expectedExpression);
 expect(screen.getByPlaceholderText('min')).toBeInTheDocument();
 expect(screen.getByRole('button', { name: 'Range unit base unit' })).toHaveFocus();
 fireEvent.click(screen.getByRole('button', { name: 'Another unit base unit' }));
 expect(screen.getByRole('option', { name: `${expectedExpression} Custom unit` })).toBeInTheDocument();
});
