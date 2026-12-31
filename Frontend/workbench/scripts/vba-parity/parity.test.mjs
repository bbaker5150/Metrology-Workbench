// The workbook itself is not in the repository, so these tests cover the tool
// and the map between workbook and app. `npm run parity:vba` does the comparison.
// @vitest-environment node
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { buildCases } from './cases.mjs';
import { compareSource } from './check.mjs';
import { whyNotPorted } from './coverage.mjs';
import { findPorts, readHeadings } from './crosswalk.mjs';
import { numbersMissingFromPort, renderReport } from './report.mjs';
import { compileVba } from './vbaRuntime.mjs';
import { listProcedures, procedureFingerprint } from './vbaSource.mjs';

const release = JSON.parse(readFileSync(new URL('./release.json', import.meta.url), 'utf8'));

describe('map between the workbook and the app', () => {
  const ports = findPorts();
  it('only names procedures the workbook has', () => {
    expect(ports.flatMap((port) => port.names).filter((name) => !release.procedures[name])).toEqual([]);
  });
  it('gives every workbook procedure a port or a reason', () => {
    const ported = new Set(ports.flatMap((port) => port.names));
    expect(Object.keys(release.procedures).filter((name) => !ported.has(name) && !whyNotPorted(name))).toEqual([]);
  });
  it('reads headings, shared headings, notes and end markers', () => {
    const [first, second, ...rest] = readHeadings('// ── a › One / Two; b › One (a note) ────\nconst x = 1;\n// ── end ──\nother();\n// ── a › Three ────\ny();');
    expect(first).toMatchObject({ names: ['a.One', 'a.Two', 'b.One'], line: 1 });
    expect(first.code).toContain('const x = 1;');
    expect(first.code).not.toContain('other()');
    expect(second).toMatchObject({ names: ['a.Three'], line: 5 });
    expect(rest).toEqual([]);
  });
});

describe('changes between workbook versions', () => {
  const source = (body) => ({ m: `Option Explicit\nPrivate Const LIMIT# = 0.5\n\nPrivate Function F(x As Double) As Double\n${body}\nEnd Function\n` });
  const fingerprints = (modules) => Object.fromEntries(Object.entries(listProcedures(modules)).map(([name, item]) => [name, item.fingerprint]));
  it('ignores comments, spacing and letter case, but not code, text or constants', () => {
    const base = '    F = x * 2#   \'doubles\n    If x > 1 Then F = "A b"';
    const before = { procedures: fingerprints(source(base)) };
    const same = source('  F=X*2#\n\n  if x>1 then F="A b" \' note');
    expect(compareSource(before, listProcedures(same))).toEqual({ changed: [], added: [], removed: [] });
    expect(compareSource(before, listProcedures(source(base.replace('2#', '3#')))).changed).toEqual(['m.F']);
    expect(compareSource(before, listProcedures(source(base.replace('A b', 'a b')))).changed).toEqual(['m.F']);
    const constant = { m: source(base).m.replace('0.5', '0.6') };
    expect(compareSource(before, listProcedures(constant)).changed).toEqual(['m.Declarations']);
    const renamed = compareSource(before, listProcedures({ m: source(base).m.replace('F(x', 'G(x') }));
    expect([renamed.added, renamed.removed]).toEqual([['m.G'], ['m.F']]);
  });
  it('joins continued lines before fingerprinting', () => {
    expect(procedureFingerprint('a = b + _\n    c')).toBe(procedureFingerprint('a = b + c'));
  });
});

describe('running VBA outside Excel', () => {
  const run = (source, name, ...args) => compileVba(source, [name]).procedures[name.toLowerCase()](...args);
  it('follows VBA rules for precedence, rounding, loops and ByRef', () => {
    expect(run('Function P(x As Double) As Double\n P = -x ^ 2 + 7 \\ 2 + 7 Mod 4\nEnd Function', 'P', 3)).toBe(-9 + 3 + 3);
    expect(run('Function R(x As Double) As Double\n R = Round(x, 0)\nEnd Function', 'R', 2.5)).toBe(2);
    expect(run('Function S(n As Long) As Double\n Dim i As Long\n For i = 1 To n\n  If i = 4 Then Exit For\n  S = S + i\n Next i\nEnd Function', 'S', 9)).toBe(6);
    expect(run('Sub Add(ByRef a As Double, ByVal b As Double)\n a = a + 1\n b = b + 1\nEnd Sub\nFunction T() As Double\n Dim a As Double\n Dim b As Double\n Add a, b\n T = a * 10 + b\nEnd Function', 'T')).toBe(10);
  });
  it('sends errors to the On Error label', () => {
    const source = 'Function E(x As Variant) As Double\n On Error GoTo bad\n E = CDbl(x)\n Exit Function\nbad:\n E = -1\nEnd Function';
    expect(run(source, 'E', '2.5')).toBe(2.5);
    expect(run(source, 'E', 'text')).toBe(-1);
  });
  it('refuses VBA it does not know instead of guessing', () => {
    expect(() => compileVba('Function U() As Double\n U = Unheard(1)\nEnd Function', ['U'])).toThrow(/unheard/i);
  });
});

it('compares the same inputs every time', () => {
  expect(buildCases(20)).toEqual(buildCases(20));
  expect(new Set(buildCases(0).map(({ input }) => JSON.stringify(input))).size).toBeGreaterThan(3000);
});

it('points out a coefficient that differs from the VBA', () => {
  const vba = "x = 0.2316419 * 80 'not 99.5\nErr.Raise 5201, , \"above 77.7\"";
  expect(numbersMissingFromPort(vba, 'const x = 0.2316419 * STEPS; // 80', { STEPS: 80 })).toEqual([]);
  expect(numbersMissingFromPort(vba, 'const x = 0.2316491 * STEPS;', { STEPS: 80 })).toEqual([0.2316419]);
});

it('writes a page that shows VBA as text, never as markup', () => {
  const procedures = listProcedures({ m: 'Function F() As String\n F = "<script>x</script>"\nEnd Function' });
  const page = renderReport({ workbook: 'a<b>.xlsm', sha256: 'x', release: { label: 'V1' }, procedures,
    ports: [{ names: ['m.F'], file: 'f.js', line: 1, code: '// note\nf();' }], source: { changed: ['m.F'], added: [], removed: [] },
    risk: { cases: 1, numbers: 1, worst: 0, failures: [] }, forms: [], whyNotPorted });
  expect(page).toContain('&lt;script&gt;x&lt;/script&gt;');
  expect(page).toContain('a&lt;b&gt;.xlsm');
  expect(page).toContain('changed since V1');
});
