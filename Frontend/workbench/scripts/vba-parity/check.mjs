#!/usr/bin/env node
/**
 * Checks the app's math against an Unc Tool workbook.
 *
 *   npm run parity:vba -- <workbook.xlsm> [--report page.html] [--random 1000] [--accept "V8.03"]
 *
 * 1. Lists the VBA procedures that changed since the version the app follows
 *    (release.json), and where the app ports each one.
 * 2. Runs the workbook's own VBA and the app on the same inputs and compares
 *    every output. Excel is not needed and the workbook is only read.
 * 3. With --report, writes one page with each VBA procedure next to its port.
 * 4. With --accept, records this workbook as the version the app follows. Do
 *    this once the reported changes are ported and the numbers agree.
 *
 * Exits with 1 if anything changed or disagrees.
 */
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { availableParallelism, tmpdir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { Worker } from 'node:worker_threads';
import { findPorts } from './crosswalk.mjs';
import { whyNotPorted } from './coverage.mjs';
import { compareForms } from './forms.mjs';
import { renderReport } from './report.mjs';
import { listProcedures, loadVba } from './vbaSource.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const RELEASE = join(here, 'release.json');

/** What differs between the recorded release and this workbook's procedures. */
export function compareSource(release, procedures) {
  const before = release.procedures;
  return {
    changed: Object.keys(procedures).filter((name) => before[name] && before[name] !== procedures[name].fingerprint),
    added: Object.keys(procedures).filter((name) => !before[name]),
    removed: Object.keys(before).filter((name) => !procedures[name]),
  };
}

async function bundleApp(folder) {
  const { build } = await import('esbuild');
  const outfile = join(folder, 'app.mjs');
  // The budget code also loads the app's server address, which needs a browser and Vite.
  const banner = { js: "globalThis.window ??= { location: { hostname: 'localhost' } };" };
  const define = { 'import.meta.env': '{}' };
  await build({ entryPoints: [join(here, 'appEntry.js')], outfile, bundle: true, format: 'esm', platform: 'node', logLevel: 'error', banner, define });
  return pathToFileURL(outfile).href;
}

async function compareRisk(workbook, appBundle, randomCount) {
  const shares = Math.min(4, Math.max(1, availableParallelism() - 1));
  const parts = await Promise.all(Array.from({ length: shares }, (_, share) => new Promise((done, fail) => {
    const worker = new Worker(new URL('./compare.worker.mjs', import.meta.url), { workerData: { workbook, appBundle, randomCount, share, shares } });
    worker.once('message', done);
    worker.once('error', fail);
  })));
  return {
    cases: parts.reduce((sum, part) => sum + part.cases, 0), numbers: parts.reduce((sum, part) => sum + part.numbers, 0),
    worst: Math.max(...parts.map((part) => part.worst)), failures: parts.flatMap((part) => part.failures),
  };
}

async function main() {
  const { values, positionals } = parseArgs({ allowPositionals: true, options: {
    report: { type: 'string' }, random: { type: 'string', default: '1000' }, accept: { type: 'string' },
  } });
  if (positionals.length !== 1) throw new Error('Usage: npm run parity:vba -- <workbook.xlsm> [--report page.html] [--random 1000] [--accept "V8.03"]');
  // npm runs scripts from the package folder; resolve paths from where the person is.
  const from = (path) => resolve(process.env.INIT_CWD ?? '.', path);
  const workbook = from(positionals[0]);
  const { sha256, modules } = loadVba(workbook);
  const procedures = listProcedures(modules);
  const release = JSON.parse(readFileSync(RELEASE, 'utf8'));
  const ports = findPorts();
  const where = (name) => {
    const found = ports.filter((port) => port.names.includes(name)).map((port) => `${port.file}:${port.line}`);
    return found.length ? found.join(', ') : `not ported: ${whyNotPorted(name) ?? 'new to this check, decide whether the app needs it'}`;
  };

  console.log(`${basename(workbook)}\nSHA-256 ${sha256}`);
  const source = compareSource(release, procedures);
  const total = source.changed.length + source.added.length + source.removed.length;
  console.log(`\nVBA source against ${release.label}: ${total ? `${total} procedures differ` : `all ${Object.keys(procedures).length} procedures are the same`}`);
  for (const [kind, names] of Object.entries(source)) for (const name of names) console.log(`  ${kind.padEnd(8)}${name}\n          ${where(name)}`);

  const folder = mkdtempSync(join(tmpdir(), 'vba-parity-'));
  let risk;
  let forms;
  try {
    const appBundle = await bundleApp(folder);
    risk = await compareRisk(workbook, appBundle, Number(values.random));
    forms = compareForms(modules, await import(appBundle));
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
  const show = (name, compared, worst, failures) => console.log(`  ${failures ? 'DIFFERENT' : 'same     '} ${name}: ${compared}, largest relative difference ${worst.toExponential(1)}${failures ? `, ${failures} differences` : ''}`);
  console.log('\nCalculated by the workbook\'s VBA and by the app');
  show('Risk, mitigation and intervals', `${risk.cases} rows, ${risk.numbers} numbers`, risk.worst, risk.failures.length);
  for (const { name, input, output, workbook: vba, app } of risk.failures.slice(0, 10)) console.log(`            ${name} ${output}: workbook ${vba}, app ${app}\n              ${JSON.stringify(input)}`);
  for (const form of forms) {
    show(form.name, `${form.compared} values`, form.worst, form.failures.length);
    for (const failure of form.failures.slice(0, 5)) console.log(`            ${failure}`);
  }

  if (values.report) {
    writeFileSync(from(values.report), renderReport({ workbook: basename(workbook), sha256, release, procedures, ports, source, risk, forms, whyNotPorted }));
    console.log(`\nSide-by-side page: ${from(values.report)}\nIt contains the workbook's VBA, so keep it out of the public repository.`);
  }
  const different = risk.failures.length + forms.reduce((sum, form) => sum + form.failures.length, 0);
  if (values.accept) {
    if (different) throw new Error('Not recorded: the app and the workbook still disagree.');
    const fingerprints = Object.fromEntries(Object.entries(procedures).map(([name, procedure]) => [name, procedure.fingerprint]));
    writeFileSync(RELEASE, `${JSON.stringify({ label: values.accept, workbook: basename(workbook), sha256, procedures: fingerprints }, null, 1)}\n`);
    console.log(`\nRecorded as ${values.accept} in ${RELEASE}`);
  } else if (total || different) process.exitCode = 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main().catch((error) => { console.error(error.message); process.exitCode = 1; });
}
