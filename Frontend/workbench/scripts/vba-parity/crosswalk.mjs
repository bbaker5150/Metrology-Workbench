/**
 * Finds which app code ports which workbook procedure.
 *
 * App code carries a heading comment above each port:
 *
 *   // ── modRiskBackend › NormalPDF ─────────────
 *   // ── modRiskBackend › RecommendMitigation_DS / RecommendMitigation_SS ───
 *   // ── frmUUTTolerance › IVTerm; frmTMDETolerance › IVTerm (a note) ───
 *
 * A port runs to the next heading, the next banner comment, or "// ── end ──".
 */
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

export const WORKBENCH = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const PORTED_CODE = join(WORKBENCH, 'src/modules/uncertainty/utils');
const HEADING = /^\s*\/\/ ── (.+?) ──+$/;

export function readHeadings(source, file = '') {
  const ports = [];
  const lines = source.split('\n');
  let open = null;
  const close = (end) => {
    if (open) { open.code = lines.slice(open.line - 1, end).join('\n').trimEnd(); open = null; }
  };
  lines.forEach((text, index) => {
    const heading = HEADING.exec(text)?.[1];
    if (heading === 'end' || (open && /^\/\* =+/.test(text))) { close(index); return; }
    if (!heading?.includes('›')) return;
    close(index);
    const names = heading.replace(/ \([^)]*\)$/, '').split(';').flatMap((part) => {
      const [module, procedures] = part.split('›').map((item) => item.trim());
      return procedures.split(' / ').map((procedure) => `${module}.${procedure.trim()}`);
    });
    open = { names, file, line: index + 1 };
    ports.push(open);
  });
  close(lines.length);
  return ports;
}

/** Every port in the app, as [{ names: ['module.Procedure'], file, line, code }]. */
export function findPorts(root = PORTED_CODE) {
  return readdirSync(root, { recursive: true })
    .filter((name) => /\.jsx?$/.test(name) && !/\.(test|fixtures)\./.test(name)).sort()
    .flatMap((name) => {
      const path = join(root, name);
      return readHeadings(readFileSync(path, 'utf8'), relative(WORKBENCH, path).split(sep).join('/'));
    });
}
