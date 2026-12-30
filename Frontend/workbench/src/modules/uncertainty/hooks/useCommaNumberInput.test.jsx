import React, { useState } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { expect, it } from 'vitest';
import useCommaNumberInput from './useCommaNumberInput';

function Fixture() {
  useCommaNumberInput();
  const [value, setValue] = useState('');
  const [note, setNote] = useState('');
  return <><input aria-label="Value" inputMode="decimal" value={value} onChange={event => setValue(event.target.value)} />
    <input aria-label="Note" value={note} onChange={event => setNote(event.target.value)} /></>;
}

it('accepts numbers with thousands separators in numeric fields only', () => {
  render(<Fixture />);
  fireEvent.input(screen.getByLabelText('Value'), { target: { value: '1,234,567.8' } });
  expect(screen.getByLabelText('Value')).toHaveValue('1234567.8');
  fireEvent.input(screen.getByLabelText('Note'), { target: { value: 'Lot 1,234' } });
  expect(screen.getByLabelText('Note')).toHaveValue('Lot 1,234');
});
