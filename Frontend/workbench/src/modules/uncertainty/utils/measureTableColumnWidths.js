// Measure a hidden, unconstrained copy so fitting a column includes flex badges,
// merged cells and open editors without disturbing the visible table geometry.
// `span` names cells that may reach over several columns. The widest of those is
// returned as `spanned`, since no single column's width can show it.
export function measureTableColumnWidths(table, dataKey, { exclude = null, span = null } = {}) {
  if (!table?.offsetWidth) return {};
  const clone = table.cloneNode(true);
  clone.inert = true;
  clone.setAttribute('aria-hidden', 'true');
  clone.removeAttribute('id');
  clone.querySelectorAll('[id]').forEach(node => node.removeAttribute('id'));
  clone.querySelectorAll('colgroup').forEach(node => node.remove());
  // Nested lookup/equation editors have their own intrinsic sizing rules.
  // The live-layout hook measures those separately, avoiding circular 100%
  // widths inside an unconstrained auto-layout table.
  if (exclude) clone.querySelectorAll(exclude).forEach(node => node.remove());
  for (const [key, value] of Object.entries({ position: 'absolute', visibility: 'hidden', pointerEvents: 'none', left: '0', top: '0', width: 'max-content', minWidth: '0', maxWidth: 'none', tableLayout: 'auto' })) clone.style[key] = value;
  clone.style.setProperty('width', 'max-content', 'important');
  clone.style.setProperty('--instrument-live-table-width', 'max-content');
  clone.style.setProperty('--budget-table-min-width', '0px');
  clone.querySelectorAll('th, td, .inline-desc-combined, .inline-tolerance-summary, .uut-description-content, .instrument-resizable-header-content, .budget-resizable-header-content').forEach(node => {
    node.style.setProperty('white-space', 'nowrap', 'important');
    node.style.setProperty('max-width', 'none', 'important');
    node.style.setProperty('width', 'max-content', 'important');
    node.style.setProperty('overflow', 'visible', 'important');
  });
  const spanning = span ? [...clone.querySelectorAll(span)].filter(cell => cell.colSpan > 1) : [];
  spanning.forEach(cell => [...cell.children].forEach(node => node.style.setProperty('width', 'max-content', 'important')));
  table.parentElement.append(clone);
  try {
    const scale = clone.getBoundingClientRect().width / clone.offsetWidth || 1;
    const widths = Object.fromEntries([...clone.tHead.rows[0].cells].map(cell => [cell.dataset[dataKey], Math.ceil(cell.getBoundingClientRect().width / scale) + 2]));
    if (spanning.length) {
      const style = getComputedStyle(spanning[0]);
      const edges = ['paddingLeft', 'paddingRight', 'borderLeftWidth', 'borderRightWidth'].reduce((sum, name) => sum + (parseFloat(style[name]) || 0), 0);
      widths.spanned = Math.ceil(Math.max(...spanning.map(cell => [...cell.children].reduce((sum, node) => sum + node.getBoundingClientRect().width / scale, 0))) + edges) + 2;
    }
    return widths;
  } finally { clone.remove(); }
}
