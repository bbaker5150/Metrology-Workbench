import React from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import ContextMenu from './ContextMenu';

beforeEach(() => {
  vi.stubGlobal('innerWidth', 800);
  vi.stubGlobal('innerHeight', 600);
  vi.stubGlobal('scrollX', 40);
  vi.stubGlobal('scrollY', 100);
  vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockImplementation(function () {
    return this.classList.contains('context-menu') ? Math.min(240, parseFloat(this.style.maxWidth) || Infinity) : 0;
  });
  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(function () {
    return this.classList.contains('context-menu') ? Math.min(160, parseFloat(this.style.maxHeight) || Infinity) : 0;
  });
});
afterEach(() => {
  document.documentElement.style.zoom = '';
  document.body.style.zoom = '';
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});
const items = [{ label: 'Copy instrument', action: vi.fn() }];

it('keeps legacy page coordinates while instrument viewport coordinates ignore document scrolling', () => {
  const { rerender } = render(<ContextMenu menu={{ x: 300, y: 250, items }} onClose={vi.fn()} />);
  expect(screen.getByRole('menu')).toHaveStyle({ left: '260px', top: '150px' });
  rerender(<ContextMenu menu={{ x: 300, y: 250, items }} coordinateSpace="viewport" onClose={vi.fn()} />);
  expect(screen.getByRole('menu')).toHaveStyle({ left: '300px', top: '250px' });
});

it.each([.9, 1, 1.25])('keeps a corner menu inside the visible viewport at document zoom %s', zoom => {
  document.documentElement.style.zoom = String(zoom);
  render(<ContextMenu menu={{ x: 795, y: 595, items }} coordinateSpace="viewport" onClose={vi.fn()} />);
  const menu = screen.getByRole('menu');
  expect(parseFloat(menu.style.left) * zoom + 240 * zoom).toBeCloseTo(792);
  expect(parseFloat(menu.style.top) * zoom + 160 * zoom).toBeCloseTo(592);
  expect(parseFloat(menu.style.maxHeight) * zoom).toBeCloseTo(584);
});

it('refits long menus when the viewport becomes smaller than their natural size', () => {
  render(<ContextMenu menu={{ x: 795, y: 595, items }} coordinateSpace="viewport" onClose={vi.fn()} />);
  vi.stubGlobal('innerWidth', 180);
  vi.stubGlobal('innerHeight', 120);
  fireEvent(window, new Event('resize'));
  expect(screen.getByRole('menu')).toHaveStyle({ left: '8px', top: '8px', minWidth: '164px', maxWidth: '164px', maxHeight: '104px' });
});

it('exposes keyboard actions, skips disabled items and does not invoke disabled actions', () => {
  const copy = vi.fn(), disabled = vi.fn(), remove = vi.fn(), close = vi.fn();
  render(<ContextMenu menu={{ x: 300, y: 250, items: [
    { label: 'Copy', action: copy }, { label: 'Unavailable', action: disabled, disabled: true },
    { type: 'divider' }, { label: 'Remove', action: remove },
  ] }} onClose={close} />);
  expect(screen.getByRole('menuitem', { name: 'Copy' })).toHaveFocus();
  fireEvent.click(screen.getByRole('menuitem', { name: 'Unavailable' }));
  expect(disabled).not.toHaveBeenCalled();
  expect(close).not.toHaveBeenCalled();
  fireEvent.keyDown(document.activeElement, { key: 'ArrowDown' });
  expect(screen.getByRole('menuitem', { name: 'Remove' })).toHaveFocus();
  fireEvent.keyDown(document.activeElement, { key: 'Enter' });
  expect(remove).toHaveBeenCalledOnce();
  expect(close).toHaveBeenCalledOnce();
});

it('closes an open menu on Escape without intercepting Escape when closed', () => {
  const close = vi.fn();
  const { rerender } = render(<ContextMenu menu={{ x: 300, y: 250, items }} onClose={close} />);
  expect(fireEvent.keyDown(screen.getByRole('menu'), { key: 'Escape' })).toBe(false);
  expect(close).toHaveBeenCalledOnce();
  rerender(<ContextMenu menu={null} onClose={close} />);
  expect(fireEvent.keyDown(document.body, { key: 'Escape' })).toBe(true);
  expect(close).toHaveBeenCalledOnce();
});
