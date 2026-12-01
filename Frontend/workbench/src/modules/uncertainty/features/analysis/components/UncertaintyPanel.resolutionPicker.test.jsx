import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import UncertaintyPanel, { getBudgetTmdeResolutionOptions } from './UncertaintyPanel';

const dmm = { id: 'dmm', instrument: { functions: [
  { id: 'a', name: 'Current', ranges: [{ id: 'amps', min: 0, max: 10, unit: 'A', resolution: 0.01 }] },
  { id: 'v', name: 'DC Voltage', ranges: [
    { id: 'blank', min: 0, max: 100, unit: 'V', resolution: '' },
    { id: 'volts', min: 0, max: 100, unit: 'V', measuringResolution: '', resolution: 0.1 },
    { id: 'large', min: 0, max: 1000, unit: 'V', resolution: 1 },
  ] },
] } };
describe('TMDE resolution picker', () => {
  it('adds 1 mm resolution at a 5 m point and stores the uncertainty-first instrument label', () => {
    const tmde = { id: 'rule', name: 'Reference rule', instrument: { functions: [{ name: 'Length', ranges: [{ id: 'r', min: 0, max: 10, unit: 'm', resolution: 1, resolutionUnit: 'mm' }] }] } };
    const point = { id: 'point', measurementType: 'direct', testPointInfo: { parameter: { name: 'Length', value: 5, unit: 'm' } }, components: [] };
    const update = vi.fn();
    render(<UncertaintyPanel testPointData={point} sessionData={{ id: 'session', uuts: [], tmdes: [tmde], testPoints: [point], measurementAreas: [], uncReq: {} }}
      uutNominal={point.testPointInfo.parameter} tmdeTolerancesData={[]} onUpdateTestPoint={update}
      calcResults={{ combined_uncertainty: 0, expanded_uncertainty: 0, k_value: 2, effective_dof: Infinity }} />);
    fireEvent.click(screen.getByRole('button', { name: 'Add component to budget' }));
    const section = document.querySelector('.budget-picker-section--tmde-resolution');
    expect(section).not.toBeNull();
    fireEvent.click(within(section).getByRole('button', { name: /Reference rule resolution 1 mm/ }));
    const component = update.mock.calls.at(-1)[0].components[0];
    expect(component.name).toBe('Resolution – Reference rule');
    expect(component.sourceTmdeId).toBe('rule');
    expect(component.isResolution).toBe(true);
    expect(component.value_native).toBeCloseTo(.001 / Math.sqrt(12), 7);
    expect(component.unit_native).toBe('m');
    expect(component.value).toBeCloseTo((.001 / Math.sqrt(12)) / 5 * 1e6, 7);
  });
  it('offers all compatible resolution ranges without requiring accuracy terms or matching the input name', () => {
    const options = getBudgetTmdeResolutionOptions([dmm], { name: 'V_in', value: 50, unit: 'V' });
    expect(options.map(o => o.value)).toEqual([0.1, 1]);
    expect(new Set(options.map(o => o.rangeKey)).size).toBe(2);
  });
  it('excludes incompatible dimensions and out-of-range specifications', () => {
    expect(getBudgetTmdeResolutionOptions([dmm], { value: 500, unit: 'V' }).map(o => o.value)).toEqual([1]);
    expect(getBudgetTmdeResolutionOptions([dmm], { value: 5, unit: 'm' })).toEqual([]);
  });
});
