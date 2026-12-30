import { followScroll } from "./scrollFollow";

const actionPositions = new WeakMap();

// Pointer movement only changes visibility; it must not remeasure every row.
export function updateInstrumentActionHover(layer, pointer = null) {
  const positions = actionPositions.get(layer) || [];
  // A floating library can move without resizing its rows. Keep cached row
  // geometry local to the layer and translate the pointer using its live bounds.
  const bounds = pointer && positions.length ? layer.getBoundingClientRect() : null;
  const scale = bounds && layer.offsetWidth ? bounds.width / layer.offsetWidth || 1 : 1;
  const x = bounds ? (pointer.x - bounds.left) / scale : null;
  const y = bounds ? (pointer.y - bounds.top) / scale : null;
  for (const {action, band, edgeCells, hoverCells, selected, left, right, top, bottom} of positions) {
    const hovered = bounds && x >= left && x <= right && y >= top && y < bottom;
    action.toggleAttribute('data-active', Boolean(hovered || selected));
    band?.toggleAttribute('data-cell-hovered', Boolean(hovered));
    hoverCells.forEach(cell => cell.toggleAttribute('data-cell-hovered', Boolean(hovered)));
    band?.toggleAttribute('data-column-hovered', edgeCells.some(cell => cell.hasAttribute('data-column-hovered')));
  }
}

// Actions occupy a sibling gutter, outside both the table and its scroll area.
// Use rendered row bounds so column changes, rowspans and zoom need no special
// cases. Center within the visible part of a group when it is taller than the
// viewport, keeping the action below the sticky header and above the scrollbar.
export function syncInstrumentActions(container, table, layer, pointer = null, headerFollow = null) {
  if (!layer) return;
  const bounds = layer.getBoundingClientRect();
  const viewport = container.getBoundingClientRect();
  const scale = layer.offsetWidth ? bounds.width / layer.offsetWidth || 1 : 1;
  const containerScale = container.offsetWidth ? viewport.width / container.offsetWidth || 1 : 1;
  // THEAD itself scrolls; its sticky cells are the visible header boundary.
  const headerBottom = Math.max(viewport.top, ...[...(table.tHead?.rows[0]?.cells || [])]
    .map(cell => cell.getBoundingClientRect().bottom));
  const scrollRegion = container.closest('.instrument-table-scroll');
  const scrollBounds = scrollRegion?.getBoundingClientRect();
  const visibleTop = Math.max(viewport.top + container.clientTop * containerScale, headerBottom, scrollBounds?.top ?? -Infinity);
  // Bands run underneath a header that moves by itself.
  const paintTop = headerFollow ? viewport.top : visibleTop;
  const visibleBottom = Math.min(viewport.top + (container.clientTop + container.clientHeight) * containerScale, scrollBounds?.bottom ?? Infinity);
  const rows = [...table.querySelectorAll(':scope > tbody > tr[data-instrument-id]')];
  const groups = new Map(), positions = [];
  const tableScale = containerScale * (parseFloat(getComputedStyle(table).zoom) || 1);
  const surfaces = layer.querySelector('.instrument-action-surfaces');
  const bands = [];
  const surface = (className, top, bottom) => {
    if (!surfaces || bottom <= top) return null;
    const band = document.createElement('div');
    band.className = className;
    band.style.top = `${(top - bounds.top) / scale}px`;
    band.style.height = `${(bottom - top) / scale}px`;
    bands.push(band);
    return band;
  };
  // Extend the actual header/area surfaces, including their themed rules.
  const copySurface = (band, cell) => {
    if (!band || !cell) return;
    const style = getComputedStyle(cell), rowStyle = getComputedStyle(cell.parentElement);
    band.style.backgroundColor = ['transparent', 'rgba(0, 0, 0, 0)'].includes(style.backgroundColor) ? rowStyle.backgroundColor : style.backgroundColor;
    const paint = copyRules(band, style, style, cell.tagName === 'TH', collapsedTop(cell, style));
    paint.style.backgroundColor = band.style.backgroundColor;
    paint.style.backgroundImage = style.backgroundImage;
    // A header extension carries horizontal rules only. A copied side
    // shadow would create a divider inside the independent action strip.
    paint.style.boxShadow = cell.tagName === 'TH'
      ? `inset 0 -1px 0 ${style.getPropertyValue('--instrument-header-divider-color') || style.borderBottomColor}`
      : style.boxShadow;
    paint.style.position = style.position;
    paint.style.willChange = style.willChange;
  };
  // Use the same collapsed-cell painter for gradients, borders and inset
  // highlights. Div borders/pseudo-elements rasterize differently at the seam.
  const collapsedTop = (cell, style) => {
    const previous = cell.parentElement.previousElementSibling?.cells?.[0];
    const above = previous && getComputedStyle(previous);
    return above && parseFloat(above.borderBottomWidth) >= parseFloat(style.borderTopWidth)
      ? above.borderBottom : style.borderTop;
  };
  const copyRules = (band, first, last, header = false, top = first.borderTop) => {
    const paintTable = document.createElement('table');
    paintTable.className = 'instrument-action-paint';
    const zoom = tableScale / scale;
    paintTable.style.zoom = zoom;
    paintTable.style.width = `${100 / zoom}%`;
    paintTable.style.top = `${-(parseFloat(top) || 0) / 2}px`;
    const section = header ? paintTable.createTHead() : paintTable.createTBody();
    const row = section.insertRow();
    row.style.height = `${parseFloat(band.style.height) / zoom}px`;
    const paint = document.createElement(header ? 'th' : 'td');
    paint.style.borderTop = top;
    paint.style.borderBottom = last.borderBottom;
    row.appendChild(paint);
    band.appendChild(paintTable);
    return paint;
  };
  let headerBand = null;
  const header = [...(table.tHead?.rows[0]?.cells || [])].at(-1);
  if (header) {
    const rect = header.getBoundingClientRect();
    // Like the header itself, its extension rests at the top of the table and
    // travels with the page's scroll.
    const travelled = headerFollow ? new DOMMatrix(getComputedStyle(table.tHead).transform).m42 * tableScale : 0;
    const band = surface('instrument-action-header', ...(headerFollow
      ? [rect.top - travelled, rect.bottom - travelled] : [Math.max(viewport.top, rect.top), Math.min(visibleBottom, rect.bottom)]));
    copySurface(band, header);
    headerBand = band;
  }
  table.querySelectorAll(':scope > tbody > tr:not([data-instrument-id])').forEach(row => {
    const rect = row.getBoundingClientRect();
    copySurface(surface('instrument-action-area', Math.max(paintTop, rect.top), Math.min(visibleBottom, rect.bottom)), row.cells[0]);
  });
  const key = node => JSON.stringify([node.dataset.instrumentId, node.dataset.measurementArea]);
  rows.forEach(row => {
    const id = key(row);
    if (!groups.has(id)) groups.set(id, []);
    groups.get(id).push(row);
  });
  for (const action of layer.querySelectorAll(':scope > .instrument-row-action')) {
    const group = groups.get(key(action)) || [];
    // Rows are in document order. The two end rows delimit the instrument;
    // scrolling must not measure every specification between them.
    const top = Math.max(visibleTop, group[0]?.getBoundingClientRect().top ?? Infinity);
    const bottom = Math.min(visibleBottom, group.at(-1)?.getBoundingClientRect().bottom ?? -Infinity);
    const band = surface('instrument-action-band', Math.max(paintTop, group[0]?.getBoundingClientRect().top ?? Infinity), bottom);
    const cellSelected = group.some(row => row.dataset.rangeSelected === 'true' ||
      row.matches(':not([data-selection-key]):is(.selected-row, .selected-spec-row)'));
    if (band) {
      const first = getComputedStyle(group[0].cells[0]), last = getComputedStyle(group.at(-1).cells[0]);
      const areaColor = first.getPropertyValue('--instrument-function-color') || getComputedStyle(group[0]).getPropertyValue('--instrument-function-color');
      band.style.setProperty('--instrument-function-color', areaColor);
      // The portaled delete button cannot inherit the instrument row's accent.
      action.style.setProperty('--function-input-accent', first.getPropertyValue('--function-input-accent') || areaColor);
      copyRules(band, first, last, false, collapsedTop(group[0].cells[0], first));
      band.dataset.instrumentId = action.dataset.instrumentId;
      band.dataset.measurementArea = action.dataset.measurementArea;
      band.toggleAttribute('data-cell-selected', cellSelected);
    }
    const visible = group.length > 0 && bottom - top >= 20 * scale;
    action.hidden = !visible;
    if (!visible) continue;
    action.style.top = `${((top + bottom) / 2 - bounds.top) / scale}px`;
    const selected = group.some(row => row.dataset.rangeSelected === 'true' ||
      row.matches('.selected-row, .selected-spec-row, .instrument-selected, :focus-within'));
    // Follow the adjoining column's tint only; placement and action visibility
    // remain derived from the instrument/area bounds, independent of its cells.
    const edgeCells = group.flatMap(row => [...row.cells].filter(cell => cell.classList.contains('cell-sync')));
    // Collapsed library rows share their hover surface with the delete gutter,
    // including when the pointer crosses from the description onto the button.
    const hoverCells = group.filter(row => row.classList.contains('instrument-library-name-row')).flatMap(row => [...row.cells]);
    positions.push({ action, band, edgeCells, hoverCells, selected,
      left:(viewport.left - bounds.left) / scale, right:bounds.width / scale,
      top:(top - bounds.top) / scale, bottom:(bottom - bounds.top) / scale });
  }
  surfaces?.replaceChildren(...bands);
  if (headerBand && headerFollow) followScroll(headerBand, { ...headerFollow, to: headerFollow.travel / scale });
  actionPositions.set(layer, positions);
  updateInstrumentActionHover(layer, pointer);
}
