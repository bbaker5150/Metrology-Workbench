import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import CustomUnitDialog from './CustomUnitDialog';

const input = () => screen.getByRole('combobox', { name: 'Unit expression' });
const apply = () => screen.getByRole('button', { name: 'Use unit' });
const type = value => fireEvent.change(input(), { target: { value } });

it('starts with a focused equation field and one labeled action, then snaps typed text to editable KaTeX', async () => {
  const choose = vi.fn();
  render(<CustomUnitDialog isOpen onClose={vi.fn()} onSelect={choose} />);
  await waitFor(() => expect(input()).toHaveFocus());
  expect(screen.getByRole('dialog', { name: 'Custom unit' })).toBeInTheDocument();
  expect(screen.queryByText('Equation', { exact: true })).not.toBeInTheDocument();
  expect(screen.getAllByRole('button').map(button => button.getAttribute('aria-label') || button.textContent)).toEqual(['Close custom unit', 'Use unit']);
  expect(apply()).toBeDisabled();
  type('ft/s^2*(lb/lbf)');
  fireEvent.keyDown(input(), { key: 'Enter' });
  const preview = screen.getByRole('button', { name: 'Edit unit equation' });
  expect(screen.getByRole('group', { name: 'Unit equation' }).querySelector('.katex')).not.toBeNull();
  expect(screen.queryByRole('combobox', { name: 'Unit expression' })).not.toBeInTheDocument();
  expect(choose).not.toHaveBeenCalled();
  expect(screen.getAllByRole('button', { name: /^Change unit / })).toHaveLength(3);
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

it('exposes three independent unit factors and opens the standard searchable picker from the first factor', async () => {
  const choose = vi.fn();
  render(<CustomUnitDialog isOpen onClose={vi.fn()} onSelect={choose} />);
  type('ft/s^2*(lb/lbf)');
  fireEvent.keyDown(input(), { key: 'Enter' });
  await screen.findByRole('button', { name: 'Change unit 1: ft/s²' });
  expect(screen.getAllByRole('button', { name: /^Change unit / }).map(button => button.getAttribute('aria-label')).sort())
    .toEqual(['Change unit 1: ft/s²', 'Change unit 2: lb', 'Change unit 3: lbf']);
  const anchor = screen.getByRole('button', { name: 'Change unit 1: ft/s²' });
  fireEvent.click(anchor);
  let search = await screen.findByPlaceholderText('Search units...');
  expect(anchor.isConnected).toBe(true);
  expect(screen.getByRole('button', { name: 'Change unit 1: ft/s²' })).toBe(anchor);
  fireEvent.click(anchor);
  await waitFor(() => expect(screen.queryByRole('listbox')).not.toBeInTheDocument());
  fireEvent.click(anchor);
  search = await screen.findByPlaceholderText('Search units...');
  await act(() => new Promise(resolve => requestAnimationFrame(resolve)));
  expect(search).toHaveFocus();
  expect(screen.getByRole('listbox', { name: 'Equation unit 1' }).closest('.inline-unit-menu')).not.toBeNull();
  fireEvent.change(search, { target: { value: 'm/s^2' } });
  expect(within(screen.getByRole('listbox', { name: 'Equation unit 1' })).getAllByRole('option')[0]).toHaveTextContent('m/s²');
  fireEvent.keyDown(search, { key: 'Enter' });
  const updated = await screen.findByRole('button', { name: 'Change unit 1: m/s²' });
  await waitFor(() => expect(updated).toHaveFocus());
  expect(screen.getByRole('button', { name: 'Change unit 2: lb' })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Change unit 3: lbf' })).toBeInTheDocument();
  expect(choose).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Edit unit equation' }));
  expect(input()).toHaveValue('(m/s^2)*(lb/lbf)');
  fireEvent.click(apply());
  expect(choose).toHaveBeenCalledExactlyOnceWith('(m/s^2)*(lb/lbf)');
});

it('changes only the selected occurrence and supports prefixed units through the same search menu', async () => {
  render(<CustomUnitDialog isOpen onClose={vi.fn()} onSelect={vi.fn()} />);
  type('m*m*m');
  fireEvent.keyDown(input(), { key: 'Enter' });
  const second = await screen.findByRole('button', { name: 'Change unit 2: m' });
  fireEvent.keyDown(second, { key: 'Enter' });
  const search = await screen.findByPlaceholderText('Search units...');
  fireEvent.change(search, { target: { value: 'km' } });
  fireEvent.keyDown(search, { key: 'Enter' });
  await screen.findByRole('button', { name: 'Change unit 2: km' });
  expect(screen.getByRole('button', { name: 'Change unit 1: m' })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Change unit 3: m' })).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Edit unit equation' }));
  expect(input()).toHaveValue('m*km*m');
  type('ft/s^2*(lb/lbf)');
  fireEvent.keyDown(input(), { key: 'Enter' });
  fireEvent.click(await screen.findByRole('button', { name: 'Change unit 1: ft/s²' }));
  fireEvent.change(await screen.findByPlaceholderText('Search units...'), { target: { value: 'm(ft/s^2)' } });
  fireEvent.keyDown(screen.getByPlaceholderText('Search units...'), { key: 'Enter' });
  await screen.findByRole('button', { name: 'Change unit 1: m(ft/s²)' });
  fireEvent.click(screen.getByRole('button', { name: 'Edit unit equation' }));
  expect(input()).toHaveValue('m(ft/s^2)*(lb/lbf)');
});

it('closes the factor dropdown before the composer on Escape and restores factor focus', async () => {
  const close = vi.fn(), choose = vi.fn(), parentKey = vi.fn();
  document.addEventListener('keydown', parentKey);
  try {
    render(<CustomUnitDialog isOpen onClose={close} onSelect={choose} />);
    type('ft/s^2*(lb/lbf)');
    fireEvent.keyDown(input(), { key: 'Enter' });
    const factor = await screen.findByRole('button', { name: 'Change unit 2: lb' });
    fireEvent.click(factor);
    fireEvent.keyDown(await screen.findByPlaceholderText('Search units...'), { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('listbox')).not.toBeInTheDocument());
    expect(close).not.toHaveBeenCalled();
    await waitFor(() => expect(screen.getByRole('button', { name: 'Change unit 2: lb' })).toHaveFocus());
    fireEvent.keyDown(screen.getByRole('button', { name: 'Change unit 2: lb' }), { key: 'Escape' });
    expect(close).toHaveBeenCalledOnce();
    expect(choose).not.toHaveBeenCalled();
    expect(parentKey).not.toHaveBeenCalled();
  } finally { document.removeEventListener('keydown', parentKey); }
});

it('restores focus when a replacement combines two occurrences into one registered compound unit', async () => {
  render(<CustomUnitDialog isOpen onClose={vi.fn()} onSelect={vi.fn()} />);
  type('ft/A');
  fireEvent.keyDown(input(), { key: 'Enter' });
  fireEvent.click(await screen.findByRole('button', { name: 'Change unit 2: A' }));
  fireEvent.change(await screen.findByPlaceholderText('Search units...'), { target: { value: 's' } });
  fireEvent.keyDown(screen.getByPlaceholderText('Search units...'), { key: 'Enter' });
  await waitFor(() => expect(screen.getByRole('button', { name: 'Change unit 1: ft/s' })).toHaveFocus());
  expect(screen.getAllByRole('button', { name: /^Change unit / })).toHaveLength(1);
  fireEvent.click(screen.getByRole('button', { name: 'Edit unit equation' }));
  expect(input()).toHaveValue('ft/s');
});

it('distinguishes uppercase and lowercase prefixes during keyboard search', async () => {
  render(<CustomUnitDialog isOpen onClose={vi.fn()} onSelect={vi.fn()} />);
  type('V*V');
  fireEvent.keyDown(input(), { key: 'Enter' });
  for (const symbol of ['MV', 'mV']) {
    fireEvent.click(screen.getAllByRole('button', { name: /^Change unit 2:/ })[0]);
    const search = await screen.findByPlaceholderText('Search units...');
    fireEvent.change(search, { target: { value: symbol } });
    expect(within(screen.getByRole('listbox', { name: 'Equation unit 2' })).getAllByRole('option')[0].querySelector('span')).toHaveTextContent(symbol);
    fireEvent.keyDown(search, { key: 'Enter' });
    await screen.findByRole('button', { name: `Change unit 2: ${symbol}` });
    fireEvent.click(screen.getByRole('button', { name: 'Edit unit equation' }));
    expect(input()).toHaveValue(`V*${symbol}`);
    fireEvent.keyDown(input(), { key: 'Enter' });
  }
});

it('tabs through source order from a factor menu and dismisses on the dialog header without closing the tool', async () => {
  const close = vi.fn();
  render(<CustomUnitDialog isOpen onClose={close} onSelect={vi.fn()} />);
  type('ft/s^2*(lb/lbf)');
  fireEvent.keyDown(input(), { key: 'Enter' });
  fireEvent.click(await screen.findByRole('button', { name: 'Change unit 1: ft/s²' }));
  fireEvent.keyDown(await screen.findByPlaceholderText('Search units...'), { key: 'Tab' });
  await waitFor(() => expect(screen.getByRole('button', { name: 'Change unit 2: lb' })).toHaveFocus());
  fireEvent.keyDown(screen.getByRole('button', { name: 'Change unit 2: lb' }), { key: 'Tab' });
  await waitFor(() => expect(screen.getByRole('button', { name: 'Change unit 3: lbf' })).toHaveFocus());
  fireEvent.click(screen.getByRole('button', { name: 'Change unit 3: lbf' }));
  fireEvent.keyDown(await screen.findByPlaceholderText('Search units...'), { key: 'Tab' });
  await waitFor(() => expect(apply()).toHaveFocus());
  fireEvent.keyDown(apply(), { key: 'Tab', shiftKey: true });
  await waitFor(() => expect(screen.getByRole('button', { name: 'Change unit 3: lbf' })).toHaveFocus());
  fireEvent.keyDown(screen.getByRole('button', { name: 'Change unit 3: lbf' }), { key: 'Tab', shiftKey: true });
  await waitFor(() => expect(screen.getByRole('button', { name: 'Change unit 2: lb' })).toHaveFocus());
  fireEvent.click(screen.getByRole('button', { name: 'Change unit 1: ft/s²' }));
  fireEvent.keyDown(await screen.findByPlaceholderText('Search units...'), { key: 'Tab', shiftKey: true });
  await waitFor(() => expect(screen.getByRole('button', { name: 'Edit unit equation' })).toHaveFocus());
  fireEvent.click(screen.getByRole('button', { name: 'Change unit 2: lb' }));
  await screen.findByPlaceholderText('Search units...');
  fireEvent.mouseDown(screen.getByText('Custom unit'));
  await waitFor(() => expect(screen.queryByRole('listbox')).not.toBeInTheDocument());
  expect(screen.getByRole('group', { name: 'Unit equation' })).toBeInTheDocument();
  expect(close).not.toHaveBeenCalled();
});

it('suggests matching units while typing and inserts a pointer selection without leaving the raw editor', async () => {
  const choose = vi.fn();
  render(<CustomUnitDialog isOpen onClose={vi.fn()} onSelect={choose} />);
  await waitFor(() => expect(input()).toHaveFocus());
  type('ft/s^2*(lb/l');
  const suggestions = await screen.findByRole('listbox', { name: 'Unit suggestions' });
  expect(suggestions.closest('.inline-unit-menu')).not.toBeNull();
  expect(input()).toHaveFocus();
  expect(screen.queryByPlaceholderText('Search units...')).not.toBeInTheDocument();
  const options = within(suggestions).getAllByRole('option');
  expect(options.every(option => option.querySelector('span').textContent.toLowerCase().startsWith('l'))).toBe(true);
  const force = within(suggestions).getByRole('option', { name: /^lbf(?:\s|$)/ });
  fireEvent.mouseDown(force);
  fireEvent.click(force);
  await waitFor(() => expect(input()).toHaveValue('ft/s^2*(lb/lbf'));
  expect(input()).toHaveFocus();
  await waitFor(() => expect(input().selectionStart).toBe('ft/s^2*(lb/lbf'.length));
  expect(input().selectionEnd).toBe(input().selectionStart);
  expect(screen.queryByRole('listbox', { name: 'Unit suggestions' })).not.toBeInTheDocument();
  expect(screen.queryByRole('group', { name: 'Unit equation' })).not.toBeInTheDocument();
  expect(choose).not.toHaveBeenCalled();
  type('ft/s^2*(lb/lbf)');
  fireEvent.keyDown(input(), { key: 'Enter' });
  expect(await screen.findByRole('button', { name: 'Change unit 3: lbf' })).toBeInTheDocument();
});

it('uses arrow selection to replace only the caret token and keeps plain Enter available to preview', async () => {
  render(<CustomUnitDialog isOpen onClose={vi.fn()} onSelect={vi.fn()} />);
  await waitFor(() => expect(input()).toHaveFocus());
  const caret = 'ft/s^2*(lb'.length;
  fireEvent.change(input(), { target: { value: 'ft/s^2*(lb/lbf)', selectionStart: caret, selectionEnd: caret } });
  const suggestions = await screen.findByRole('listbox', { name: 'Unit suggestions' });
  const options = within(suggestions).getAllByRole('option');
  const forceIndex = options.findIndex(option => option.querySelector('span').textContent === 'lbf');
  expect(forceIndex).toBeGreaterThanOrEqual(0);
  for (let index = 0; index <= forceIndex; index += 1) fireEvent.keyDown(input(), { key: 'ArrowDown' });
  expect(input()).toHaveFocus();
  fireEvent.keyDown(input(), { key: 'Enter' });
  await waitFor(() => expect(input()).toHaveValue('ft/s^2*(lbf/lbf)'));
  await waitFor(() => expect(input().selectionStart).toBe('ft/s^2*(lbf'.length));
  expect(input()).toHaveFocus();
  fireEvent.keyDown(input(), { key: 'Enter' });
  expect(await screen.findByRole('group', { name: 'Unit equation' })).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Edit unit equation' }));
  type('lb');
  await screen.findByRole('listbox', { name: 'Unit suggestions' });
  fireEvent.keyDown(input(), { key: 'Enter' });
  expect(await screen.findByRole('button', { name: 'Change unit 1: lb' })).toBeInTheDocument();
});

it('dismisses typing suggestions before closing the composer and ignores operators, exponents, and composition', async () => {
  const close = vi.fn(), parentEscape = vi.fn();
  render(<div onKeyDown={event => { if (event.key === 'Escape') parentEscape(); }}>
    <CustomUnitDialog isOpen onClose={close} onSelect={vi.fn()} />
  </div>);
  await waitFor(() => expect(input()).toHaveFocus());
  for (const value of ['m/', 'm*', 'm^', 'm^-2']) {
    type(value);
    expect(screen.queryByRole('listbox', { name: 'Unit suggestions' })).not.toBeInTheDocument();
  }
  fireEvent.compositionStart(input());
  type('lb');
  expect(screen.queryByRole('listbox', { name: 'Unit suggestions' })).not.toBeInTheDocument();
  fireEvent.keyDown(input(), { key: 'ArrowDown', isComposing: true });
  fireEvent.keyDown(input(), { key: 'Enter', isComposing: true });
  fireEvent.keyDown(input(), { key: 'Escape', isComposing: true });
  expect(close).not.toHaveBeenCalled();
  expect(parentEscape).not.toHaveBeenCalled();
  expect(input()).toHaveValue('lb');
  fireEvent.compositionEnd(input());
  await screen.findByRole('listbox', { name: 'Unit suggestions' });
  fireEvent.keyDown(input(), { key: 'Escape' });
  expect(screen.queryByRole('listbox', { name: 'Unit suggestions' })).not.toBeInTheDocument();
  expect(close).not.toHaveBeenCalled();
  expect(input()).toHaveFocus();
  fireEvent.keyDown(input(), { key: 'Escape' });
  expect(close).toHaveBeenCalledOnce();
  expect(parentEscape).not.toHaveBeenCalled();
});

it('lets Tab leave the equation without accepting the highlighted suggestion', async () => {
  render(<CustomUnitDialog isOpen onClose={vi.fn()} onSelect={vi.fn()} />);
  await waitFor(() => expect(input()).toHaveFocus());
  type('lb');
  await screen.findByRole('listbox', { name: 'Unit suggestions' });
  fireEvent.keyDown(input(), { key: 'ArrowDown' });
  fireEvent.keyDown(input(), { key: 'ArrowDown' });
  fireEvent.keyDown(input(), { key: 'Tab' });
  expect(screen.queryByRole('listbox', { name: 'Unit suggestions' })).not.toBeInTheDocument();
  expect(input()).toHaveValue('lb');
  act(() => apply().focus());
  expect(await screen.findByRole('button', { name: 'Change unit 1: lb' })).toBeInTheDocument();
  expect(apply()).toHaveFocus();
});
