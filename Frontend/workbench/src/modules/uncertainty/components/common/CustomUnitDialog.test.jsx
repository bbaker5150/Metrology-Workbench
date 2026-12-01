import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import CustomUnitDialog from './CustomUnitDialog';

const input = () => screen.getByRole('textbox', { name: 'Unit expression' });
const apply = () => screen.getByRole('button', { name: 'Use unit' });
const type = value => fireEvent.change(input(), { target: { value } });

it('starts with a focused equation field and one labeled action, then snaps typed text to editable KaTeX', async () => {
  const choose = vi.fn();
  render(<CustomUnitDialog isOpen onClose={vi.fn()} onSelect={choose} />);
  await waitFor(() => expect(input()).toHaveFocus());
  expect(screen.getAllByRole('button').map(button => button.getAttribute('aria-label') || button.textContent)).toEqual(['Close custom unit', 'Use unit']);
  expect(apply()).toBeDisabled();
  type('ft/s^2*(lb/lbf)');
  fireEvent.keyDown(input(), { key: 'Enter' });
  const preview = screen.getByRole('button', { name: 'Edit unit equation' });
  expect(preview.querySelector('.katex')).not.toBeNull();
  expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
  expect(choose).not.toHaveBeenCalled();
  await waitFor(() => expect(preview).toHaveFocus());
  fireEvent.click(preview);
  expect(input()).toHaveValue('ft/s^2*(lb/lbf)');
  await waitFor(() => expect(input()).toHaveFocus());
  fireEvent.click(apply());
  expect(choose).toHaveBeenCalledExactlyOnceWith('ft/s^2*(lb/lbf)');
});

it('snaps on blur without losing the apply action and saves the latest edited text', async () => {
  const choose = vi.fn();
  render(<CustomUnitDialog isOpen onClose={vi.fn()} onSelect={choose} />);
  await waitFor(() => expect(input()).toHaveFocus());
  type('(m/s)^-2');
  act(() => apply().focus());
  await waitFor(() => expect(screen.getByRole('button', { name: 'Edit unit equation' })).toBeInTheDocument());
  expect(apply()).toHaveFocus();
  fireEvent.click(screen.getByRole('button', { name: 'Edit unit equation' }));
  type('(m/s)^-3');
  fireEvent.click(apply());
  expect(choose).toHaveBeenCalledExactlyOnceWith('(m/s)^-3');
});

it('keeps incomplete or unknown units editable, explains the error, and allows correction', () => {
  const choose = vi.fn();
  render(<CustomUnitDialog isOpen onClose={vi.fn()} onSelect={choose} />);
  for (const value of ['m/(', 'notAUnit/s']) {
    type(value);
    fireEvent.keyDown(input(), { key: 'Enter' });
    expect(input()).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByRole('status').textContent).not.toBe('');
    expect(apply()).toBeDisabled();
    fireEvent.click(apply());
  }
  expect(choose).not.toHaveBeenCalled();
  type('m(ft/s^2)*(lb/lbf)');
  expect(input()).toHaveAttribute('aria-invalid', 'false');
  expect(apply()).toBeEnabled();
  type('');
  expect(apply()).toBeDisabled();
  expect(screen.getByRole('status')).toBeEmptyDOMElement();
});

it('keeps the exact draft through rerenders and clears it only when reopened', () => {
  const choose = vi.fn(), close = vi.fn();
  const { rerender } = render(<CustomUnitDialog isOpen onClose={close} onSelect={choose} />);
  type(' ft / s^2 * (lb/lbf) ');
  rerender(<CustomUnitDialog isOpen onClose={() => close()} onSelect={choose} />);
  expect(input()).toHaveValue(' ft / s^2 * (lb/lbf) ');
  fireEvent.keyDown(input(), { key: 'Enter' });
  fireEvent.click(screen.getByRole('button', { name: 'Edit unit equation' }));
  expect(input()).toHaveValue(' ft / s^2 * (lb/lbf) ');
  rerender(<CustomUnitDialog isOpen={false} onClose={close} onSelect={choose} />);
  rerender(<CustomUnitDialog isOpen onClose={close} onSelect={choose} />);
  expect(input()).toHaveValue('');
  expect(choose).not.toHaveBeenCalled();
});

it('handles Enter and Escape locally without submitting or dismissing the parent editor', () => {
  const close = vi.fn(), choose = vi.fn(), parentKey = vi.fn();
  document.addEventListener('keydown', parentKey);
  try {
    render(<CustomUnitDialog isOpen onClose={close} onSelect={choose} />);
    type('V/A');
    fireEvent.keyDown(input(), { key: 'Enter' });
    expect(parentKey).not.toHaveBeenCalled();
    fireEvent.keyDown(screen.getByRole('button', { name: 'Edit unit equation' }), { key: 'Escape' });
    expect(close).toHaveBeenCalledOnce();
    expect(choose).not.toHaveBeenCalled();
    expect(parentKey).not.toHaveBeenCalled();
  } finally { document.removeEventListener('keydown', parentKey); }
});

it.each([{ shiftKey: true }, { ctrlKey: true }, { altKey: true }, { metaKey: true }, { isComposing: true }, { keyCode: 229 }])('does not commit modifier or composition Enter (%j)', modifiers => {
  render(<CustomUnitDialog isOpen onClose={vi.fn()} onSelect={vi.fn()} />);
  type('V/A');
  fireEvent.keyDown(input(), { key: 'Enter', ...modifiers });
  expect(input()).toHaveValue('V/A');
  expect(screen.queryByRole('button', { name: 'Edit unit equation' })).not.toBeInTheDocument();
});
