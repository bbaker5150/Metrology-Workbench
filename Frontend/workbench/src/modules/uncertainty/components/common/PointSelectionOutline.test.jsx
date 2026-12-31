import React from 'react';
import { act, render } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import PointSelectionOutline from './PointSelectionOutline';

it('skips geometry reads for hover but redraws immediately for selection and column changes', async () => {
  const bounds = vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function () {
    const left = this.dataset.sidebarColumn === 'value' ? 100 : 0;
    const width = this.hasAttribute('data-sidebar-column') ? 100 : 200;
    return { left, right: left + width, top: 0, bottom: 30, width, height: 30 };
  });
  const rects = vi.spyOn(Element.prototype, 'getClientRects').mockReturnValue([{}]);
  const offset = vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(200);
  let unmount;
  try {
    const view = render(<div className="measurement-point-list"><div>
      <div className="measurement-area-points"><div className="point-grid-item"
        style={{ gridTemplateAreas: '"section value"' }}>
        <span data-sidebar-column="section">Section</span><span data-sidebar-column="value">1</span>
      </div></div><PointSelectionOutline />
    </div></div>);
    unmount = view.unmount;
    const row = view.container.querySelector('.point-grid-item');
    const cell = row.firstElementChild;
    const overlay = view.container.querySelector('svg');
    expect(overlay.querySelectorAll('.point-column-guide')).toHaveLength(1);
    expect(overlay.querySelector('path')).toBeNull();
    bounds.mockClear();
    await act(async () => {
      cell.classList.add('is-cell-hovered', 'is-run-hovered');
      row.classList.add('is-point-row-hovered');
      row.style.setProperty('--point-hover-left', '100px');
      row.style.setProperty('--point-hover-right', '0px');
    });
    expect(bounds).not.toHaveBeenCalled();
    await act(async () => row.classList.add('active'));
    expect(bounds).toHaveBeenCalled();
    expect(overlay.querySelector('path').getAttribute('d')).toBeTruthy();
    bounds.mockClear();
    await act(async () => {
      cell.classList.remove('is-cell-hovered', 'is-run-hovered');
      row.classList.remove('is-point-row-hovered');
      row.style.removeProperty('--point-hover-left');
      row.style.removeProperty('--point-hover-right');
    });
    expect(bounds).not.toHaveBeenCalled();
    await act(async () => { row.style.gridTemplateColumns = '120px 80px'; });
    expect(bounds).toHaveBeenCalled();
    await act(async () => row.classList.remove('active'));
    expect(overlay.querySelector('path')).toBeNull();
    await act(async () => cell.classList.add('point-grouped-cell--highlighted'));
    expect(overlay.querySelector('path')).not.toBeNull();
  } finally {
    unmount?.(); bounds.mockRestore(); rects.mockRestore(); offset.mockRestore();
  }
});

it('remeasures only selection-changed rows and preserves exact outlines and column guides', async () => {
  const count = 80, columns = ['section', 'uut', 'value', 'low', 'high'];
  const originalTheme = document.body.className;
  let tallerRow = -1;
  const bounds = vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function () {
    const row = this.closest('.point-grid-item'), index = Number(row?.dataset.index || 0);
    const column = columns.indexOf(this.dataset.sidebarColumn);
    const left = column >= 0 ? column * 60 : 0;
    const top = row ? index * 30 + (tallerRow >= 0 && index > tallerRow ? 10 : 0) : 0;
    const width = column >= 0 ? 60 : 300;
    // Fixed viewport height means a row-height change cannot be detected from
    // the outer bounds alone; following row positions must still be refreshed.
    const height = row ? 30 + (index === tallerRow ? 10 : 0) : count * 30;
    return { left, right: left + width, top, bottom: top + height, width, height };
  });
  const rects = vi.spyOn(Element.prototype, 'getClientRects').mockReturnValue([{}]);
  const offset = vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(300);
  let unmount;
  try {
    const view = render(<div className="measurement-point-list"><div>
      <div className="measurement-area-points">{Array.from({ length: count }, (_, index) =>
        <div key={index} className={`point-grid-item${index === 0 ? ' active' : ''}`} data-index={index}
          style={{ gridTemplateAreas: '"section uut value low high"', '--sidebar-function-color': '#357b59' }}>
          {columns.map(column => <span key={column} data-sidebar-column={column}
            className={column === 'section' && index >= 2 && index <= 5 ? 'point-grouped-cell--highlighted' : ''}>{index}</span>)}
        </div>)}</div><PointSelectionOutline />
    </div></div>);
    unmount = view.unmount;
    const rows = [...view.container.querySelectorAll('.point-grid-item')], overlay = view.container.querySelector('svg');
    expect(bounds).toHaveBeenCalledTimes(1 + count * (columns.length + 1));
    expect(overlay.querySelectorAll('.point-column-guide')).toHaveLength(4);
    bounds.mockClear();
    await act(async () => { rows[0].classList.remove('active'); rows[40].classList.add('active'); });
    expect(bounds).toHaveBeenCalledTimes(1 + 2 * (columns.length + 1));
    const incremental = overlay.innerHTML;
    expect(overlay.querySelector('path').getAttribute('d')).toContain('1200');
    bounds.mockClear();
    await act(async () => {
      window.dispatchEvent(new Event('resize'));
      await new Promise(resolve => requestAnimationFrame(resolve));
    });
    expect(bounds).toHaveBeenCalledTimes(1 + count * (columns.length + 1));
    expect(overlay.innerHTML).toBe(incremental);
    bounds.mockClear();
    tallerRow = 40;
    await act(async () => rows[40].classList.add('table-highlight'));
    expect(bounds.mock.calls.length).toBeGreaterThanOrEqual(1 + count * (columns.length + 1));
    const resized = overlay.innerHTML;
    expect(resized).not.toBe(incremental);
    await act(async () => {
      window.dispatchEvent(new Event('resize'));
      await new Promise(resolve => requestAnimationFrame(resolve));
    });
    expect(overlay.innerHTML).toBe(resized);
    bounds.mockClear();
    await act(async () => rows[5].firstElementChild.classList.remove('point-grouped-cell--highlighted'));
    expect(bounds).toHaveBeenCalledTimes(1 + columns.length + 1);
    const changedGroup = overlay.innerHTML;
    await act(async () => {
      window.dispatchEvent(new Event('resize'));
      await new Promise(resolve => requestAnimationFrame(resolve));
    });
    expect(overlay.innerHTML).toBe(changedGroup);
    bounds.mockClear();
    // An edit inside one row reads that row, unless it moves or grows the rest.
    await act(async () => { rows[0].lastElementChild.firstChild.textContent = 'Longer edited value'; });
    expect(bounds).toHaveBeenCalledTimes(1 + columns.length + 1);
    bounds.mockClear();
    tallerRow = 0;
    await act(async () => { rows[0].lastElementChild.firstChild.textContent = 'Wrapped edited value'; });
    expect(bounds.mock.calls.length).toBeGreaterThanOrEqual(1 + count * (columns.length + 1));
    bounds.mockClear();
    await act(async () => {
      document.body.classList.toggle('dark-mode');
      await new Promise(resolve => requestAnimationFrame(resolve));
    });
    expect(bounds).toHaveBeenCalledTimes(1 + count * (columns.length + 1));
    bounds.mockClear();
    const scrollList = left => act(async () => {
      const list = view.container.querySelector('.measurement-point-list');
      if (left === undefined) list.scrollTop = 90; else list.scrollLeft = left;
      list.dispatchEvent(new Event('scroll'));
      await new Promise(resolve => requestAnimationFrame(resolve));
    });
    // Rows and outline scroll together; only sideways does sticky Value move.
    const beforeScroll = overlay.innerHTML;
    await scrollList();
    expect(bounds).not.toHaveBeenCalled();
    expect(overlay.innerHTML).toBe(beforeScroll);
    await scrollList(40);
    expect(bounds).toHaveBeenCalledTimes(1 + count * (columns.length + 1));
  } finally {
    unmount?.(); document.body.className = originalTheme;
    bounds.mockRestore(); rects.mockRestore(); offset.mockRestore();
  }
});
