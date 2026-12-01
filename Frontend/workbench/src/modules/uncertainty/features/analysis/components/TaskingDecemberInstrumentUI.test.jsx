import { useState } from 'react';
import { fireEvent, render, screen, within } from '@testing-library/react';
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

it('creates and reuses a session compound unit without closing the range editor', () => {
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
 fireEvent.click(screen.getByRole('button', { name: 'Edit as text' }));
 fireEvent.change(screen.getByRole('textbox', { name: 'Unit expression' }), { target: { value: 'ft/s^2*(lb/lbf)' } });
 fireEvent.click(screen.getByRole('button', { name: 'Use unit' }));
 expect(savedUnits).toEqual(['ft/s^2*(lb/lbf)']);
 expect(savedRange.unit).toBe('ft/s^2*(lb/lbf)');
 expect(screen.getByPlaceholderText('min')).toBeInTheDocument();
 expect(screen.getByRole('button', { name: 'Range unit base unit' })).toHaveFocus();
 fireEvent.click(screen.getByRole('button', { name: 'Another unit base unit' }));
 expect(screen.getByRole('option', { name: 'ft/s^2*(lb/lbf) Custom compound units' })).toBeInTheDocument();
});
