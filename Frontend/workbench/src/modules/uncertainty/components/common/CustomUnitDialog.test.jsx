import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import CustomUnitDialog from './CustomUnitDialog';

it('inserts a unit at the selected expression segment and keeps the text ready for further editing', async () => {
  const choose = vi.fn();
  render(<CustomUnitDialog isOpen onClose={vi.fn()} onSelect={choose} />);
  const expression = screen.getByRole('textbox', { name: 'Unit expression' });
  fireEvent.change(expression, { target: { value: 'ft/s' } });
  expression.setSelectionRange(0, 2);
  fireEvent.click(screen.getByRole('button', { name: 'Unit to insert' }));
  fireEvent.click(screen.getByRole('option', { name: 'm', exact: true }));
  fireEvent.click(screen.getByRole('button', { name: 'Insert unit' }));
  expect(expression).toHaveValue('m/s');
  await waitFor(() => expect(expression.selectionStart).toBe(1));
  expect(expression).toHaveFocus();
  fireEvent.click(screen.getByRole('button', { name: 'Use unit' }));
  expect(choose).toHaveBeenCalledWith('m/s');
});

it('blocks invalid expressions, clears the draft, and closes on Escape without dismissing the parent editor', () => {
  const close = vi.fn(), choose = vi.fn(), parentEscape = vi.fn();
  document.addEventListener('keydown', parentEscape);
  try {
    render(<CustomUnitDialog isOpen onClose={close} onSelect={choose} />);
    const expression = screen.getByRole('textbox', { name: 'Unit expression' });
    expect(screen.getByRole('button', { name: 'Use unit' })).toBeDisabled();
    fireEvent.change(expression, { target: { value: 'm/(' } });
    expect(expression).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByText('Check the units and operators.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Clear expression' }));
    expect(expression).toHaveValue('');
    expect(expression).toHaveFocus();
    const picker = screen.getByRole('button', { name: 'Unit to insert' });
    fireEvent.click(picker);
    fireEvent.keyDown(screen.getByRole('listbox', { name: 'Unit to insert' }), { key: 'Escape' });
    expect(screen.queryByRole('listbox', { name: 'Unit to insert' })).not.toBeInTheDocument();
    expect(picker).toHaveFocus();
    expect(close).not.toHaveBeenCalled();
    expect(parentEscape).not.toHaveBeenCalled();
    fireEvent.keyDown(expression, { key: 'Escape' });
    expect(close).toHaveBeenCalledOnce();
    expect(parentEscape).not.toHaveBeenCalled();
    expect(choose).not.toHaveBeenCalled();
  } finally { document.removeEventListener('keydown', parentEscape); }
});
