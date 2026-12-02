// Only automatic qualifier columns grow with their names and action buttons.
// Measure changed rows together, outside the observed table, so wrapping in a
// deliberately narrowed column never feeds back into its saved width.
export function measureQualifierColumnWidths(table, automaticKeys, cache) {
  const keys = new Set(automaticKeys), widths = {}, pending = [];
  if (!keys.size) return widths;
  let host;
  table.querySelectorAll('td[data-qualifier-cell] > .range-row-cell').forEach(content => {
    const cell = content.closest('td'), depth = Number(cell.dataset.qualifierCell) || 1;
    const key = depth === 1 ? 'qualifier' : `qualifier${depth}`;
    if (!keys.has(key)) return;
    const style = getComputedStyle(cell);
    const inputs = [...content.querySelectorAll('input, textarea')];
    const signature = [style.font, style.paddingLeft, style.paddingRight, content.textContent,
      ...inputs.map(input => `${input.value}:${input.style.width}`)].join('|');
    const previous = cache.get(content);
    if (previous?.signature === signature) {
      widths[key] = Math.max(widths[key] || 0, previous.width);
      return;
    }
    if (!host) {
      host = document.createElement('div');
      host.className = 'uncertainty-module';
      host.style.cssText = 'position:fixed;left:-100000px;top:0;visibility:hidden;pointer-events:none;width:max-content;';
    }
    const tableContext = document.createElement('div');
    tableContext.className = 'instrument-equipment-table';
    const cellContext = document.createElement('div');
    cellContext.className = 'qualifier-range-cell';
    cellContext.dataset.actionsSelected = 'true';
    const probe = content.cloneNode(true);
    probe.querySelectorAll('[id]').forEach(node => node.removeAttribute('id'));
    probe.style.cssText = `display:flex;flex-wrap:nowrap;width:max-content;max-width:none;min-width:0;font:${style.font};`;
    probe.querySelectorAll('.inline-range-editor, .inline-range-main, .range-row-controls').forEach(node => {
      node.style.width = 'max-content'; node.style.maxWidth = 'none'; node.style.minWidth = '0';
      node.style.flex = '0 0 auto'; node.style.flexWrap = 'nowrap';
    });
    probe.querySelectorAll('.inline-tolerance-summary, .inline-qualifier-input').forEach(node => {
      node.style.maxWidth = 'none'; node.style.whiteSpace = 'pre'; node.style.overflowWrap = 'normal';
    });
    probe.querySelectorAll('.range-row-controls').forEach(node => { node.style.display = 'inline-flex'; });
    probe.querySelectorAll('input, textarea').forEach((node, index) => { node.value = inputs[index]?.value || ''; });
    cellContext.appendChild(probe); tableContext.appendChild(cellContext); host.appendChild(tableContext);
    pending.push({ key, content, signature, probe, padding: (parseFloat(style.paddingLeft) || 0) + (parseFloat(style.paddingRight) || 0) + 2 });
  });
  if (host) {
    document.body.appendChild(host);
    try {
      pending.forEach(({ key, content, signature, probe, padding }) => {
        const width = Math.ceil(Math.max(probe.offsetWidth, probe.scrollWidth) + padding);
        cache.set(content, { signature, width });
        widths[key] = Math.max(widths[key] || 0, width);
      });
    } finally { host.remove(); }
  }
  return widths;
}
