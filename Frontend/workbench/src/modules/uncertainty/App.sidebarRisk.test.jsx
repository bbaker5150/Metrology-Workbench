import { setDeviceKeyOverride, userStorageKey } from "./utils/deviceKey";
import { biasFixture } from "./utils/measurementBias.fixtures";
import { getTmdePointColumns } from "./utils/pointTmdeColumns";
import React from "react";
import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { describe, expect, test, vi } from "vitest";
import {
  copyPointBudget,
  DEFAULT_SIDEBAR_COLUMN_ORDER,
  getConsecutiveSidebarCellGroup,
  getConsecutiveSidebarCellGroupDuringEdit,
  formatPointQualifier,
  getSessionPointColumns,
  getSidebarColumnMinWidth,
  getSidebarRiskColumnWidths,
  getSidebarGridTemplate,
  readUiSizingPreferences,
  getUutReassignmentPointIds,
  normalizeSidebarColumnOrder,
  pastePointBudget,
  SidebarPointItem,
} from "./App";

vi.mock("plotly.js-dist", () => ({ default: {} }));

test('retains column hover when crossing rows without rescanning or repainting the point list', () => {
  const { container } = render(<div className="sidebar-points-scroll-wrapper">
    {['a', 'b'].map(id => <SidebarPointItem key={id}
      point={{ id, testPointInfo: { parameter: { value: 1, unit: 'V' } } }}
      visibleColumns={{ value: true, section: true }} onSelect={vi.fn()} onSave={vi.fn()} />)}
  </div>);
  const list = container.firstChild;
  const cells = list.querySelectorAll('[data-sidebar-column="value"]');
  fireEvent.mouseOver(cells[0]);
  expect(cells[0]).toHaveClass('is-cell-hovered');
  expect(cells[1]).toHaveClass('is-cell-hovered');
  const query = vi.spyOn(list, 'querySelectorAll');
  fireEvent.mouseOut(cells[0], { relatedTarget: cells[1] });
  fireEvent.mouseOver(cells[1], { relatedTarget: cells[0] });
  expect(query).not.toHaveBeenCalled();
  expect(cells[1]).toHaveClass('is-cell-hovered');
  fireEvent.mouseOut(cells[1], { relatedTarget: document.body });
  expect(cells[0]).not.toHaveClass('is-cell-hovered');
  expect(cells[1]).not.toHaveClass('is-cell-hovered');
  query.mockRestore();
});

test('diagnostic hover highlights Value while each point retains its own information', () => {
  const select = vi.fn();
  const points = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];
  const diagnostics = [[{ category: 'input', message: 'Set the measurement value.' }],
    [{ category: 'warning', message: 'Range mismatch.' }], []];
  const { container } = render(<div className="sidebar-points-scroll-wrapper">
    {points.map((point, index) => <SidebarPointItem key={point.id}
      point={point} diagnostics={diagnostics[index]} visibleColumns={{ warningIcons: true }} onSelect={select} onSave={vi.fn()} />)}
  </div>);
  const cells = container.querySelectorAll('[data-sidebar-column="value"]');
  const input = within(cells[0]).getByRole('button', { name: 'Missing inputs: Set the measurement value.' });
  const warning = within(cells[1]).getByRole('button', { name: 'Calculation warning: Range mismatch.' });
  expect(cells[2].querySelector('.point-information')).toBeEmptyDOMElement();
  fireEvent.mouseOver(input);
  cells.forEach(cell => expect(cell).toHaveClass('is-cell-hovered'));
  fireEvent.mouseOut(input, { relatedTarget: cells[1] });
  fireEvent.mouseOver(cells[1], { relatedTarget: cells[0] });
  cells.forEach(cell => expect(cell).toHaveClass('is-cell-hovered'));
  fireEvent.mouseOver(cells[2]);
  cells.forEach(cell => expect(cell).toHaveClass('is-cell-hovered'));
  fireEvent.click(warning);
  expect(select).toHaveBeenCalledExactlyOnceWith(expect.anything(), points[1]);
  fireEvent.mouseOut(cells[2], { relatedTarget: document.body });
  cells.forEach(cell => expect(cell).not.toHaveClass('is-cell-hovered'));
});

test("column hover reaches the outer row edges and meets at the gap midpoint under zoom", () => {
  const { container } = render(<div className="sidebar-points-scroll-wrapper">
    <SidebarPointItem point={{ id: "a", testPointInfo: { parameter: { value: 1, unit: "V" } } }}
      visibleColumns={{ value: true, pfa: true }} columnOrder={["value", "pfa"]}
      onSelect={vi.fn()} onSave={vi.fn()} />
  </div>);
  const list = container.firstChild;
  const row = list.firstChild;
  const value = row.querySelector('[data-sidebar-column="value"]');
  const info = row.querySelector('[data-sidebar-column="pfa"]');
  row.style.columnGap = "4px";
  Object.defineProperty(row, "offsetWidth", { value: 146 });
  // At 50% zoom the 80px and 40px tracks occupy 40px and 20px on screen.
  row.getBoundingClientRect = () => ({ left: 10, right: 83, width: 73 });
  value.getBoundingClientRect = () => ({ left: 15.5, right: 55.5 });
  info.getBoundingClientRect = () => ({ left: 57.5, right: 77.5 });
  fireEvent.mouseOver(value);
  expect(list.style.getPropertyValue("--point-hover-left")).toBe("0px");
  expect(list.style.getPropertyValue("--point-hover-right")).toBe("93px");
  fireEvent.mouseOver(info);
  expect(list.style.getPropertyValue("--point-hover-left")).toBe("93px");
  expect(list.style.getPropertyValue("--point-hover-right")).toBe("146px");
  fireEvent.mouseOver(value);
  const query = vi.spyOn(list, 'querySelectorAll');
  value.getBoundingClientRect = () => ({ left: 15.5, right: 65.5 });
  fireEvent.mouseMove(value);
  expect(list.style.getPropertyValue("--point-hover-right")).toBe("113px");
  expect(query).not.toHaveBeenCalled();
  query.mockRestore();
});

test('hover covers row padding, gaps and every merged UUT member in visual column order', () => {
  const save = vi.fn();
  const { container } = render(<div className="sidebar-points-scroll-wrapper">
    {['a', 'b', 'c'].map((id, index) => <SidebarPointItem key={id}
      point={{ id, testPointInfo: { parameter: { value: 1, unit: 'V' } } }}
      uutName="Shared UUT" cellGroups={{ uut: { span: 3, isStart: index === 0, isEnd: index === 2, pointIds: ['a', 'b', 'c'] } }}
      visibleColumns={{ uut: true, value: true, pfa: true }} columnOrder={['value', 'uut', 'pfa']}
      onSelect={vi.fn()} onSave={save} />)}
  </div>);
  const list = container.firstChild;
  const rows = [...list.children];
  const bounds = (left, right, top, height = 8) => ({ left, right, width: right - left, top, bottom: top + height, height });
  rows.forEach((row, index) => {
    row.style.columnGap = '4px';
    Object.defineProperty(row, 'offsetWidth', { value: 246 });
    row.getBoundingClientRect = () => bounds(10, 133, 100 + index * 20, 20);
    const rects = { value: [15.5, 55.5], uut: [57.5, 107.5], pfa: [109.5, 127.5] };
    for (const cell of row.children) {
      const rect = rects[cell.dataset.sidebarColumn];
      if (rect) cell.getBoundingClientRect = () => bounds(...rect, 106 + index * 20);
    }
  });
  const expectColumn = key => {
    expect([...list.querySelectorAll('.is-cell-hovered')].map(cell => cell.dataset.sidebarColumn))
      .toEqual([key, key, key]);
  };
  // The event target remains the row while crossing tracks in its top padding.
  fireEvent.mouseMove(rows[1], { clientX: 11, clientY: 121 });
  expectColumn('value');
  rows.forEach(row => expect(row.querySelector('[data-sidebar-column="uut"]')).toHaveClass('is-run-hovered'));
  fireEvent.mouseMove(rows[1], { clientX: 56, clientY: 121 });
  expectColumn('value');
  fireEvent.mouseMove(rows[1], { clientX: 57, clientY: 121 });
  expectColumn('uut');
  fireEvent.mouseMove(rows[2], { clientX: 80, clientY: 159 });
  expectColumn('uut');
  expect(rows[2].querySelector('[data-sidebar-column="uut"]')).toHaveClass('point-grouped-cell--continuation', 'is-cell-hovered');
  fireEvent.mouseMove(rows[2], { clientX: 132, clientY: 159 });
  expectColumn('pfa');
  expect(rows[2].querySelector('[data-sidebar-column="pfa"]')).toHaveClass('is-cell-hovered');
  fireEvent.mouseOut(rows[2], { relatedTarget: document.body });
  expect(list.querySelector('.is-cell-hovered')).toBeNull();
  expect(list.querySelector('.is-run-hovered')).toBeNull();
  expect(save).not.toHaveBeenCalled();
});

test('hover prioritizes sticky Value without stealing the exposed part of a scrolled UUT track', () => {
  const { container } = render(<div className="sidebar-points-scroll-wrapper">
    <SidebarPointItem point={{ id: 'a' }} visibleColumns={{ uut: true, value: true, pfa: true }}
      columnOrder={['value', 'uut', 'pfa']} onSelect={vi.fn()} onSave={vi.fn()} />
  </div>);
  const list = container.firstChild, row = list.firstChild;
  const bounds = (left, right) => ({ left, right, width: right - left, top: 100, bottom: 120, height: 20 });
  Object.defineProperty(row, 'offsetWidth', { value: 270 });
  row.getBoundingClientRect = () => bounds(-20, 250);
  const rects = { uut: [-20, 180], value: [0, 80], pfa: [184, 250] };
  for (const cell of row.children) {
    const rect = rects[cell.dataset.sidebarColumn];
    if (rect) cell.getBoundingClientRect = () => bounds(...rect);
    if (cell.dataset.sidebarColumn === 'value') cell.style.position = 'sticky';
  }
  for (const [x, expected] of [[40, 'value'], [110, 'uut'], [150, 'uut'], [181, 'uut'], [183, 'pfa']]) {
    fireEvent.mouseMove(row, { clientX: x, clientY: 101 });
    expect(list.querySelector('.is-cell-hovered')?.dataset.sidebarColumn).toBe(expected);
  }
});

describe("measurement-point value editing", () => {
  test('migrates saved TMDE limits to named columns while preserving dynamic defaults, order and explicit hidden choices', () => {
    const session = {tmdes:[{id:'meter',name:'Meter'}]};
    const [limits,uncertainty] = getTmdePointColumns(session.tmdes);
    const migrated = getSessionPointColumns(session, {}, {sidebarColumns:{tmdeLow:true}});
    expect(migrated.columns).toMatchObject({tmdeLow:false,tmdeHigh:false,[limits.key]:true});
    const defaults = {columns:{[limits.key]:true,[uncertainty.key]:true},order:[uncertainty.key,'value',limits.key]};
    const restored = getSessionPointColumns(session, defaults, {sidebarColumns:{[limits.key]:false}});
    expect(restored.columns).toMatchObject({[limits.key]:false,[uncertainty.key]:true});
    expect(restored.order.slice(0,3)).toEqual(defaults.order);
    expect(getSidebarGridTemplate({[limits.key]:true,[uncertainty.key]:true},'80px',{[limits.key]:200},defaults.order))
      .toBe('minmax(160px, 1fr) 200px');
  });
  test('initializes AC-shunt columns after loading a session and preserves later user preferences', () => {
    const session = { testPoints: [{ testPointInfo: { acShuntSource: { sessionId: 1 } } }] };
    const defaults = { columns: { section: true, qualifier: false, value: false, warningIcons: true }, order: ['qualifier','section','value'] };
    const imported = getSessionPointColumns(session, defaults);
    expect(imported.columns).toMatchObject({ section:false, qualifier:true, value:true });
    expect(imported.columns).not.toHaveProperty('warningIcons');
    expect(imported.order[imported.order.indexOf('value') + 1]).toBe('qualifier');
    expect(getSessionPointColumns({}, defaults).columns).toMatchObject({section:true,qualifier:false,value:true});
    const reopened = getSessionPointColumns(session, defaults, { sidebarColumns: { section:true, qualifier:false, warningIcons:true }, sidebarColumnOrder: defaults.order });
    expect(reopened.columns).toMatchObject({section:true,qualifier:false,value:true});
    expect(reopened.order).not.toContain('warningIcons');
    expect(reopened.order.slice(0,3)).toEqual(defaults.order);
    expect(getSessionPointColumns({}, defaults, {sidebarColumns: {value: false}}).columns.value).toBe(false);
  });
  test('displays frequency units and retains numeric editing and matching bounds', () => {
    const saved = vi.fn();
    const qualifier = { value:1000,min:1000,max:1000,unit:'Hz',isSingleValue:true };
    const { container } = render(<SidebarPointItem point={{id:'shunt',testPointInfo:{qualifier,parameter:{value:10,unit:'A',qualifier}}}}
      isSelected visibleColumns={{qualifier:true}} onSelect={vi.fn()} onSave={saved}/>);
    expect(screen.getByText('1,000 Hz')).toBeInTheDocument();
    fireEvent.mouseDown(container.querySelector('.point-qualifier [data-point-editor-trigger]'),{button:0});
    const input = container.querySelector('input');
    expect(input.value).toBe('1000');
    fireEvent.change(input,{target:{value:'3000'}});
    fireEvent.blur(input);
    const info = saved.mock.calls[0][0].testPointInfo;
    expect(info.qualifier).toMatchObject({value:'3000',min:'3000',max:'3000',unit:'Hz'});
    expect(info.parameter.qualifier).toEqual(info.qualifier);
    expect(formatPointQualifier({value:'1,000 Hz',unit:'Hz'})).toBe('1,000 Hz');
    expect(formatPointQualifier({value:0,unit:'Hz'})).toBe('0 Hz');
    expect(formatPointQualifier({value:'',unit:'Hz'})).toBe('');
    const points = [{id:1,qualifier},{id:2,qualifier:{...qualifier,unit:'kHz'}}];
    expect(getConsecutiveSidebarCellGroup(points,0,p=>formatPointQualifier(p.qualifier)).span).toBe(1);
  });
  test.each(['', 'Saved value', 0])('switches unchanged Section and Qualifier inputs without saving or recalculating: %j', value => {
    const saved = vi.fn();
    const { container } = render(<SidebarPointItem point={{ id: 'no-op', section: value,
      testPointInfo: { qualifier: { value } } }} isSelected visibleColumns={{ section: true, qualifier: true }}
      onSelect={vi.fn()} onSave={saved} />);
    for (const field of ['section', 'qualifier', 'section', 'qualifier']) {
      fireEvent.mouseDown(container.querySelector(`.point-${field} [data-point-editor-trigger]`), { button: 0 });
      expect(container.querySelector(`.point-${field} input`)).toHaveFocus();
    }
    fireEvent.blur(container.querySelector('input'));
    expect(saved).not.toHaveBeenCalled();
  });

  const pointEditorSelectors = {
    section: '.point-section .point-edit-affordance',
    qualifier: '.point-qualifier .point-edit-affordance',
    value: '.point-value-summary',
    requirement: '[data-sidebar-column="input_neededTUR"] button',
  };
  test.each(Object.keys(pointEditorSelectors).flatMap(from =>
    Object.keys(pointEditorSelectors).filter(to => to !== from).flatMap(to =>
      [false, true].map(otherRow => ({ from, to, otherRow })))))
    ('opens $to from $from on one press anywhere in its affordance (other row: $otherRow)', ({ from, to, otherRow }) => {
      const saved = vi.fn();
      const Harness = () => {
        const [points, setPoints] = React.useState(['a', 'b'].map(id => ({ id, section: '',
          testPointInfo: { parameter: { value: '1', unit: 'V' }, qualifier: { value: '' } } })));
        return <>{points.map(point => <SidebarPointItem key={point.id} point={point} isSelected
          visibleColumns={{ section: true, qualifier: true, value: true, input_neededTUR: true }}
          onSelect={vi.fn()} onSave={updated => { saved(updated); setPoints(all => all.map(p => p.id === updated.id ? updated : p)); }} />)}</>;
      };
      const { container } = render(<Harness />);
      const source = container.querySelector('[data-point-id="a"]');
      const destination = container.querySelector(`[data-point-id="${otherRow ? 'b' : 'a'}"]`);
      fireEvent.mouseDown(source.querySelector(pointEditorSelectors[from]), { button: 0 });
      fireEvent.change(source.querySelector('input'), { target: { value: '12' } });
      const target = destination.querySelector(pointEditorSelectors[to]);
      fireEvent(target, new MouseEvent('pointerdown', { bubbles: true, button: 0 }));
      fireEvent.mouseDown(target, { button: 0 });
      expect(container.querySelectorAll('input.sidebar-inline-input')).toHaveLength(1);
      expect(destination.querySelector('input')).toHaveFocus();
      expect(saved).toHaveBeenCalledOnce();
      const updated = saved.mock.calls[0][0];
      expect(updated.id).toBe('a');
      const value = from === 'section' ? updated.section : from === 'qualifier' ? updated.testPointInfo.qualifier.value
        : from === 'value' ? updated.testPointInfo.parameter.value : updated.riskRequirements.neededTUR;
      expect(String(value)).toBe('12');
      fireEvent.mouseUp(target, { button: 0 });
      fireEvent.click(target, { button: 0, detail: 1 });
      expect(destination.querySelector('input')).toHaveFocus();
    });

  test.each(['section', 'qualifier'])("keeps every blank %s separate while grouping populated values, including zero", field => {
    const points = [undefined, null, '', '  ', '100 Hz', '100 Hz', 0, 0].map((value, id) => ({ id, value }));
    const group = index => getConsecutiveSidebarCellGroupDuringEdit(points, index, point => point.value, field, null);
    for (let i = 0; i < 4; i++) expect(group(i)).toEqual({ isStart: true, isEnd: true, span: 1, pointIds: [i] });
    expect(group(4).pointIds).toEqual([4, 5]);
    expect(group(6).pointIds).toEqual([6, 7]);
  });

  test("uses compact measured widths in split view and fills the expanded view while preserving dragged widths", () => {
    const visible = { section: true, value: true, qualifier: true };
    const measured = { section: 50, value: 90, qualifier: 80 };
    expect(getSidebarGridTemplate(visible, '90px', measured, ['section', 'value', 'qualifier'], false, { section: 50 }))
      .toBe('50px 90px 80px');
    expect(getSidebarGridTemplate(visible, '90px', measured, ['qualifier', 'section', 'value'], true, measured))
      .toBe('80px 50px minmax(90px, 90fr)');
    expect(measured).toEqual({ section: 50, value: 90, qualifier: 80 });
  });
  test('keeps blank sections and unassigned UUT selectors available on every point', () => {
    const points = [undefined, null, '', '  ', 0].map((section, index) => ({ id: `blank-${index}`, section }));
    const saved = vi.fn();
    const { container } = render(<>{points.map((point, index) => <SidebarPointItem
      key={point.id} point={point} uutName="Unassigned" currentUutId=""
      visibleColumns={{ section: true, uut: true }} onSelect={vi.fn()} onSave={saved}
      cellGroups={{
        section: getConsecutiveSidebarCellGroupDuringEdit(points, index, row => row.section, 'section', null),
        uut: getConsecutiveSidebarCellGroup(points, index, row => row.associatedUutIds?.[0] ?? ''),
      }}
    />)}</>);
    expect(screen.getAllByRole('button', { name: 'UUT' })).toHaveLength(5);
    expect(container.querySelectorAll('.point-section [data-point-editor-trigger]')).toHaveLength(5);
    expect(container.querySelector('[data-point-id="blank-3"] .point-section')).toHaveTextContent('-');
    expect(container.querySelector('[data-point-id="blank-4"] .point-section')).toHaveTextContent('0');
    const target = container.querySelector('[data-point-id="blank-2"] .point-section [data-point-editor-trigger]');
    fireEvent.mouseDown(target, { button: 0 });
    const input = container.querySelector('input.section');
    fireEvent.change(input, { target: { value: '4.2.1' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(saved).toHaveBeenCalledWith(expect.objectContaining({ id: 'blank-2', section: '4.2.1' }));
    expect(saved).toHaveBeenCalledOnce();
  });
  test("updates live uncertainty with risk and clears obsolete saved totals when the budget becomes empty", () => {
    const props = {
      point: { id: "live", testPointInfo: { parameter: { value: 10, unit: "V" } }, expanded_uncertainty_absolute_base: 99 },
      visibleColumns: { measurementUncertainty: true, pfa: true }, onSelect: vi.fn(), onSave: vi.fn(),
    };
    const { container, rerender } = render(<SidebarPointItem {...props}
      liveUncertainty={{ expanded_uncertainty_absolute_base: 0.123456 }} liveRiskMetrics={{ pfa: 2.5 }} />);
    expect(container.querySelector('.point-uncertainty-metric')).toHaveTextContent('0.1235');
    expect(container.querySelector('.point-uncertainty-metric')).toHaveAttribute('title', '0.123456');
    rerender(<SidebarPointItem {...props} liveUncertainty={null} liveRiskMetrics={null} />);
    expect(container.querySelector('.point-uncertainty-metric')).toHaveTextContent('-');
    expect(container.textContent).not.toContain('99');
  });
  test('a first qualifier press selects an unselected point and opens its editor', () => {
    const onSelect = vi.fn();
    const { container } = render(<SidebarPointItem point={{ id: 'unselected', testPointInfo: { qualifier: { value: '100 Hz' } } }}
      isSelected={false} visibleColumns={{ qualifier: true }} onSelect={onSelect} onSave={vi.fn()} />);
    const trigger = screen.getByText('100 Hz');
    fireEvent.mouseDown(trigger, { button: 0 }); fireEvent.mouseUp(trigger, { button: 0 }); fireEvent.click(trigger, { button: 0, detail: 1 });
    expect(onSelect).toHaveBeenCalledOnce();
    expect(container.querySelector('input')).toHaveFocus();
    expect(container.querySelector('input')).toHaveValue('100 Hz');
  });

  test('switches qualifier rows on one press, commits the draft, and stays open on release', () => {
    const saved = vi.fn();
    const { container } = render(<>{['first', 'second'].map(id => <SidebarPointItem key={id}
      point={{ id, testPointInfo: { qualifier: { value: id } } }} isSelected={false}
      visibleColumns={{ qualifier: true }} onSelect={vi.fn()} onSave={saved} />)}</>);
    fireEvent.mouseDown(screen.getByText('first'), { button: 0 });
    fireEvent.change(container.querySelector('input'), { target: { value: 'Draft' } });
    const trigger = screen.getByText('second');
    fireEvent.mouseDown(trigger, { button: 0 });
    expect(saved).toHaveBeenCalledWith(expect.objectContaining({ id: 'first', testPointInfo: expect.objectContaining({ qualifier: expect.objectContaining({ value: 'Draft' }) }) }));
    expect(container.querySelectorAll('input')).toHaveLength(1);
    expect(container.querySelector('input')).toHaveValue('second');
    expect(container.querySelector('input')).toHaveFocus();
    fireEvent.mouseUp(trigger, { button: 0 }); fireEvent.click(trigger, { button: 0, detail: 1 });
    expect(container.querySelector('input')).toHaveFocus();
  });

  test.each(['section', 'qualifier'])('hands a value draft to a shared %s editor on press and keeps it open on release', async field => {
    const saved = vi.fn();
    const Harness = () => {
      const [points, setPoints] = React.useState([1, 2].map(id => ({ id: String(id), section: 'Shared section',
        testPointInfo: { parameter: { value: id, unit: 'V' }, qualifier: { value: '100 Hz' } } })));
      const [request, setRequest] = React.useState(null);
      return <div className="sidebar-points-scroll-wrapper">{points.map((point, index) => <SidebarPointItem key={point.id}
        point={point} isSelected={point.id === '2'} preferredSharedEditPointId="2"
        visibleColumns={{ section: true, value: true, qualifier: true, input_neededTUR: true }}
        cellGroups={Object.fromEntries(['section', 'qualifier'].map(column => [column,
          getConsecutiveSidebarCellGroup(points, index, p => column === 'section' ? p.section : p.testPointInfo.qualifier.value)]))}
        autoEditField={request?.id === point.id ? request.field : null}
        onRequestSharedMemberEdit={(id, field) => setRequest({ id, field })} onAutoEditFieldConsumed={() => setRequest(null)}
        onSelect={vi.fn()} onSave={updated => { saved(updated); setPoints(all => all.map(p => p.id === updated.id ? updated : p)); }}
      />)}</div>;
    };
    const { container } = render(<Harness />);
    const second = container.querySelector('[data-point-id="2"]');
    fireEvent.click(second.querySelector('.point-value-summary'));
    fireEvent.change(second.querySelector('input'), { target: { value: '7.5' } });
    const trigger = container.querySelector(`.point-${field} [data-point-editor-trigger]`);
    fireEvent(trigger, new MouseEvent('pointerdown', { bubbles: true, button: 0 }));
    expect(second.querySelector('.point-value-editing')).not.toBeNull();
    fireEvent.mouseDown(trigger, { button: 0 });
    expect(container.querySelectorAll('input.sidebar-inline-input')).toHaveLength(1);
    expect(second.querySelector(`.point-${field} input`)).toHaveFocus();
    expect(saved).toHaveBeenCalledWith(expect.objectContaining({ id: '2', testPointInfo: expect.objectContaining({ parameter: expect.objectContaining({ value: '7.5' }) }) }));
    // The shared label still exists in the first row. Its release/click must
    // not close or restart the continuation editor opened by mouse-down.
    fireEvent.mouseUp(trigger, { button: 0 }); fireEvent.click(trigger, { button: 0, detail: 1 });
    await waitFor(() => expect(second.querySelector(`.point-${field} input`)).toHaveFocus());
    fireEvent.change(second.querySelector(`.point-${field} input`), { target: { value: 'Changed' } });
    const requirement = second.querySelector('[data-sidebar-column="input_neededTUR"] button');
    fireEvent(requirement, new MouseEvent('pointerdown', { bubbles: true, button: 0 })); fireEvent.mouseDown(requirement, { button: 0 });
    expect(second.querySelector(`.point-${field} input`)).toBeNull();
    expect(container.querySelectorAll('input.sidebar-inline-input')).toHaveLength(1);
    const last = saved.mock.calls.at(-1)[0];
    expect(field === 'section' ? last.section : last.testPointInfo.qualifier.value).toBe('Changed');
  });

  test("shows all point warnings in Point Information without falling back to stale saved risk", () => {
    const onSelect = vi.fn();
    const { container } = render(<SidebarPointItem point={{ id: "warning", testPointInfo: { parameter: { value: 5, unit: "V" } }, riskMetrics: { pfa: 87.123 } }} liveRiskMetrics={null} diagnostics={[{ category: "input", message: "No error sources in this budget." }, { category: "input", message: "Enter the input Current nominal." }, { category: "info", message: "The other bound is not used." }]} visibleColumns={{ warningIcons: true, value: true, pfa: true }} onSelect={onSelect} onSave={vi.fn()} />);
    const warning = screen.getByRole("button", { name: /Missing inputs/ });
    expect(warning.closest(".point-information")).not.toBeNull();
    expect(screen.getByRole("button", { name: /Information:/ })).toBeInTheDocument();
    expect(warning.closest("[data-sidebar-column]")).toHaveAttribute("data-sidebar-column", "value");
    expect(warning).toHaveAttribute("title", "Missing inputs\n\nNo error sources in this budget.\n\nEnter the input Current nominal.");
    expect(container.textContent).not.toContain("87.123");
    fireEvent.click(warning);
    expect(onSelect).toHaveBeenCalledOnce();
  });

  test("reserves aligned indicator space inside Value and hides it only with Value", () => {
    const props = { point: { id: "plain", testPointInfo: { parameter: { value: 5, unit: "V" } } }, diagnostics: [], onSave: vi.fn(), onSelect: vi.fn() };
    const { container, rerender } = render(<SidebarPointItem {...props} visibleColumns={{ warningIcons: true, value: true }} />);
    expect(container.querySelector(".point-information").parentElement).toHaveAttribute("data-sidebar-column", "value");
    expect(container.querySelector(".point-diagnostics")).toBeEmptyDOMElement();
    rerender(<SidebarPointItem {...props} visibleColumns={{ value: true, warningIcons: false }} />);
    expect(container.querySelector(".point-diagnostics")).toBeEmptyDOMElement();
    rerender(<SidebarPointItem {...props} visibleColumns={{ value: false }} />);
    expect(container.querySelector(".point-diagnostics")).toBeNull();
  });

  test("normalizes saved column order without losing newly added columns", () => {
    const normalized = normalizeSidebarColumnOrder([
      "value",
      "uut",
      "value",
      "unknown",
    ]);

    expect(normalized.slice(0, 2)).toEqual(["value", "uut"]);
    expect(new Set(normalized).size).toBe(DEFAULT_SIDEBAR_COLUMN_ORDER.length);
    expect(normalized).toEqual(
      expect.arrayContaining(DEFAULT_SIDEBAR_COLUMN_ORDER),
    );
  });

  test("allows UUT limits to size to their content without an oversized fixed minimum", () => {
    expect(getSidebarColumnMinWidth("lowLimit")).toBe(44);
    expect(getSidebarColumnMinWidth("highLimit")).toBe(44);
    expect(getSidebarColumnMinWidth("section")).toBe(44);
  });

  test("preserves authored widths and shows NA without a boundary marker for unknown readings", () => {
    const saved = { pfa: 44, pfr: 63 };
    const risks = { unknown: { riskMethod: "risk8-pfa-boundary", pfa: 1.55 }, known: { pfa: 0.8 } };
    const widths = getSidebarRiskColumnWidths(saved, risks);
    const { container } = render(<>{Object.entries(risks).map(([id, risk]) => (
      <SidebarPointItem key={id} point={{ id }} liveRiskMetrics={risk}
        visibleColumns={{ pfa: true, pfr: true }} columnWidths={widths}
        onSave={vi.fn()} onSelect={vi.fn()} />
    ))}</>);
    const rows = [...container.querySelectorAll(".point-grid-item")];
    expect(rows.map(row => row.style.gridTemplateColumns)).toEqual(["44px 63px", "44px 63px"]);
    expect(screen.queryByText("Boundary")).toBeNull();
    expect(rows[0].querySelector('[data-sidebar-column="pfa"]')).toHaveTextContent("NA");
    expect(saved).toEqual({ pfa: 44, pfr: 63 });
    expect(getSidebarRiskColumnWidths(saved, { known: risks.known, invalid: null })).toBe(saved);
    expect(getSidebarRiskColumnWidths({ pfa: 180 }, risks).pfa).toBe(180);
  });

  test("places point cells into the saved visual column order", () => {
    const { container } = render(
      <SidebarPointItem
        point={{
          id: "p1",
          section: "4.1",
          testPointInfo: { parameter: { value: 1, unit: "V" } },
        }}
        uutName="Bench DMM"
        onSelect={vi.fn()}
        onSave={vi.fn()}
        visibleColumns={{ uut: true, section: true, value: true }}
        columnOrder={["value", "uut", "section"]}
      />,
    );

    const row = container.querySelector(".point-grid-item");
    expect(row.style.gridTemplateAreas).toBe('"value uut section"');
    expect(
      [...row.querySelectorAll("[data-sidebar-column]")]
        .sort((a, b) =>
          ["value", "uut", "section"].indexOf(a.style.gridArea) -
          ["value", "uut", "section"].indexOf(b.style.gridArea),
        )
        .map((cell) => cell.dataset.sidebarColumn),
    ).toEqual(["value", "uut", "section"]);
  });

  test("groups consecutive repeated categorical cells", () => {
    const points = [
      { id: "p1", section: "4.2.11" },
      { id: "p2", section: "4.2.11" },
      { id: "p3", section: "4.2.12" },
    ];

    expect(
      getConsecutiveSidebarCellGroup(points, 0, (point) => point.section),
    ).toEqual({
      isStart: true,
      isEnd: false,
      span: 2,
      pointIds: ["p1", "p2"],
    });
    expect(
      getConsecutiveSidebarCellGroup(points, 1, (point) => point.section),
    ).toEqual({
      isStart: false,
      isEnd: true,
      span: 2,
      pointIds: ["p1", "p2"],
    });
    expect(
      getConsecutiveSidebarCellGroup(points, 2, (point) => point.section),
    ).toEqual({ isStart: true, isEnd: true, span: 1, pointIds: ["p3"] });
  });

  test("supports optional blank merging in the generic consecutive-cell helper", () => {
    const points = [
      { id: "p1", info: "" },
      { id: "p2", info: null },
      { id: "p3", info: "warning" },
      { id: "p4", info: "" },
    ];
    expect(getConsecutiveSidebarCellGroup(points, 0, point => point.info, true)).toEqual({
      isStart: true, isEnd: false, span: 2, pointIds: ["p1", "p2"],
    });
    expect(getConsecutiveSidebarCellGroup(points, 1, point => point.info, true)).toEqual({
      isStart: false, isEnd: true, span: 2, pointIds: ["p1", "p2"],
    });
    expect(getConsecutiveSidebarCellGroup(points, 3, point => point.info, true)).toEqual({
      isStart: true, isEnd: true, span: 1, pointIds: ["p4"],
    });
  });

  test("keeps Info cells individual even when an older caller supplies merged groups", () => {
    const points = [{ id: "one" }, { id: "two" }];
    const { container } = render(<>{points.map((point, index) => <SidebarPointItem
      key={point.id} point={point} diagnostics={[]} onSave={vi.fn()} onSelect={vi.fn()}
      visibleColumns={{ warningIcons: true }} highlightedPointIds={["two"]} isSelected={point.id === "two"}
      cellGroups={{ warningIcons: getConsecutiveSidebarCellGroup(points, index, () => "", true) }}
    />)}</>);
    const cells = [...container.querySelectorAll('.point-information')];
    expect(cells).toHaveLength(2);
    cells.forEach(cell => {
      expect(cell).not.toHaveAttribute('data-run');
      expect(cell).not.toHaveClass('point-grouped-cell');
      expect(cell).toBeEmptyDOMElement();
    });
    expect(cells[0].closest('.point-grid-item')).not.toHaveClass('active');
    expect(cells[1].closest('.point-grid-item')).toHaveClass('active');
  });

  const renderGroupedUutRow = (props) =>
    render(
      <SidebarPointItem
        point={{ id: "p1", testPointInfo: { parameter: { value: 1, unit: "V" } } }}
        uutName="Bench DMM"
        currentUutId="uut-1"
        onSelect={vi.fn()}
        onSave={vi.fn()}
        visibleColumns={{ uut: true, value: true }}
        {...props}
      />,
    );

  test("highlights a merged cell when any point in its run is selected", () => {
    const groupedUut = { isStart: true, span: 2, pointIds: ["p1", "p2"] };
    const { container } = renderGroupedUutRow({
      cellGroups: { uut: groupedUut },
      highlightedPointIds: ["p2"],
    });

    // The shared cell belongs to both points, so selecting either one lights
    // it. It is marked on the cell rather than on the absolutely positioned
    // label: each row paints its own slice of the run, which keeps the shared
    // block aligned with the point rows and keeps the label clear of it.
    expect(container.querySelector(".point-uut-selector-cell")).toHaveClass(
      "point-grouped-cell--highlighted",
    );
    expect(
      container.querySelector(".point-grouped-cell-content"),
    ).not.toHaveClass("is-highlighted");
    expect(container.querySelector(".point-selection-contour")).toBeNull();
  });

  test("temporarily splits a shared cell around its edited member", () => {
    const points = ["p1", "p2", "p3", "p4"].map((id) => ({
      id,
      qualifier: "Hz",
    }));
    const pendingEdit = { pointId: "p2", field: "qualifier" };
    const groupAt = (index) =>
      getConsecutiveSidebarCellGroupDuringEdit(
        points,
        index,
        (point) => point.qualifier,
        "qualifier",
        pendingEdit,
      );

    expect(groupAt(0)).toEqual({
      isStart: true,
      isEnd: true,
      span: 1,
      pointIds: ["p1"],
    });
    expect(groupAt(1)).toEqual({
      isStart: true,
      isEnd: true,
      span: 1,
      pointIds: ["p2"],
    });
    expect(groupAt(2)).toEqual({
      isStart: true,
      isEnd: false,
      span: 2,
      pointIds: ["p3", "p4"],
    });
  });

  test("leaves an unshared merged run unhighlighted", () => {
    const groupedUut = { isStart: true, span: 2, pointIds: ["p1", "p2"] };
    const { container } = renderGroupedUutRow({
      cellGroups: { uut: groupedUut },
      highlightedPointIds: ["p9"],
    });

    expect(container.querySelector(".point-uut-selector-cell")).not.toHaveClass(
      "point-grouped-cell--highlighted",
    );
  });

  test("marks a continuation cell so it can bridge the row seam above it", () => {
    const groupedUut = {
      isStart: false,
      isEnd: true,
      span: 2,
      pointIds: ["p1", "p2"],
    };
    const { container } = renderGroupedUutRow({
      point: { id: "p2", testPointInfo: { parameter: { value: 2, unit: "V" } } },
      cellGroups: { uut: groupedUut },
    });

    const cell = container.querySelector(".point-uut-selector-cell");
    expect(cell).toHaveClass("point-grouped-cell--continuation");
    // The leading column starts after the row's inline padding, so its fill
    // has to reach further left than the other merged columns.
    expect(cell).toHaveClass("point-grouped-cell--leading");
    expect(cell).not.toHaveClass("point-grouped-cell--start");
    // Last row of the run: its fill stops at the row edge instead of reaching
    // through the seam below, which is a real divider.
    expect(cell).not.toHaveClass("point-grouped-cell--has-next");
  });

  test("tags a merged cell with its run so hover can reach the whole cell", () => {
    const { container } = renderGroupedUutRow({
      cellGroups: {
        uut: { isStart: false, isEnd: true, span: 2, pointIds: ["p1", "p2"] },
      },
    });

    // Every cell of a run carries the same key, which is how hovering one row
    // lights the whole shared cell the way selecting a point does.
    expect(
      container.querySelector(".point-uut-selector-cell").dataset.run,
    ).toBe("uut:p1");
  });

  test("leaves an unmerged cell out of run hovering", () => {
    const { container } = renderGroupedUutRow({
      cellGroups: { uut: { isStart: true, isEnd: true, span: 1, pointIds: ["p1"] } },
    });

    // A single-row cell is tinted by its own row, so it needs no run key.
    expect(
      container.querySelector(".point-uut-selector-cell").dataset.run,
    ).toBeUndefined();
  });

  test("pins a dragged column to its width and leaves the rest alone", () => {
    const { container } = renderGroupedUutRow({
      cellGroups: {},
      columnWidths: { uut: 260 },
      visibleColumns: { uut: true, section: true, value: true },
    });

    const template =
      container.querySelector(".point-grid-item").style.gridTemplateColumns;
    // The resized column is pinned; Section keeps its default track, so the
    // rows stay in step with the header they are measured against.
    expect(template).toContain("260px");
    expect(template).toContain("50px");
  });

  test("marks every row of a run but the last as reaching through the seam", () => {
    const { container } = renderGroupedUutRow({
      cellGroups: {
        uut: { isStart: true, isEnd: false, span: 2, pointIds: ["p1", "p2"] },
      },
    });

    // Consecutive fills have to overlap rather than meet: a shared edge on a
    // fractional device pixel let the row seam show through a merged cell
    // under display scaling.
    expect(container.querySelector(".point-uut-selector-cell")).toHaveClass(
      "point-grouped-cell--has-next",
    );
  });

  test("centers a grouped label without increasing the point row height", () => {
    const groupedUut = { isStart: true, span: 4, pointIds: ["p1", "p2", "p3", "p4"] };
    const { container } = render(
      <SidebarPointItem
        point={{ id: "p1", testPointInfo: { parameter: { value: 1, unit: "V" } } }}
        uutName="Bench DMM"
        currentUutId="uut-1"
        cellGroups={{ uut: groupedUut }}
        onSelect={vi.fn()}
        onSave={vi.fn()}
        visibleColumns={{ uut: true, value: true }}
      />,
    );

    const cell = container.querySelector(".point-uut-selector-cell");
    const content = container.querySelector(".point-grouped-cell-content");
    expect(cell).not.toHaveStyle({ height: "115px" });
    expect(content).toHaveClass("point-grouped-cell-content--uut");
    expect(content).toHaveClass("is-leading-column");
    expect(content).toHaveStyle({
      "--point-cell-group-top": "-5px",
      "--point-cell-group-height": "115px",
    });
  });

  test("a single Section click selects an unselected point and starts editing", () => {
    const onSelect = vi.fn(), onSave = vi.fn();
    const { container } = render(<SidebarPointItem
      point={{ id: "p1", section: "", testPointInfo: { parameter: { value: 1, unit: "V" } } }}
      isSelected={false} onSelect={onSelect} onSave={onSave}
      visibleColumns={{ section: true, value: true }} />);
    fireEvent.click(container.querySelector(".point-section .point-grouped-cell-label"));
    const input = container.querySelector("input.section");
    expect(input).toHaveFocus();
    expect(onSelect).toHaveBeenCalledTimes(1);
    fireEvent.change(input, { target: { value: "3.2" } });
    fireEvent.blur(input);
    expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ id: "p1", section: "3.2" }));
  });

  test("routes a shared Section click to the selected member of the run", () => {
    const onRequestSharedMemberEdit = vi.fn();
    render(
      <SidebarPointItem
        point={{
          id: "p1",
          section: "3.1.2",
          testPointInfo: { parameter: { value: 1, unit: "V" } },
        }}
        cellGroups={{
          section: {
            isStart: true,
            isEnd: false,
            span: 2,
            pointIds: ["p1", "p2"],
          },
        }}
        preferredSharedEditPointId="p2"
        onRequestSharedMemberEdit={onRequestSharedMemberEdit}
        onSelect={vi.fn()}
        onSave={vi.fn()}
        visibleColumns={{ section: true, value: true }}
      />,
    );

    fireEvent.click(screen.getByText("3.1.2"));
    expect(onRequestSharedMemberEdit).toHaveBeenCalledWith("p2", "section");
  });

  test.each(['section', 'qualifier'])('isolates a merged %s editor on the first click from a different selected run', field => {
    const onSave = vi.fn();
    const valueFor = point => field === 'section' ? point.section : point.testPointInfo.qualifier.value;
    const Harness = () => {
      const [points, setPoints] = React.useState(['p1', 'p2', 'p3', 'outside'].map((id, index) => ({
        id, section: index < 3 ? '4.1.11 /4.1.14' : 'Other',
        testPointInfo: { parameter: { value: index + 1, unit: 'V' }, qualifier: { value: index < 3 ? '60' : '70', unit: 'Hz' } },
      })));
      const [selected, setSelected] = React.useState('outside');
      const [pending, setPending] = React.useState(null);
      return <div>{points.map((point, index) => <SidebarPointItem key={point.id} point={point}
        visibleColumns={{ section: true, qualifier: true, value: true }}
        isSelected={selected === point.id} preferredSharedEditPointId={selected}
        onSelect={() => setSelected(point.id)}
        cellGroups={{ [field]: getConsecutiveSidebarCellGroupDuringEdit(points, index, valueFor, field, pending) }}
        onRequestSharedMemberEdit={(pointId, nextField) => setPending({ pointId, field: nextField })}
        autoEditField={pending?.pointId === point.id ? pending.field : null}
        onAutoEditFieldConsumed={() => setPending(null)}
        onSave={updated => { onSave(updated); setPoints(items => items.map(item => item.id === updated.id ? updated : item)); }}
      />)}</div>;
    };
    const { container } = render(<Harness/>);
    const firstCell = () => container.querySelector(`[data-point-id="p1"] .point-${field}`);
    const clickMerged = () => fireEvent.mouseDown(firstCell().querySelector('[data-point-editor-trigger]'), { button: 0 });
    clickMerged();
    let editor = firstCell().querySelector('input');
    expect(editor).toHaveFocus();
    expect(firstCell()).not.toHaveClass('point-grouped-cell');
    expect(container.querySelector(`[data-point-id="p2"] .point-${field}`)).toHaveClass('point-grouped-cell--start');
    fireEvent.keyDown(editor, { key: 'Escape' });
    expect(onSave).not.toHaveBeenCalled();
    expect(firstCell()).toHaveClass('point-grouped-cell--start');
    clickMerged();
    editor = firstCell().querySelector('input');
    fireEvent.change(editor, { target: { value: 'Updated' } });
    fireEvent.blur(editor);
    expect(onSave).toHaveBeenCalledTimes(1);
    expect(onSave.mock.calls[0][0].id).toBe('p1');
    expect(valueFor(onSave.mock.calls[0][0])).toBe('Updated');
    expect(container.querySelector(`[data-point-id="p2"] .point-${field} .point-grouped-cell-label`)).toHaveTextContent(field === 'section' ? '4.1.11 /4.1.14' : '60');
  });

  test("edits only a selected continuation member of a shared Section", () => {
    const onSave = vi.fn();
    const onAutoEditFieldConsumed = vi.fn();
    const { container } = render(
      <SidebarPointItem
        point={{
          id: "p2",
          section: "3.1.2",
          testPointInfo: { parameter: { value: 2, unit: "V" } },
        }}
        cellGroups={{
          section: {
            isStart: false,
            isEnd: true,
            span: 2,
            pointIds: ["p1", "p2"],
          },
        }}
        autoEditField="section"
        onAutoEditFieldConsumed={onAutoEditFieldConsumed}
        onSelect={vi.fn()}
        onSave={onSave}
        visibleColumns={{ section: true, value: true }}
      />,
    );

    const editor = screen.getByDisplayValue("3.1.2");
    expect(editor).toHaveFocus();
    expect(editor.selectionStart).toBe(0);
    expect(editor.selectionEnd).toBe("3.1.2".length);
    editor.setSelectionRange(2, 2);
    fireEvent.doubleClick(editor);
    expect(editor.selectionStart).toBe(0);
    expect(editor.selectionEnd).toBe("3.1.2".length);
    expect(
      container.querySelector(".point-grouped-cell--editing-member"),
    ).toBeInTheDocument();
    expect(onAutoEditFieldConsumed).not.toHaveBeenCalled();

    fireEvent.change(editor, { target: { value: "3.1.3" } });
    fireEvent.blur(editor);
    expect(onSave).toHaveBeenCalledWith(
      expect.objectContaining({ id: "p2", section: "3.1.3" }),
    );
    expect(onAutoEditFieldConsumed).toHaveBeenCalledTimes(1);
  });

  test("edits only a selected continuation member of a shared Qualifier", () => {
    const onSave = vi.fn();
    const { container } = render(
      <SidebarPointItem
        point={{
          id: "p2",
          testPointInfo: {
            parameter: { value: 2, unit: "V" },
            qualifier: { name: "Frequency", unit: "Hz", value: "60" },
          },
        }}
        cellGroups={{
          qualifier: {
            isStart: false,
            isEnd: true,
            span: 2,
            pointIds: ["p1", "p2"],
          },
        }}
        autoEditField="qualifier"
        onAutoEditFieldConsumed={vi.fn()}
        onSelect={vi.fn()}
        onSave={onSave}
        visibleColumns={{ qualifier: true, value: true }}
      />,
    );

    expect(container.querySelector(".point-qualifier")).toBeInTheDocument();
    const editor = screen.getByDisplayValue("60");
    expect(editor).toHaveFocus();
    expect(editor.selectionStart).toBe(0);
    expect(editor.selectionEnd).toBe("60".length);
    editor.setSelectionRange(1, 1);
    fireEvent.doubleClick(editor);
    expect(editor.selectionStart).toBe(0);
    expect(editor.selectionEnd).toBe("60".length);
    expect(editor).toHaveClass("qualifier-editor");
    expect(editor.closest(".point-qualifier")).toHaveClass(
      "point-qualifier--editing",
      "point-grouped-cell--editing-member",
    );
    fireEvent.change(editor, { target: { value: "400" } });
    fireEvent.blur(editor);
    expect(onSave).toHaveBeenCalledWith(
      expect.objectContaining({
        id: "p2",
        testPointInfo: expect.objectContaining({
          qualifier: expect.objectContaining({ value: "400" }),
        }),
      }),
    );
  });

  test("completes the shared Section click handoff and splits only the selected point", async () => {
    const onSave = vi.fn();
    const initialPoints = [
      {
        id: "p1",
        section: "1",
        testPointInfo: { parameter: { value: 1, unit: "V" } },
      },
      {
        id: "p2",
        section: "1",
        testPointInfo: { parameter: { value: 2, unit: "V" } },
      },
      {
        id: "p3",
        section: "1",
        testPointInfo: { parameter: { value: 3, unit: "V" } },
      },
    ];

    const SharedSectionHarness = () => {
      const [points, setPoints] = React.useState(initialPoints);
      const [pendingEdit, setPendingEdit] = React.useState(null);
      return (
        <div className="sidebar-points-scroll-wrapper">
          {points.map((point, index) => (
            <div data-testid={`row-${point.id}`} key={point.id}>
              <SidebarPointItem
                point={point}
                cellGroups={{
                  section: getConsecutiveSidebarCellGroup(
                    points,
                    index,
                    (candidate) => candidate.section,
                  ),
                }}
                preferredSharedEditPointId="p2"
                onRequestSharedMemberEdit={(pointId, field) =>
                  setPendingEdit({ pointId, field })
                }
                autoEditField={
                  pendingEdit?.pointId === point.id ? pendingEdit.field : null
                }
                onAutoEditFieldConsumed={() => setPendingEdit(null)}
                onSelect={vi.fn()}
                onSave={(updatedPoint) => {
                  onSave(updatedPoint);
                  setPoints((current) =>
                    current.map((candidate) =>
                      candidate.id === updatedPoint.id
                        ? updatedPoint
                        : candidate,
                    ),
                  );
                }}
                visibleColumns={{ section: true, value: true }}
              />
            </div>
          ))}
        </div>
      );
    };

    const { container } = render(<SharedSectionHarness />);
    fireEvent.click(
      container.querySelector(
        '[data-testid="row-p1"] .point-section .point-grouped-cell-label',
      ),
    );

    const selectedEditor = within(screen.getByTestId("row-p2")).getByDisplayValue(
      "1",
    );
    fireEvent.change(selectedEditor, { target: { value: "2" } });
    fireEvent.blur(selectedEditor);

    await waitFor(() =>
      expect(onSave).toHaveBeenCalledWith(
        expect.objectContaining({ id: "p2", section: "2" }),
      ),
    );
    expect(onSave).toHaveBeenCalledTimes(1);
  });

  test("completes the shared Qualifier click handoff and splits only the selected point", async () => {
    const onSave = vi.fn();
    const initialPoints = ["p1", "p2", "p3"].map((id, index) => ({
      id,
      testPointInfo: {
        parameter: { value: index + 1, unit: "V" },
        qualifier: { name: "Frequency", unit: "Hz", value: "60" },
      },
    }));

    const SharedQualifierHarness = () => {
      const [points, setPoints] = React.useState(initialPoints);
      const [pendingEdit, setPendingEdit] = React.useState(null);
      return (
        <div className="sidebar-points-scroll-wrapper">
          {points.map((point, index) => (
            <div data-testid={`qualifier-row-${point.id}`} key={point.id}>
              <SidebarPointItem
                point={point}
                cellGroups={{
                  qualifier: getConsecutiveSidebarCellGroupDuringEdit(
                    points,
                    index,
                    (candidate) => candidate.testPointInfo.qualifier.value,
                    "qualifier",
                    pendingEdit,
                  ),
                }}
                preferredSharedEditPointId="p2"
                onRequestSharedMemberEdit={(pointId, field) =>
                  setPendingEdit({ pointId, field })
                }
                autoEditField={
                  pendingEdit?.pointId === point.id ? pendingEdit.field : null
                }
                onAutoEditFieldConsumed={() => setPendingEdit(null)}
                onSelect={vi.fn()}
                onSave={(updatedPoint) => {
                  onSave(updatedPoint);
                  setPoints((current) =>
                    current.map((candidate) =>
                      candidate.id === updatedPoint.id
                        ? updatedPoint
                        : candidate,
                    ),
                  );
                }}
                visibleColumns={{ qualifier: true, value: true }}
              />
            </div>
          ))}
        </div>
      );
    };

    const { container } = render(<SharedQualifierHarness />);
    fireEvent.click(
      container.querySelector(
        '[data-testid="qualifier-row-p1"] .point-qualifier .point-grouped-cell-label',
      ),
    );

    const selectedEditor = within(
      screen.getByTestId("qualifier-row-p2"),
    ).getByDisplayValue("60");
    expect(
      screen
        .getByTestId("qualifier-row-p1")
        .querySelector(".point-grouped-cell-content--qualifier"),
    ).toBeNull();
    expect(selectedEditor.closest(".point-grouped-cell")).toBeNull();
    fireEvent.change(selectedEditor, { target: { value: "400" } });
    fireEvent.blur(selectedEditor);

    await waitFor(() =>
      expect(onSave).toHaveBeenCalledWith(
        expect.objectContaining({
          id: "p2",
          testPointInfo: expect.objectContaining({
            qualifier: expect.objectContaining({ value: "400" }),
          }),
        }),
      ),
    );
    expect(onSave).toHaveBeenCalledTimes(1);
  });

  test("copies and replaces only uncertainty-budget fields", () => {
    const source = {
      id: "source",
      components: [{ id: "component-1", name: "Repeatability" }],
      tmdeTolerances: [{ id: "tmde-1" }],
      inputCorrelations: { a: { b: 0.5 } },
      equationString: "a+b",
      variableMappings: { a: "Voltage", b: "Current" },
      variableNominals: { a: { value: 1, unit: "V" } },
    };
    const target = {
      id: "target",
      components: [{ id: "old" }],
      coverageFactorMode: "manual",
      equationString: "x*y",
      testPointInfo: { parameter: { value: 10, unit: "V" } },
    };

    const budget = copyPointBudget(source);
    const pasted = pastePointBudget(target, budget);

    expect(pasted.components).toEqual(source.components);
    expect(pasted.components).not.toBe(source.components);
    expect(pasted.tmdeTolerances).toEqual(source.tmdeTolerances);
    expect(pasted.inputCorrelations).toEqual(source.inputCorrelations);
    expect(pasted).not.toHaveProperty("coverageFactorMode");
    expect(pasted.equationString).toBe("a+b");
    expect(pasted.variableMappings).toEqual(source.variableMappings);
    expect(pasted.variableNominals).toEqual(source.variableNominals);
    expect(pasted.testPointInfo).toEqual(target.testPointInfo);
  });

  test("a direct budget paste preserves the target's derived equation", () => {
    const source = {
      id: "direct-source",
      measurementType: "direct",
      components: [{ id: "component-1", name: "Resolution" }],
    };
    const target = {
      id: "derived-target",
      measurementType: "derived",
      equationString: "a/b",
      variableMappings: { a: "Force", b: "Area" },
      variableNominals: { a: { value: 10, unit: "N" } },
    };

    const pasted = pastePointBudget(target, copyPointBudget(source));

    expect(pasted.components).toEqual(source.components);
    expect(pasted.equationString).toBe("a/b");
    expect(pasted.variableMappings).toEqual(target.variableMappings);
    expect(pasted.variableNominals).toEqual(target.variableNominals);
  });

  test("opens the simplified UUT cell on demand without exposing database ids", async () => {
    const onUutChange = vi.fn();
    render(
      <SidebarPointItem
        point={{ id: "point-uut", testPointInfo: { parameter: { value: 1, unit: "V" } } }}
        uutName="Bench DMM"
        currentUutId="uut-1"
        uutOptions={[
          { id: "uut-1", label: "Bench DMM" },
          { id: "uut-2", label: "Backup DMM" },
        ]}
        onUutChange={onUutChange}
        isSelected
        onSelect={vi.fn()}
        onSave={vi.fn()}
        visibleColumns={{ uut: true }}
      />,
    );

    expect(screen.queryByRole("listbox", { name: "UUT" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "UUT" }));
    const list = await screen.findByRole("listbox", { name: "UUT" });
    expect(list.querySelector("small")).toBeNull();
    fireEvent.click(within(list).getByRole("option", { name: "Backup DMM" }));
    expect(onUutChange).toHaveBeenCalledWith("uut-2");
  });

  test("reassigns all selected point rows from a selected UUT cell", () => {
    expect(
      getUutReassignmentPointIds({
        selectedPointIds: ["p2", "p3"],
        currentPointId: "p2",
      }),
    ).toEqual(["p2", "p3"]);
    expect(
      getUutReassignmentPointIds({
        selectedPointIds: ["p2", "p3"],
        currentPointId: "p1",
      }),
    ).toEqual(["p1"]);
  });

  test("does not expose obsolete drag behavior on measurement-point rows", () => {
    const { container } = render(
      <SidebarPointItem
        point={{
          id: "point-not-draggable",
          testPointInfo: { parameter: { value: 25, unit: "psi" } },
        }}
        isSelected={false}
        isActivePoint={false}
        isTableSelected={false}
        onSelect={vi.fn()}
        onSave={vi.fn()}
        visibleColumns={{ value: true }}
      />,
    );

    expect(container.querySelector(".point-grid-item")).not.toHaveAttribute(
      "draggable",
    );
  });

  test("selects an unselected point and focuses its value input with one click", () => {
    const onSelect = vi.fn();
    render(
      <SidebarPointItem
        point={{
          id: "point-inline-value",
          testPointInfo: { parameter: { value: 25, unit: "psi" } },
        }}
        isSelected={false}
        isActivePoint={false}
        isTableSelected={false}
        onSelect={onSelect}
        onSave={vi.fn()}
        visibleColumns={{
          section: false,
          value: true,
          qualifier: false,
          tolerance: false,
          lowLimit: false,
          highLimit: false,
          standardUncertainty: false,
          measurementUncertainty: false,
          tmdeLow: false,
          tmdeHigh: false,
          pfa: false,
          pfr: false,
          tur: false,
          tar: false,
        }}
      />,
    );

    fireEvent.click(screen.getByTitle("25 psi").querySelector(".point-value-number"));

    expect(onSelect).toHaveBeenCalledOnce();
    const input = document.querySelector(".sidebar-inline-input.value");
    expect(input).toHaveValue("25");
    expect(input).toHaveAttribute("size", "2");
    expect(input).toHaveFocus();
  });

  test("requests insertion only after Ctrl+Enter commits the current point", async () => {
    const onSave = vi.fn();
    const onAdvanceValue = vi.fn();
    render(
      <SidebarPointItem
        point={{
          id: "point-enter",
          testPointInfo: { parameter: { value: "", unit: "V" } },
        }}
        isSelected
        onSelect={vi.fn()}
        onSave={onSave}
        onAdvanceValue={onAdvanceValue}
        visibleColumns={{ value: true }}
      />,
    );

    fireEvent.click(document.querySelector(".point-value-number"));
    const input = document.querySelector(".sidebar-inline-input.value");
    fireEvent.change(input, { target: { value: "10" } });
    fireEvent.keyDown(input, { key: "Enter", ctrlKey: true });

    expect(onSave).toHaveBeenCalledWith(
      expect.objectContaining({
        testPointInfo: expect.objectContaining({
          parameter: expect.objectContaining({ value: "10" }),
        }),
      }),
    );
    await waitFor(() => expect(onAdvanceValue).toHaveBeenCalledWith({ insert: true }));
  });

  test("plain Enter commits without selecting another point", async () => {
    const onSave = vi.fn();
    const onAdvanceValue = vi.fn();
    render(
      <SidebarPointItem
        point={{
          id: "point-enter-only",
          testPointInfo: { parameter: { value: "", unit: "V" } },
        }}
        isSelected
        onSelect={vi.fn()}
        onSave={onSave}
        onAdvanceValue={onAdvanceValue}
        visibleColumns={{ value: true }}
      />,
    );

    fireEvent.click(document.querySelector(".point-value-number"));
    const input = document.querySelector(".sidebar-inline-input.value");
    fireEvent.change(input, { target: { value: "10" } });
    fireEvent.keyDown(input, { key: "Enter" });

    expect(onSave).toHaveBeenCalledOnce();
    await new Promise(resolve => requestAnimationFrame(resolve));
    expect(onAdvanceValue).not.toHaveBeenCalled();
  });

  test("opens an already-mounted blank row when value focus advances", async () => {
    const common = {
      point: {
        id: "point-precreated",
        testPointInfo: { parameter: { value: "", unit: "V" } },
      },
      isSelected: false,
      onSelect: vi.fn(),
      onSave: vi.fn(),
      onAutoEditConsumed: vi.fn(),
      visibleColumns: { value: true },
    };
    const { rerender } = render(
      <SidebarPointItem {...common} autoEditValue={false} />,
    );

    rerender(<SidebarPointItem {...common} autoEditValue />);

    await waitFor(() =>
      expect(document.querySelector(".sidebar-inline-input.value")).toHaveFocus(),
    );
    expect(common.onAutoEditConsumed).toHaveBeenCalledOnce();
  });
});

describe("measurement-point Risk 8 metric interactions", () => {
  test("re-evaluates metric colors against the live risk requirements", () => {
    const common = {
      point: {
        id: "point-thresholds",
        testPointInfo: { parameter: { value: 1, unit: "V" } },
        riskMetrics: { pfa: 1.5, pfr: 1.6, tur: 3, tar: 3.1 },
      },
      isSelected: true,
      isActivePoint: true,
      isTableSelected: false,
      onSelect: vi.fn(),
      onSave: vi.fn(),
      visibleColumns: {
        section: false, value: false, tolerance: false, lowLimit: false,
        highLimit: false, standardUncertainty: false, measurementUncertainty: false,
        tmdeLow: false, tmdeHigh: false, pfa: true, pfr: true, tur: true, tar: true,
      },
    };
    const { rerender } = render(
      <SidebarPointItem {...common} riskRequirements={{ reqPFA: 2, neededTUR: 3 }} />,
    );
    expect(screen.getByTitle("1.5")).toHaveStyle({ "--metric-status-color": "var(--status-good)" });
    expect(screen.getByTitle("3")).toHaveStyle({ "--metric-status-color": "var(--status-good)" });

    rerender(<SidebarPointItem {...common} riskRequirements={{ reqPFA: 1, neededTUR: 4 }} />);
    expect(screen.getByTitle("1.5")).toHaveStyle({ "--metric-status-color": "var(--status-bad)" });
    expect(screen.getByTitle("1.6")).toHaveStyle({ "--metric-status-color": "var(--status-good)" });
    expect(screen.getByTitle("3")).toHaveStyle({ "--metric-status-color": "var(--status-bad)" });
    expect(screen.getByTitle("3.1")).toHaveStyle({ "--metric-status-color": "var(--status-bad)" });
  });

  test("uses the same displayed PFA precision as mitigation", () => {
    const common = { point: { id: 'rounded-pfa', testPointInfo: { parameter: { value: 1, unit: 'V' } },
      riskMetrics: { pfa: 2.0049 } }, visibleColumns: { pfa: true }, onSelect: vi.fn(), onSave: vi.fn(),
      riskRequirements: { reqPFA: 2 } };
    const { rerender } = render(<SidebarPointItem {...common} />);
    expect(screen.getByTitle('2.0049')).toHaveStyle({ '--metric-status-color': 'var(--status-good)' });
    rerender(<SidebarPointItem {...common} point={{ ...common.point, riskMetrics: { pfa: 2.005 } }} />);
    expect(screen.getByTitle('2.005')).toHaveStyle({ '--metric-status-color': 'var(--status-bad)' });
  });

  test("does not show a Risk 8 badge and Ctrl-click requests the PFA breakdown", () => {
    const onSelect = vi.fn();
    const onShowRiskBreakdown = vi.fn();
    render(
      <SidebarPointItem
        point={{
          id: "point-1",
          testPointInfo: { parameter: { value: 2, unit: "V" } },
          riskMetrics: {
            riskMethod: "risk8-single-sided-known",
            pfa: 0.11,
            pfr: 0.12,
          },
        }}
        isSelected
        isActivePoint
        isTableSelected={false}
        onSelect={onSelect}
        onSave={vi.fn()}
        onShowRiskBreakdown={onShowRiskBreakdown}
        visibleColumns={{
          section: false,
          value: false,
          tolerance: false,
          lowLimit: false,
          highLimit: false,
          standardUncertainty: false,
          measurementUncertainty: false,
          tmdeLow: false,
          tmdeHigh: false,
          pfa: true,
          pfr: true,
          tur: false,
          tar: false,
          gbPfa: false,
          gbPfr: false,
          gbMult: false,
          gbLow: false,
          gbHigh: false,
          gbCalInt: false,
          noGbCalInt: false,
          noGbMeasRel: false,
        }}
      />,
    );

    expect(screen.queryByText("Risk 8")).not.toBeInTheDocument();
    const pfa = screen.getByTitle("0.11");
    fireEvent.click(pfa, { ctrlKey: true });

    expect(onSelect).toHaveBeenCalledWith({
      ctrlKey: false,
      metaKey: false,
      shiftKey: false,
    });
    expect(onShowRiskBreakdown).toHaveBeenCalledWith("pfa");

    fireEvent.click(screen.getByTitle("0.12"), {
      ctrlKey: true,
    });
    expect(onShowRiskBreakdown).toHaveBeenNthCalledWith(2, "pfr");
  });

  test("renders the complete workbook risk and mitigation result set", () => {
    const onShowRiskBreakdown = vi.fn();
    render(
      <SidebarPointItem
        point={{
          id: "point-parity",
          testPointInfo: { parameter: { value: 25, unit: "psi" } },
          riskMetrics: {
            observedReop: 84.18,
            pfa: 2.35,
            pfr: 3.86,
            maxReop: 100,
            trueReop: 85.69,
            gbMult: 98.47,
            gbLow: 0.04978,
            gbHigh: 0.05025,
            gbPfa: 2,
            gbPfr: 4.18,
            gbCalInt: 8.000924,
            gbMeasRel: 86.47,
            noGbPfa: 2.01,
            noGbPfr: 3.61,
            noGbCalInt: 4.69473132,
            noGbMeasRel: 88.27,
          },
        }}
        isSelected
        isActivePoint
        isTableSelected={false}
        onSelect={vi.fn()}
        onSave={vi.fn()}
        onShowRiskBreakdown={onShowRiskBreakdown}
        visibleColumns={{
          section: false,
          value: false,
          qualifier: false,
          tolerance: false,
          lowLimit: false,
          highLimit: false,
          standardUncertainty: false,
          measurementUncertainty: false,
          tmdeLow: false,
          tmdeHigh: false,
          pfa: true,
          pfr: true,
          tur: false,
          tar: false,
          observedReop: true,
          maxReop: true,
          trueReop: true,
          gbPfa: true,
          gbPfr: true,
          gbMult: true,
          gbLow: true,
          gbHigh: true,
          gbCalInt: true,
          gbMeasRel: true,
          noGbPfa: true,
          noGbPfr: true,
          noGbCalInt: true,
          noGbMeasRel: true,
        }}
      />,
    );

    expect(screen.getByTitle("84.18")).toHaveTextContent("84.18%");
    expect(screen.getByTitle("100")).toHaveTextContent("100.00%");
    expect(screen.getByTitle("85.69")).toHaveTextContent("85.69%");
    expect(screen.getByTitle("86.47")).toHaveTextContent("86.47%");
    expect(screen.getByTitle("8.000924")).toHaveTextContent(
      "8.00",
    );
    expect(screen.getByTitle("2.01")).toHaveTextContent("2.01%");
    expect(screen.getByTitle("3.61")).toHaveTextContent("3.61%");
    expect(screen.getByTitle("4.69473132")).toHaveTextContent(
      "4.69",
    );
    expect(screen.getByTitle("88.27")).toHaveTextContent("88.27%");

    const interactiveMetrics = [
      ["84.18", "observedreop"],
      ["100", "maxreop"],
      ["85.69", "truereop"],
      ["86.47", "gbmeasrel"],
      ["2.01", "nogbpfa"],
      ["3.61", "nogbpfr"],
      ["4.69473132", "calint"],
      ["88.27", "measrel"],
    ];
    interactiveMetrics.forEach(([titlePattern, modalType]) => {
      fireEvent.click(screen.getByTitle(titlePattern), { ctrlKey: true });
      expect(onShowRiskBreakdown).toHaveBeenLastCalledWith(modalType);
    });
  });

  test("hover titles retain full precision while cells stay compact", () => {
    render(
      <SidebarPointItem
        point={{
          id: "point-precision",
          testPointInfo: { parameter: { value: 1, unit: "V" } },
          combined_uncertainty_absolute_base: 0.00999981624765,
          expanded_uncertainty_absolute_base: 0.0199996324953,
          riskMetrics: { tur: 3.141592653589793, pfa: 0.123456789012345 },
        }}
        isSelected
        isActivePoint
        isTableSelected={false}
        onSelect={vi.fn()}
        onSave={vi.fn()}
        visibleColumns={{
          value: false,
          standardUncertainty: true,
          measurementUncertainty: true,
          tur: true,
          pfa: true,
        }}
      />,
    );

    expect(screen.getByTitle("0.00999981624765"))
      .toHaveTextContent("0.01000");
    expect(screen.getByTitle("0.0199996324953"))
      .toHaveTextContent("0.02000");
    expect(screen.getByTitle("3.141592653589793")).toHaveTextContent("3.14");
    expect(screen.getByTitle("0.123456789012345")).toHaveTextContent("0.12%");
  });
});


test("blank UUT and value cell clicks select the point while text clicks edit", () => {
  const onSelect = vi.fn();
  const { container } = render(<SidebarPointItem point={{ id: "blank-target", testPointInfo: { parameter: { value: 10, unit: "V" } } }} uutName="DMM" onSelect={onSelect} onSave={vi.fn()} visibleColumns={{ uut: true, value: true }} />);
  fireEvent.click(container.querySelector(".point-uut-name"));
  fireEvent.click(container.querySelector(".point-value"));
  expect(onSelect).toHaveBeenCalledTimes(2);
  expect(container.querySelector("input")).toBeNull();
  expect(screen.queryByRole("listbox")).toBeNull();
  fireEvent.click(container.querySelector(".point-value-number"));
  expect(container.querySelector("input.sidebar-inline-input.value")).toHaveValue("10");
});

test("bias columns show live UUT and each TMDE's authored native bias separately", () => {
  const { point, session } = biasFixture();
  point.uutTolerance.bias = { value: -.2, unit: "A" };
  const props = { point, requirementSession: session, visibleColumns: { uutBias: true, tmdeBias: true }, onSave: vi.fn(), onSelect: vi.fn() };
  const { container, rerender } = render(<SidebarPointItem {...props} />);
  expect(container.querySelector('[data-sidebar-column="uutBias"]')).toHaveTextContent('-0.2 A');
  const sources = container.querySelectorAll('[data-sidebar-column="tmdeBias"] > span');
  expect(sources).toHaveLength(2);
  expect(sources[0]).toHaveTextContent('Voltage: 0.01 V');
  expect(sources[1]).toHaveTextContent('Resistance: 0.002 Ω');
  const nextSession = structuredClone(session);
  nextSession.tmdes[0].instrument.functions[0].ranges[0].tolerances.bias.value = -.05;
  rerender(<SidebarPointItem {...props} requirementSession={nextSession} />);
  expect(container.querySelector('[data-sidebar-column="tmdeBias"]')).toHaveTextContent('Voltage: -0.05 V');
});

test("commits the edited value when tabbing through both unit controls and leaving the cell", () => {
  const onSave = vi.fn();
  const { container } = render(<SidebarPointItem point={{ id: "p", testPointInfo: { parameter: { value: 5, unit: "V" } } }}
    visibleColumns={{ value: true }} onSave={onSave} onSelect={vi.fn()} />);
  fireEvent.click(container.querySelector('.point-value-number'));
  const input = screen.getByPlaceholderText("Value");
  const base = screen.getByRole("button", { name: "Measurement point unit base unit", exact: true });
  const prefix = screen.getByRole("button", { name: "Measurement point unit prefix", exact: true });
  fireEvent.change(input, { target: { value: "6" } });
  fireEvent.blur(input, { relatedTarget: base });
  fireEvent.blur(base, { relatedTarget: prefix });
  expect(onSave).not.toHaveBeenCalled();
  fireEvent.blur(prefix, { relatedTarget: document.body });
  expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ testPointInfo: { parameter: { value: "6", unit: "V" } } }));
});


test("measurement point units use the searchable instrument picker", () => {
  const onSave = vi.fn();
  const { container } = render(<SidebarPointItem point={{id:"p",testPointInfo:{parameter:{value:5,unit:"V"}}}} visibleColumns={{value:true}} onSave={onSave} onSelect={vi.fn()} />);
  fireEvent.click(screen.getByRole("button", {name:"Edit measurement point value",exact:true}));
  fireEvent.click(screen.getByRole("button", {name:"Measurement point unit base unit",exact:true}));
  const search = document.querySelector(".inline-unit-search");
  expect(search).toBeInTheDocument();
  fireEvent.change(search,{target:{value:"ampere"}});
  fireEvent.click(screen.getByRole("option", {name:/^A\s+Current$/}));
  expect(onSave).toHaveBeenCalledWith(expect.objectContaining({testPointInfo:{parameter:expect.objectContaining({value:5,unit:"A",unitSelectionExplicit:true})}}));
});

test("lets the user choose an overlapping range directly from the visible UUT limit", async () => {
  const save = vi.fn();
  const point = { id: "p", uutTolerance: { rangeSelection: "required" }, testPointInfo: { parameter: { value: 10, unit: "V" } } };
  const uut = { id: "u", ranges: [
    { id: "narrow", min: 0, max: 15, unit: "V", floor: { high: 2, low: -2, unit: "V" } },
    { id: "wide", min: 0, max: 100, unit: "V", floor: { high: 5, low: -5, unit: "V" } },
  ] };
  render(<SidebarPointItem point={point} currentUut={uut} visibleColumns={{ lowLimit: true }} onSelect={vi.fn()} onSave={save} />);
  fireEvent.click(screen.getByRole("button", { name: "Choose UUT range" }));
  fireEvent.click(await screen.findByRole("option", { name: /100/ }));
  expect(save).toHaveBeenCalledWith(expect.objectContaining({ uutTolerance: expect.objectContaining({ rangeId: "wide", rangeSelection: "explicit" }) }));
});

test("keeps prior measurement point widths for the returning SharePoint user and scopes later edits by account", () => {
  const key = "uncertalytics.uiSizing.v1";
  const legacy = { sidebarColumnWidths: { value: 72 } };
  localStorage.setItem(key, JSON.stringify(legacy));
  let clearOwner = setDeviceKeyOverride("sharepoint-user:1");
  try {
    expect(readUiSizingPreferences().sidebarColumnWidths).toEqual({ value: 72 });
    expect(localStorage.getItem(key)).toBeNull();
    clearOwner();
    clearOwner = setDeviceKeyOverride("sharepoint-user:2");
    expect(readUiSizingPreferences().sidebarColumnWidths).toBeUndefined();
    localStorage.setItem(userStorageKey(key), JSON.stringify({ sidebarColumnWidths: { value: 115 } }));
    clearOwner();
    clearOwner = setDeviceKeyOverride("sharepoint-user:1");
    expect(readUiSizingPreferences().sidebarColumnWidths).toEqual({ value: 72 });
  } finally {
    clearOwner();
    localStorage.removeItem(key);
    localStorage.removeItem(key + ":sharepoint-user:1");
    localStorage.removeItem(key + ":sharepoint-user:2");
  }
});
