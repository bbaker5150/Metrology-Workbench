import { fireEvent, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import UncertaintyPanel from './UncertaintyPanel';

it('reorders from section names while leaving divider clicks available to dismiss editors', () => {
  const point = { id: 'p', measurementType: 'derived', equationString: 'x',
    variableMappings: {}, variableNominals: { x: { value: 1, unit: 'V' } }, components: [],
    testPointInfo: { parameter: { value: 1, unit: 'V' } } };
  const save = vi.fn();
  const { container } = render(<UncertaintyPanel testPointData={point}
    sessionData={{ id: 's', uuts: [], tmdes: [], testPoints: [point] }} onSessionSave={save}
    uutNominal={point.testPointInfo.parameter} calcResults={{ calculatedNominalValue: 1 }} tmdeTolerancesData={[]} />);
  const instruments = container.querySelector('[data-detail-section="instruments"]');
  const equation = container.querySelector('[data-detail-section="equation"]');
  const label = instruments.querySelector('.detail-workspace-section-label');
  const divider = instruments.querySelector('.detail-workspace-section-rule');
  expect(label).toHaveAttribute('draggable', 'true');
  expect(instruments).not.toHaveAttribute('draggable');
  expect(divider).not.toHaveAttribute('draggable');
  const transfer = { setData: vi.fn(), getData: () => 'instruments', types: ['text/plain'] };
  fireEvent.dragStart(divider, { dataTransfer: transfer });
  expect(transfer.setData).not.toHaveBeenCalled();
  fireEvent.click(divider);
  expect(save).not.toHaveBeenCalled();
  fireEvent.dragStart(label, { dataTransfer: transfer });
  expect(transfer.setData).toHaveBeenCalledWith('text/plain', 'instruments');
  fireEvent.dragEnter(equation, { dataTransfer: transfer });
  fireEvent.drop(equation, { dataTransfer: transfer });
  expect(save.mock.calls.at(-1)[0].detailSectionOrder).toEqual(['equation', 'instruments', 'budget', 'risk-distributions']);
  expect(screen.getByRole('button', { name: 'Collapse Instrument Tables section' })).toHaveAttribute('aria-expanded', 'true');
});
