import { fireEvent, render, screen, within } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import CustomUnitDialog from './CustomUnitDialog';
import SessionUnitsProvider from '../../context/SessionUnitsContext';
import { parseCompoundUnit } from '../../utils/uncertaintyMath';

const chooseUnit = (position, name) => {
  fireEvent.click(screen.getByRole('button', { name: `Equation unit ${position} base unit` }));
  fireEvent.click(within(screen.getByRole('listbox', { name: `Equation unit ${position}` })).getByRole('option', { name }));
};

it('authors a grouped equation with selectable unit and prefix fields, snaps to KaTeX, and preserves edits', () => {
  const choose = vi.fn();
  render(<CustomUnitDialog isOpen onClose={vi.fn()} onSelect={choose} />);
  chooseUnit(1, /^ft\/s² Acceleration$/);
  fireEvent.click(screen.getByRole('button', { name: 'Multiply' }));
  fireEvent.click(screen.getByRole('button', { name: 'Group units' }));
  chooseUnit(4, /^lb Mass$/);
  fireEvent.click(screen.getByRole('button', { name: 'Equation unit 4 prefix' }));
  fireEvent.click(screen.getByRole('option', { name: /^Milli m 10/ }));
  fireEvent.click(screen.getByRole('button', { name: 'Divide' }));
  chooseUnit(6, /^lbf Force$/);
  fireEvent.click(screen.getByRole('button', { name: 'Preview equation' }));
  const preview = screen.getByRole('button', { name: 'Edit unit equation' });
  expect(preview.querySelector('.katex')).not.toBeNull();
  expect(screen.queryByRole('group', { name: 'Unit equation fields' })).not.toBeInTheDocument();
  fireEvent.click(preview);
  expect(screen.getByRole('button', { name: 'Equation unit 4 prefix' })).toHaveTextContent('m');
  fireEvent.click(screen.getByRole('button', { name: 'Use unit' }));
  expect(choose).toHaveBeenCalledWith('ft/s^2*(mlb/lbf)');
  expect(parseCompoundUnit(choose.mock.calls[0][0]).to_si).toBeCloseTo(parseCompoundUnit('ft/s^2*(lb/lbf)').to_si / 1000, 12);
});

it('pastes a prefixed equation, keeps menu Enter local, and handles nested Escape before its parent editor', () => {
  const close = vi.fn(), parentEscape = vi.fn();
  document.addEventListener('keydown', parentEscape);
  try {
    render(<CustomUnitDialog isOpen onClose={close} onSelect={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Edit as text' }));
    const expression = screen.getByRole('textbox', { name: 'Unit expression' });
    fireEvent.change(expression, { target: { value: 'm(ft/s^2)*(lb/lbf)' } });
    fireEvent.keyDown(expression, { key: 'Enter' });
    fireEvent.click(screen.getByRole('button', { name: 'Edit unit equation' }));
    expect(screen.getByRole('button', { name: 'Equation unit 1 prefix' })).toHaveTextContent('m');
    fireEvent.click(screen.getByRole('button', { name: 'Equation unit 1 base unit' }));
    const search = screen.getByPlaceholderText('Search units...');
    fireEvent.change(search, { target: { value: 'A' } });
    fireEvent.keyDown(search, { key: 'Enter' });
    expect(screen.getByRole('group', { name: 'Unit equation fields' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Equation unit 1 base unit' })).toHaveTextContent('A');
    const picker = screen.getByRole('button', { name: 'Equation unit 1 prefix' });
    fireEvent.click(picker);
    fireEvent.keyDown(screen.getByRole('listbox', { name: 'Equation unit 1 prefix' }), { key: 'Escape' });
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    expect(picker).toHaveFocus();
    expect(close).not.toHaveBeenCalled();
    expect(parentEscape).not.toHaveBeenCalled();
    fireEvent.keyDown(picker, { key: 'Escape' });
    expect(close).toHaveBeenCalledOnce();
    expect(parentEscape).not.toHaveBeenCalled();
  } finally { document.removeEventListener('keydown', parentEscape); }
});

it('blocks unfinished equations and resets back to an empty selectable field', () => {
  render(<CustomUnitDialog isOpen onClose={vi.fn()} onSelect={vi.fn()} />);
  expect(screen.getByRole('button', { name: 'Use unit' })).toBeDisabled();
  fireEvent.click(screen.getByRole('button', { name: 'Edit as text' }));
  const expression = screen.getByRole('textbox', { name: 'Unit expression' });
  fireEvent.change(expression, { target: { value: 'm/(' } });
  fireEvent.keyDown(expression, { key: 'Enter' });
  expect(expression).toHaveAttribute('aria-invalid', 'true');
  expect(screen.getByRole('button', { name: 'Use unit' })).toBeDisabled();
  fireEvent.click(screen.getByRole('button', { name: 'Clear expression' }));
  expect(screen.queryByRole('textbox', { name: 'Unit expression' })).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Equation unit 1 base unit' })).toHaveTextContent('Units');
});

it('keeps a saved compound field grouped when used as a denominator and powered', () => {
  const choose = vi.fn();
  render(<SessionUnitsProvider units={['V/A']} onChange={vi.fn()}><CustomUnitDialog isOpen onClose={vi.fn()} onSelect={choose} /></SessionUnitsProvider>);
  chooseUnit(1, /^m Length$/);
  fireEvent.click(screen.getByRole('button', { name: 'Divide' }));
  chooseUnit(3, /^V\/A Custom units$/);
  fireEvent.click(screen.getByRole('button', { name: 'Power' }));
  fireEvent.change(screen.getByRole('textbox', { name: 'Unit exponent 4' }), { target: { value: '-2' } });
  fireEvent.keyDown(screen.getByRole('textbox', { name: 'Unit exponent 4' }), { key: 'Enter' });
  expect(screen.getByRole('button', { name: 'Edit unit equation' }).querySelector('.katex')).not.toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Use unit' }));
  expect(choose).toHaveBeenCalledWith('m/(V/A)^-2');
});
