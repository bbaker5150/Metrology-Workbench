/** Builds the side-by-side page: each workbook procedure next to the app code that ports it. */
import { stripComment } from './vbaSource.mjs';

const escape = (text) => String(text).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const anchor = (name) => `p-${name.replace(/\W/g, '-')}`;

const NUMBER = /(?<![\w.])(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?/g;
const numbersIn = (code) => new Set([...code.matchAll(NUMBER)].map((match) => Number(match[0])));

/**
 * Numbers written in the VBA that the port does not contain: a quick way to
 * spot a mistyped coefficient. Error codes, text, and small whole numbers are
 * left out. A constant the app gives a name counts, e.g. GB_SEARCH_ITERS = 80.
 */
export function numbersMissingFromPort(vba, code, constants) {
  const statements = vba.split('\n').map(stripComment).join('\n').replace(/[ \t]_[ \t]*\n/g, ' ')
    .split('\n').filter((line) => !/Err\.Raise|vbObjectError/i.test(line)).join('\n').replace(/"[^"]*"/g, '');
  const present = numbersIn(code.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, ''));
  for (const [name, value] of Object.entries(constants)) if (new RegExp(`\\b${name}\\b`).test(code)) present.add(value);
  return [...numbersIn(statements)].filter((value) => (!Number.isInteger(value) || value > 12) && !present.has(value));
}

export function namedConstants(ports) {
  const found = {};
  for (const { code } of ports) for (const [, name, value] of code.matchAll(/^export const (\w+) = ([-\d.e]+);/gm)) found[name] = Number(value);
  return found;
}

function codeBlock(text, firstLine, comment, hideComments = false) {
  const rows = text.split('\n').map((line, at) => {
    const at0 = comment(line);
    const body = at0 < 0 ? escape(line) : `${escape(line.slice(0, at0))}<i>${escape(line.slice(at0))}</i>`;
    return `<span class="l${hideComments && at0 >= 0 && !line.slice(0, at0).trim() ? ' c' : ''}" data-n="${firstLine + at}">${body || ' '}</span>`;
  });
  return `<pre tabindex="0">${rows.join('')}</pre>`;
}
const vbaComment = (line) => { const code = stripComment(line); return code.length < line.length ? code.length : -1; };
const jsCommentFinder = () => {
  let block = false;
  return (line) => {
    if (block) { if (line.includes('*/')) block = false; return 0; }
    const start = line.search(/\/\*|(?<!:)\/\//);
    if (start >= 0 && line.startsWith('/*', start) && !line.includes('*/', start)) block = true;
    return start;
  };
};

const STYLE = `
:root{color-scheme:light dark;--bg:#fbfbfa;--panel:#fff;--ink:#1c2024;--soft:#5c6670;--line:#d9dde1;--accent:#0b5cad;--ok:#1a7f4b;--bad:#b3261e;--warn:#8a5a00;--comment:#4c7a5a}
@media (prefers-color-scheme:dark){:root{--bg:#15181b;--panel:#1c2024;--ink:#e6e9ec;--soft:#9aa5b0;--line:#333a41;--accent:#7db8f5;--ok:#6fcf97;--bad:#ff8a80;--warn:#e6b450;--comment:#8dbb9b}}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--ink);font:15px/1.5 "Segoe UI",system-ui,sans-serif}
a{color:var(--accent)}code,pre{font-family:Consolas,"SF Mono",Menlo,monospace}
.page{display:grid;grid-template-columns:270px minmax(0,1fr)}
nav{position:sticky;top:0;height:100vh;overflow:auto;padding:16px;border-right:1px solid var(--line);background:var(--panel);font-size:13px}
nav input{width:100%;padding:7px 9px;border:1px solid var(--line);border-radius:4px;background:var(--bg);color:inherit;font:inherit}
nav h3{margin:16px 0 4px;font-size:12px;color:var(--soft);font-weight:600}nav a{display:block;padding:2px 0;text-decoration:none;overflow-wrap:anywhere}nav a:hover{text-decoration:underline}
main{padding:28px 32px 80px;min-width:0}h1{font-size:26px;margin:0 0 4px}h2{font-size:20px;margin:44px 0 8px}p{max-width:75ch}
.soft{color:var(--soft)}.hash{font:12px Consolas,monospace;overflow-wrap:anywhere}
table{border-collapse:collapse;margin:12px 0}th,td{text-align:left;padding:6px 18px 6px 0;border-bottom:1px solid var(--line);vertical-align:top}td.n{text-align:right;font-variant-numeric:tabular-nums}
.ok{color:var(--ok)}.bad{color:var(--bad)}.warn{color:var(--warn)}
article{margin:0 0 28px;scroll-margin-top:12px}article h3{font-size:16px;margin:0 0 6px;font-family:Consolas,monospace}
.pair{display:grid;grid-template-columns:1fr 1fr;border:1px solid var(--line);background:var(--panel)}
.side{min-width:0}.side+.side{border-left:1px solid var(--line)}.side>div{padding:6px 12px;font-size:12px;color:var(--soft);border-bottom:1px solid var(--line);overflow-wrap:anywhere}
pre{margin:0;padding:8px 0;font-size:12px;line-height:1.5;overflow:auto;max-height:75vh;tab-size:4}pre i{color:var(--comment);font-style:normal}
.l{display:block;padding-right:12px;width:max-content;min-width:100%}.l::before{content:attr(data-n);display:inline-block;width:44px;margin-right:12px;text-align:right;color:var(--soft);opacity:.7;user-select:none}
.c{display:none}body:has(#comments:checked) .c{display:block}.note{font-size:13px;margin:6px 0 0}details{margin:4px 0}summary{cursor:pointer}
@media (max-width:1000px){.page{display:block}nav{position:static;height:auto;max-height:40vh}main{padding:20px 14px}.pair{grid-template-columns:1fr}.side+.side{border-left:0;border-top:1px solid var(--line)}}
@media print{nav{display:none}.page{display:block}pre{max-height:none;white-space:pre-wrap}.l{width:auto}}`;

const SCRIPT = `const box=document.querySelector('nav input');box.addEventListener('input',()=>{const q=box.value.trim().toLowerCase();
document.querySelectorAll('nav [data-name]').forEach(a=>{a.hidden=!a.dataset.name.toLowerCase().includes(q)});
document.querySelectorAll('nav section').forEach(s=>{s.hidden=!s.querySelector('[data-name]:not([hidden])')})});`;

export function renderReport({ workbook, sha256, release, procedures, ports, source, risk, forms, whyNotPorted }) {
  const constants = namedConstants(ports);
  const portsOf = (name) => ports.filter((port) => port.names.includes(name));
  const status = (name) => (source.changed.includes(name) ? `changed since ${release.label}` : source.added.includes(name) ? `new since ${release.label}` : '');
  const names = Object.keys(procedures);
  const ported = names.filter((name) => portsOf(name).length);
  const moduleNames = [...new Set(ported.map((name) => procedures[name].module))]
    .sort((a, b) => (b === 'modRiskBackend') - (a === 'modRiskBackend') || a.localeCompare(b));
  const inModule = (module) => ported.filter((name) => procedures[name].module === module);

  const results = [{ name: 'Risk, mitigation and intervals (ComputeOneRow)', compared: risk.numbers, worst: risk.worst, failures: risk.failures }, ...forms];
  const resultRow = ({ name, compared, worst, failures }) => `<tr><td>${escape(name)}</td><td class="n">${compared.toLocaleString('en-US')}</td><td class="n">${worst.toExponential(1)}</td><td class="${failures.length ? 'bad' : 'ok'}">${failures.length ? `${failures.length} differences` : 'Same'}</td></tr>`;
  const sourceList = Object.entries(source).flatMap(([kind, list]) => list.map((name) => `<li>${kind}: ${procedures[name] && portsOf(name).length ? `<a href="#${anchor(name)}">${escape(name)}</a>` : escape(name)}</li>`));

  const article = (name) => {
    const procedure = procedures[name];
    const code = portsOf(name);
    const missing = numbersMissingFromPort(procedure.text, code.map((port) => port.code).join('\n'), constants);
    return `<article id="${anchor(name)}"><h3>${escape(name)}</h3>${status(name) ? `<p class="note warn">This procedure is ${status(name)}.</p>` : ''}
<div class="pair"><div class="side"><div>Workbook, module ${escape(procedure.module)}, line ${procedure.line}</div>${codeBlock(procedure.text, procedure.line, vbaComment)}</div>
<div class="side">${code.map((port) => `<div>App, ${escape(port.file)}:${port.line}</div>${codeBlock(port.code, port.line, jsCommentFinder(), true)}`).join('')}</div></div>
${missing.length ? `<p class="note soft">Numbers in the VBA that are not in this app code: ${missing.join(', ')}</p>` : ''}</article>`;
  };
  const reasons = {};
  for (const name of names.filter((item) => !portsOf(item).length)) (reasons[whyNotPorted(name) ?? 'New: not reviewed yet.'] ??= []).push(name);

  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Workbook and app math, side by side</title><style>${STYLE}</style></head><body><div class="page">
<nav aria-label="Procedures"><input type="search" placeholder="Find a procedure" aria-label="Find a procedure">
${moduleNames.map((module) => `<section><h3>${escape(module)}</h3>${inModule(module).map((name) => `<a href="#${anchor(name)}" data-name="${escape(name)}">${escape(procedures[name].name)}</a>`).join('')}</section>`).join('')}</nav>
<main><h1>Workbook and app math, side by side</h1>
<p>Each VBA procedure from ${escape(workbook)} is shown on the left, unedited, with the Uncertalytics code that ports it on the right.</p>
<p class="hash soft">SHA-256 ${sha256}</p>
<p><label><input type="checkbox" id="comments"> Show the comments in the app code. They quote the VBA and explain each difference in form.</label></p>
<h2>Results</h2><p>The same inputs were calculated by the workbook's own VBA and by the app. Desktop Excel was not used: the VBA was translated to JavaScript and run outside Excel. ${risk.cases.toLocaleString('en-US')} risk rows were compared, covering all six tolerance types, five interval models, bias, guardbands, resolution, blank cells and invalid entries.</p>
<table><thead><tr><th>Calculation</th><th>Values compared</th><th>Largest relative difference</th><th>Result</th></tr></thead><tbody>${results.map(resultRow).join('')}</tbody></table>
<h2>VBA changes since ${escape(release.label)}</h2>${sourceList.length ? `<ul>${sourceList.join('')}</ul>` : `<p>None. All ${names.length} procedures and declaration blocks match the version the app follows.</p>`}
${moduleNames.map((module) => `<h2>${escape(module)}</h2>${inModule(module).map(article).join('')}`).join('')}
<h2>Workbook code with no counterpart in the app</h2>${Object.entries(reasons).map(([reason, list]) => `<details><summary>${escape(reason)} (${list.length})</summary><p>${list.map(escape).join(', ')}</p></details>`).join('')}
</main></div><script>${SCRIPT}</script></body></html>`;
}
