import React, { useRef } from 'react';
import { act, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import useSidebarAutoWidths from './useSidebarAutoWidths';
import MeasurementAreaEmptyHint from '../components/common/MeasurementAreaEmptyHint';

afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

it.each([0.8, 1, 1.25])('keeps empty hints aligned during split-pane resizing at zoom %s without remeasuring cells', scale => {
  let panelWidth = 360;
  let notifyResize;
  const observe = vi.fn(), disconnect = vi.fn();
  vi.stubGlobal('ResizeObserver', class {
    constructor(callback) { notifyResize = callback; }
    observe = observe;
    disconnect = disconnect;
  });
  const isHint = node => node.matches('.measurement-area-empty-hint, .measurement-point-empty-hint');
  vi.spyOn(HTMLElement.prototype, 'getClientRects').mockReturnValue([{ width: 80 }]);
  vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockImplementation(function () {
    if (isHint(this) || this.matches('.instrument-panel-table-container')) return panelWidth;
    return this.matches('.measurement-area-empty-hint > span, .measurement-point-empty-hint > span') ? 24 : 80;
  });
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(() => panelWidth);
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function () {
    return this.matches('button')
      ? { left: 100 + (panelWidth - 38) * scale, width: 24 * scale }
      : { left: 100, width: panelWidth * scale };
  });
  const clone = vi.spyOn(Node.prototype, 'cloneNode');
  function Harness() {
    const root = useRef(null);
    const widths = useSidebarAutoWidths(root);
    return <div ref={root}><div className="results-sidebar" data-testid="sidebar">
      <div className="sidebar-area-entry"><button>Add area</button></div>
      <div className="instrument-panel-table-container"><MeasurementAreaEmptyHint /></div>
      <div className="measurement-group-container">
        <button className="function-point-add-button">Add point</button>
        <div className="measurement-point-empty-hint"><div>Click + to add a measurement point</div><span>↑</span></div>
        <div className="point-grid-item"><span data-sidebar-column="value">2.00 V</span></div>
      </div>
      <output>{widths.value}</output>
    </div></div>;
  }
  const { unmount } = render(<Harness />);
  const sidebar = screen.getByTestId('sidebar');
  const hints = [...sidebar.querySelectorAll('.measurement-area-empty-hint, .measurement-point-empty-hint')];
  expect(observe).toHaveBeenCalledWith(sidebar);
  expect(clone).toHaveBeenCalledOnce();
  clone.mockClear();
  const viewportWidth = window.innerWidth;
  for (const width of [860, 240, 610]) {
    panelWidth = width;
    act(() => notifyResize([{ target: sidebar }]));
    hints.forEach(hint => {
      expect(parseFloat(hint.style.getPropertyValue('--hint-arrow-left'))).toBeCloseTo(width - 26, 8);
      expect(parseFloat(hint.style.getPropertyValue('--hint-content-right'))).toBeCloseTo(46, 8);
    });
    expect(window.innerWidth).toBe(viewportWidth);
    expect(clone).not.toHaveBeenCalled();
  }
  unmount();
  expect(disconnect).toHaveBeenCalledOnce();
  panelWidth = 900;
  notifyResize([{ target: sidebar }]);
  expect(parseFloat(hints[0].style.getPropertyValue('--hint-arrow-left'))).toBeCloseTo(584, 8);
});
