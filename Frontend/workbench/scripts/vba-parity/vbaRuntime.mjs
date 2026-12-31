/**
 * Runs the workbook's own VBA procedures in Node, so they can be compared with
 * the app on many thousands of inputs without Excel.
 *
 * This is a translator, not a port: it reads whatever source the supplied
 * workbook contains and converts it statement by statement. It knows nothing
 * about risk, guardbands or intervals. An unsupported statement stops the run
 * with its line, rather than being skipped.
 *
 * VBA rules that affect numbers and are reproduced here:
 *   - parameters are ByRef unless declared ByVal; user-defined types copy on assignment
 *   - unary minus binds more loosely than ^ (-2 ^ 2 is -4)
 *   - division by zero, Log of a non-positive value and overflow raise an error,
 *     which On Error GoTo then catches (JavaScript would carry on with Infinity)
 *   - CLng and Round send ties to the even integer; Int floors
 *   - an Empty cell converts to "" or 0 and counts as numeric
 */
import { splitProcedures, stripComment } from './vbaSource.mjs';

const TOKEN = /\s*(?:("(?:[^"]|"")*")|(&H[0-9A-F]+&?)|((?:\d+\.?\d*|\.\d+)(?:E[+-]?\d+)?[#&!]?)|([A-Za-z_]\w*[$%#!]?)|(<>|<=|>=|:=|[-+*/\\^&=<>(),.]))/iy;

function tokenize(text) {
  const tokens = [];
  TOKEN.lastIndex = 0;
  while (TOKEN.lastIndex < text.trimEnd().length) {
    const at = TOKEN.lastIndex;
    const match = TOKEN.exec(text);
    if (!match) throw new Error(`cannot read "${text.slice(at)}"`);
    const [, string, hex, number, word, symbol] = match;
    if (string !== undefined) tokens.push({ type: 'string', value: string.slice(1, -1).replace(/""/g, '"') });
    else if (hex) tokens.push({ type: 'number', value: String(parseInt(hex.slice(2), 16)) });
    else if (number) tokens.push({ type: 'number', value: number.replace(/[#&!]$/, '') });
    else if (word) tokens.push({ type: 'word', value: word.toLowerCase().replace(/[$%#!]$/, '') });
    else tokens.push({ type: 'symbol', value: symbol });
  }
  return tokens;
}

/** Physical lines -> logical statements: joins " _", drops comments, splits on ":". */
function statements(text) {
  const result = [];
  let pending = '';
  text.split('\n').forEach((raw, index) => {
    const line = stripComment(raw).trimEnd();
    if (/(^|\s)_$/.test(line)) { pending += `${line.slice(0, -1)} `; return; }
    const full = (pending + line).trim();
    pending = '';
    if (!full) return;
    if (/^\w+:$/.test(full)) { result.push({ label: full.slice(0, -1).toLowerCase(), line: index }); return; }
    // Keep a one-line If whole; its own branches are split when it is compiled.
    if (/^if\b.*\bthen\s+\S/i.test(full)) result.push({ text: full, line: index });
    else splitColons(full).forEach((part) => result.push({ text: part, line: index }));
  });
  return result;
}

function splitColons(text) {
  const parts = [];
  let quoted = false;
  let start = 0;
  for (let i = 0; i < text.length; i++) {
    if (text[i] === '"') quoted = !quoted;
    else if (text[i] === ':' && !quoted && text[i + 1] !== '=') { parts.push(text.slice(start, i)); start = i + 1; }
  }
  parts.push(text.slice(start));
  return parts.map((part) => part.trim()).filter(Boolean);
}

const splitTop = (tokens, symbol) => {
  const parts = [[]];
  let depth = 0;
  for (const token of tokens) {
    if (token.type === 'symbol' && token.value === '(') depth++;
    if (token.type === 'symbol' && token.value === ')') depth--;
    if (!depth && token.type === 'symbol' && token.value === symbol) parts.push([]);
    else parts.at(-1).push(token);
  }
  return parts;
};

const DEFAULTS = { double: '0', single: '0', long: '0', integer: '0', boolean: 'false', string: '""' };

/** Parse "a As Double, b() As Long" declarations. */
function parseDeclarations(text) {
  return splitTop(tokenize(text), ',').map((tokens) => {
    const words = tokens.map((token) => token.value);
    const name = words[0];
    const as = words.indexOf('as');
    return { name, isArray: words[1] === '(', type: as > 0 ? words[as + 1] : 'variant' };
  });
}

function parseSignature(line) {
  const match = /^(?:(?:public|private|friend)\s+)?(function|sub)\s+(\w+)\s*\((.*)\)\s*(?:as\s+(\w+))?\s*$/i.exec(line);
  if (!match) throw new Error(`cannot read declaration: ${line}`);
  const params = match[3].trim() ? splitTop(tokenize(match[3]), ',').map((tokens) => {
    const words = tokens.map((token) => token.value);
    let at = 0;
    const param = { byRef: true, optional: false, type: 'variant' };
    for (;; at++) {
      if (words[at] === 'optional') param.optional = true;
      else if (words[at] === 'byval') param.byRef = false;
      else if (words[at] !== 'byref') break;
    }
    param.name = words[at];
    param.isArray = words[at + 1] === '(';
    const as = words.indexOf('as');
    if (as > 0) param.type = words[as + 1];
    const equals = tokens.findIndex((token) => token.value === '=' && token.type === 'symbol');
    if (equals > 0) param.defaultTokens = tokens.slice(equals + 1);
    return param;
  }) : [];
  return { kind: match[1].toLowerCase(), name: match[2].toLowerCase(), params, returns: (match[4] || 'variant').toLowerCase() };
}

class Compiler {
  constructor(source, entries, stubs) {
    this.stubs = stubs;
    const { declarations, procedures } = splitProcedures(source);
    this.types = {};
    this.constants = {};
    this.moduleVariables = {};
    this.readDeclarations(declarations);
    this.procs = {};
    for (const { name, text, line } of Object.values(procedures)) {
      const parts = statements(text);
      if (/^\s*(?:(?:public|private|friend)\s+)?property\b/i.test(parts[0].text)) continue;
      try {
        const signature = parseSignature(parts[0].text);
        this.procs[signature.name] = { ...signature, original: name, line, body: parts.slice(1, -1) };
      } catch { /* Only a problem if something reached from the entry points needs it. */ }
    }
    // Compile only what the requested entry points can reach.
    this.reached = new Set();
    const visit = (name) => {
      if (this.reached.has(name)) return;
      this.reached.add(name);
      for (const statement of this.procs[name].body) {
        if (!statement.text) continue;
        for (const token of tokenize(statement.text)) {
          if (token.type === 'word' && this.procs[token.value] && !this.stubs[token.value]) visit(token.value);
        }
      }
    };
    entries.forEach((entry) => {
      if (!this.procs[entry.toLowerCase()]) throw new Error(`The workbook has no procedure named ${entry}.`);
      visit(entry.toLowerCase());
    });
    this.findWrittenParameters();
  }

  readDeclarations(text) {
    let type = null;
    for (const { text: line, label } of statements(text)) {
      if (label) continue;
      let match;
      if (type) {
        if (/^end type$/i.test(line)) type = null;
        else type.push(...parseDeclarations(line));
      } else if ((match = /^(?:(?:public|private)\s+)?type\s+(\w+)$/i.exec(line))) {
        type = this.types[match[1].toLowerCase()] = [];
      } else if ((match = /^(?:(?:public|private)\s+)?const\s+(\w+)[#&$]?\s*(?:as\s+\w+\s*)?=\s*(.+)$/i.exec(line))) {
        this.constants[match[1].toLowerCase()] = tokenize(match[2]);
      } else if ((match = /^(?:public|private|dim)\s+(?!declare|enum|withevents)(.+)$/i.exec(line))) {
        for (const item of parseDeclarations(match[1])) this.moduleVariables[item.name] = item;
      }
    }
  }

  /** A scalar ByRef parameter needs write-back only if the callee can assign it. */
  findWrittenParameters() {
    for (const name of this.reached) this.procs[name].params.forEach((param) => { param.written = false; });
    for (let changed = true; changed;) {
      changed = false;
      for (const name of this.reached) {
        const proc = this.procs[name];
        for (const param of proc.params) {
          if (param.written || !param.byRef || param.isArray || this.types[param.type]) continue;
          if (proc.body.some((statement) => statement.text && this.writes(statement.text, param.name))) {
            param.written = changed = true;
          }
        }
      }
    }
  }

  writes(text, variable) {
    const tokens = tokenize(text);
    for (let i = 0; i < tokens.length; i++) {
      if (tokens[i].type !== 'word') continue;
      const previous = tokens[i - 1]?.value;
      if (tokens[i].value === variable && tokens[i + 1]?.value === '=' && (i === 0 || ['then', 'else', 'for'].includes(previous))) return true;
      const callee = this.procs[tokens[i].value];
      if (!callee || callee.name === undefined) continue;
      const args = this.callArguments(tokens, i);
      if (args?.some((arg, k) => callee.params[k]?.written && arg.length === 1 && arg[0].value === variable)) return true;
    }
    return false;
  }

  callArguments(tokens, at) {
    if (tokens[at + 1]?.value === '(') {
      let depth = 0;
      for (let i = at + 1; i < tokens.length; i++) {
        if (tokens[i].value === '(' && tokens[i].type === 'symbol') depth++;
        if (tokens[i].value === ')' && tokens[i].type === 'symbol' && --depth === 0) return splitTop(tokens.slice(at + 2, i), ',');
      }
    }
    return at === 0 || ['then', 'else'].includes(tokens[at - 1].value) ? splitTop(tokens.slice(at + 1), ',') : null;
  }

  compile() {
    const out = ['"use strict";', 'const {div, pow, num, copy, VbaError, GoTo, builtin} = rt;'];
    for (const [name, fields] of Object.entries(this.types)) {
      out.push(`const new_${name} = () => ({${fields.map((field) => `${field.name}: ${this.initial(field)}`)}});`);
    }
    this.locals = {};
    for (const name of Object.keys(this.constants)) out.push(`let c_${name};`);
    for (const [name, tokens] of Object.entries(this.constants)) {
      try { out.push(`c_${name} = ${this.expression(tokens)};`); } catch { /* unused display constant */ }
    }
    for (const item of Object.values(this.moduleVariables)) out.push(`let m_${item.name} = ${this.initial(item)};`);
    for (const name of this.reached) out.push(this.compileProcedure(this.procs[name]));
    out.push(`return {${[...this.reached].map((name) => `${name}: f_${name}`)},
      get(name) { return eval('m_' + name); }, set(name, value) { rt.assigned = value; eval('m_' + name + ' = rt.assigned'); }};`);
    return new Function('rt', out.join('\n'));
  }

  initial(item) {
    if (item.isArray) return '[]';
    if (this.types[item.type]) return `new_${item.type}()`;
    return DEFAULTS[item.type] ?? 'undefined';
  }

  compileProcedure(proc) {
    this.proc = proc;
    this.locals = {};
    this.temps = 0;
    this.selects = 0;
    for (const param of proc.params) this.locals[param.name] = param;
    const locals = [];
    const body = [];
    for (const statement of proc.body) {
      const dim = statement.text && /^(?:dim|static)\s+(.+)$/i.exec(statement.text);
      const constant = statement.text && /^const\s+(\w+)[#&]?\s*(?:as\s+\w+\s*)?=\s*(.+)$/i.exec(statement.text);
      if (dim) for (const item of parseDeclarations(dim[1])) { this.locals[item.name] = item; locals.push(`let v_${item.name} = ${this.initial(item)};`); }
      else if (constant) {
        this.locals[constant[1].toLowerCase()] = { name: constant[1].toLowerCase(), type: 'double' };
        locals.push(`const v_${constant[1].toLowerCase()} = ${this.expression(tokenize(constant[2]))};`);
      } else body.push(statement);
    }
    if (proc.kind === 'function') locals.push(`let result = ${this.initial({ type: proc.returns })};`);

    const labelAt = body.findIndex((statement) => statement.label);
    const main = this.block(labelAt < 0 ? body : body.slice(0, labelAt));
    let code = main;
    if (labelAt >= 0) {
      if (body.slice(labelAt + 1).some((statement) => statement.label)) throw this.error(body[labelAt], 'more than one label');
      const handler = this.block(body.slice(labelAt + 1));
      code = `let onError = false;\ntry {\n${main}\n} catch (error) { if (!(onError || error instanceof GoTo)) throw error; }\n${handler}`;
    }
    const params = proc.params.map((param) => {
      const fallback = param.defaultTokens ? ` = ${this.expression(param.defaultTokens)}` : '';
      return `${param.written ? 'r_' : 'v_'}${param.name}${fallback}`;
    });
    const temps = Array.from({ length: this.temps }, (_, i) => `let t${i};`);
    return `function f_${proc.name}(${params}) {\n${[...locals, ...temps].join('\n')}\n${code}\n${proc.kind === 'function' ? 'return result;' : ''}\n}`;
  }

  error(statement, reason) {
    return new Error(`${this.proc.original} (module line ${this.proc.line + statement.line}): ${reason}: ${statement.text ?? statement.label}`);
  }

  block(list) {
    return list.map((statement) => {
      try { return this.statement(statement.text); } catch (error) {
        throw error.located ? error : Object.assign(this.error(statement, error.message), { located: true });
      }
    }).join('\n');
  }

  statement(text) {
    let match;
    const lower = text.toLowerCase();
    const expr = (part) => this.expression(tokenize(part));
    if ((match = /^if\b(.*?)\bthen\b\s*(.*)$/i.exec(text))) {
      if (!match[2]) return `if (${expr(match[1])}) {`;
      const [yes, no] = this.splitElse(match[2]);
      const run = (part) => splitColons(part).map((item) => this.statement(item)).join(' ');
      return `if (${expr(match[1])}) { ${run(yes)} }${no === undefined ? '' : ` else { ${run(no)} }`}`;
    }
    if ((match = /^elseif\b(.*)\bthen$/i.exec(text))) return `} else if (${expr(match[1])}) {`;
    if (lower === 'else') return '} else {';
    if (lower === 'end if') return '}';
    if ((match = /^select case\s+(.+)$/i.exec(text))) {
      this.selectStack = [...(this.selectStack ?? []), { id: this.selects++ }];
      return `{ const s${this.selectStack.at(-1).id} = ${expr(match[1])}; if (false) {`;
    }
    if (/^case else$/i.test(text)) return '} else {';
    if ((match = /^case\s+(.+)$/i.exec(text))) {
      const id = this.selectStack.at(-1).id;
      return `} else if (${splitTop(tokenize(match[1]), ',').map((part) => `s${id} === ${this.expression(part)}`).join(' || ')}) {`;
    }
    if (lower === 'end select') { this.selectStack = this.selectStack.slice(0, -1); return '} }'; }
    if ((match = /^for\s+(\w+)\s*=\s*(.+?)\s+to\s+(.+)$/i.exec(text))) {
      const variable = this.target(match[1].toLowerCase());
      const limit = `e${this.selects++}`;
      return `${variable} = ${expr(match[2])}; for (const ${limit} = ${expr(match[3])}; ${variable} <= ${limit}; ${variable}++) {`;
    }
    if (/^next\b/i.test(text)) return '}';
    if ((match = /^do while\s+(.+)$/i.exec(text))) return `while (${expr(match[1])}) {`;
    if ((match = /^do until\s+(.+)$/i.exec(text))) return `while (!(${expr(match[1])})) {`;
    if (lower === 'do') return 'do {';
    if ((match = /^loop while\s+(.+)$/i.exec(text))) return `} while (${expr(match[1])});`;
    if (lower === 'loop') return '}';
    if (/^exit (for|do)$/.test(lower)) return 'break;';
    if (lower === 'exit function') return 'return result;';
    if (lower === 'exit sub') return 'return;';
    if (/^on error goto 0$|^on error resume next$/.test(lower)) return '';
    if (/^on error goto /.test(lower)) return 'onError = true;';
    if (/^goto /.test(lower)) return 'throw new GoTo();';
    if ((match = /^err\.raise\b(.*)$/i.exec(text))) {
      const parts = splitTop(tokenize(match[1]), ',');
      return `throw new VbaError(${parts[2]?.length ? this.expression(parts[2]) : '"error"'});`;
    }
    if ((match = /^redim\s+(\w+)\s*\((.+)\)$/i.exec(text))) {
      const bounds = splitTop(tokenize(match[2]), ',').map((part) => this.expression(part.slice(part.findIndex((token) => token.value === 'to') + 1)));
      return `${this.target(match[1].toLowerCase())} = rt.array(${bounds});`;
    }
    const tokens = tokenize(text.replace(/^(call|set)\s+/i, ''));
    const equals = this.assignmentAt(tokens);
    if (equals > 0) return this.assignment(tokens.slice(0, equals), tokens.slice(equals + 1));
    if (tokens[0].type === 'word' && this.stubs[tokens[0].value]) {
      return `rt.stubs.${tokens[0].value}(${splitTop(tokens.slice(1), ',').map((arg) => this.expression(arg))});`;
    }
    if (tokens[0].type === 'word' && this.procs[tokens[0].value]) {
      const direct = tokens[1]?.value === '(' && /^call\s/i.test(text);
      return `${this.call(tokens[0].value, splitTop(direct ? tokens.slice(2, -1) : tokens.slice(1), ',').filter((arg) => arg.length))};`;
    }
    // A method call written without parentheses, such as ws.Cells(r, c).ClearContents
    return `${this.expression(tokens)}();`;
  }

  splitElse(text) {
    const at = text.toLowerCase().search(/\belse\b(?=(?:[^"]*"[^"]*")*[^"]*$)/);
    return at < 0 ? [text] : [text.slice(0, at).trim(), text.slice(at + 4).trim()];
  }

  assignmentAt(tokens) {
    let depth = 0;
    for (let i = 0; i < tokens.length; i++) {
      if (tokens[i].type !== 'symbol') continue;
      if (tokens[i].value === '(') depth++;
      else if (tokens[i].value === ')') depth--;
      else if (tokens[i].value === '=' && !depth) return i;
      else if (!depth && tokens[i].value !== '.') return -1;
    }
    return -1;
  }

  assignment(left, right) {
    const value = this.expression(right);
    const name = left[0].value;
    if (left.length === 1) {
      const isResult = this.proc.kind === 'function' && name === this.proc.name;
      const type = isResult ? this.proc.returns : (this.locals[name] ?? this.moduleVariables[name])?.type;
      const target = isResult ? 'result' : this.target(name);
      if (this.types[type]) return `Object.assign(${target}, copy(${value}));`;
      if (type === 'double') return `${target} = num(${value});`;
      if (type === 'long' || type === 'integer') return `${target} = builtin.clng(${value});`;
      return `${target} = ${value};`;
    }
    return `${this.expression(left)} = ${value};`;
  }

  target(name) {
    if (this.locals[name]) return this.locals[name].written ? `r_${name}.v` : `v_${name}`;
    if (this.moduleVariables[name]) return `m_${name}`;
    throw new Error(`unknown variable ${name}`);
  }

  call(name, args) {
    const callee = this.procs[name];
    const before = [];
    const after = [];
    const list = args.map((arg, i) => {
      const param = callee.params[i];
      if (!param) throw new Error(`too many arguments for ${name}`);
      if (!param.written) return this.expression(arg);
      const temp = `t${this.temps++}`;
      before.push(`${temp} = {v: ${this.expression(arg)}}`);
      if (arg.length === 1 && arg[0].type === 'word' && (this.locals[arg[0].value] || this.moduleVariables[arg[0].value])) {
        after.push(`${this.target(arg[0].value)} = ${temp}.v`);
      }
      return temp;
    });
    if (!before.length) return `f_${name}(${list})`;
    const result = `t${this.temps++}`;
    return `(${[...before, `${result} = f_${name}(${list})`, ...after, result].join(', ')})`;
  }

  expression(tokens) {
    if (!tokens.length) throw new Error('missing expression');
    let at = 0;
    const peek = () => tokens[at];
    const is = (value, type = 'symbol') => tokens[at]?.type === type && tokens[at].value === value;
    const take = (value, type) => { if (!is(value, type)) throw new Error(`expected ${value}`); at++; };
    const level = (next, table) => () => {
      let left = next();
      for (;;) {
        const token = peek();
        const build = token && token.type !== 'string' && token.type !== 'number' && table[token.value];
        if (!build) return left;
        at++;
        left = build(left, next());
      }
    };
    const primary = () => {
      const token = tokens[at++];
      if (!token) throw new Error('unexpected end of statement');
      if (token.type === 'number') return String(Number(token.value));
      if (token.type === 'string') return JSON.stringify(token.value);
      if (token.value === '(') { const inner = or(); take(')'); return `(${inner})`; }
      if (token.type !== 'word') throw new Error(`unexpected ${token.value}`);
      let code;
      const args = () => {
        const list = [];
        take('(');
        let depth = 1;
        const start = at;
        while (depth) {
          const next = tokens[at++];
          if (!next) throw new Error('missing )');
          if (next.type === 'symbol' && next.value === '(') depth++;
          if (next.type === 'symbol' && next.value === ')') depth--;
        }
        if (at - 1 > start) list.push(...splitTop(tokens.slice(start, at - 1), ','));
        return list;
      };
      const name = token.value;
      if (name === 'true' || name === 'false') code = name;
      else if (name === 'vbnullstring') code = '""';
      else if (name === 'vbcrlf') code = '"\\n"';
      else if (name === 'nothing') code = 'undefined';
      else if (name === 'application') code = 'rt.application';
      else if (this.proc?.kind === 'function' && name === this.proc.name && !is('(')) code = 'result';
      else if (this.locals[name] || this.moduleVariables[name]) {
        code = this.target(name);
        if (is('(')) code += args().map((arg) => `[${this.expression(arg)}]`).join('');
      } else if (this.constants[name]) code = `c_${name}`;
      else if (this.stubs[name]) code = `rt.stubs.${name}(${is('(') ? args().map((arg) => this.expression(arg)) : ''})`;
      else if (this.procs[name]) code = this.call(name, is('(') ? args() : []);
      else if (name in builtins) code = `builtin.${name}(${is('(') ? args().map((arg) => this.expression(arg)) : ''})`;
      else throw new Error(`unknown name ${name}`);
      while (is('.')) {
        at++;
        const member = tokens[at++].value;
        code += `.${member}`;
        if (is('(')) code += `(${args().map((arg) => this.expression(arg))})`;
      }
      return code;
    };
    const power = level(primary, { '^': (a, b) => `pow(${a}, ${b})` });
    const unary = () => {
      if (is('-')) { at++; return `(-${unary()})`; }
      if (is('+')) { at++; return unary(); }
      return power();
    };
    const times = level(unary, { '*': (a, b) => `(${a} * ${b})`, '/': (a, b) => `div(${a}, ${b})` });
    const whole = level(times, { '\\': (a, b) => `Math.trunc(div(${a}, ${b}))` });
    const mod = level(whole, { mod: (a, b) => `(${a} % ${b})` });
    const plus = level(mod, { '+': (a, b) => `(${a} + ${b})`, '-': (a, b) => `(${a} - ${b})` });
    const concat = level(plus, { '&': (a, b) => `(builtin.cstr(${a}) + builtin.cstr(${b}))` });
    const compare = level(concat, Object.fromEntries([['is', '==='], ['=', '==='], ['<>', '!=='], ['<', '<'], ['>', '>'], ['<=', '<='], ['>=', '>=']]
      .map(([vba, js]) => [vba, (a, b) => `(${a} ${js} ${b})`])));
    const not = () => { if (is('not', 'word')) { at++; return `(!${not()})`; } return compare(); };
    const and = level(not, { and: (a, b) => `(${a} && ${b})` });
    const or = level(and, { or: (a, b) => `(${a} || ${b})` });
    const code = or();
    if (at !== tokens.length) throw new Error(`cannot read ${tokens.slice(at).map((token) => token.value).join(' ')}`);
    return code;
  }
}

export class VbaError extends Error {}
class GoTo extends Error { constructor() { super('GoTo'); } }
GoTo.stackTraceLimit = 0;

const checked = (value) => {
  if (typeof value === 'number' && !Number.isFinite(value)) throw new VbaError('Overflow');
  return value;
};
const toEven = (value) => {
  const floor = Math.floor(value);
  return value - floor === 0.5 ? (floor % 2 === 0 ? floor : floor + 1) : Math.round(value);
};
const isNumeric = (value) => value === undefined || typeof value === 'number' || typeof value === 'boolean'
  || (typeof value === 'string' && value.trim() !== '' && Number.isFinite(Number(value)));
const toDouble = (value) => {
  if (!isNumeric(value)) throw new VbaError('Type mismatch');
  return value === true ? -1 : Number(value ?? 0);
};

/** The number formats the calculations rely on. Any other pattern is an error. */
function format(value, pattern) {
  const fixed = /^0(?:\.(0*)(#*))?(%?)$/.exec(pattern);
  if (!fixed) throw new Error(`Unsupported Format$ pattern ${pattern}`);
  const [, zeros = '', optional = '', percent] = fixed;
  // VBA formats the 15-significant-digit value and rounds halves away from zero.
  const scaled = Number(value.toPrecision(15)) * (percent ? 100 : 1);
  const digits = zeros.length + optional.length;
  let text = decimalString(Math.abs(Number(scaled.toPrecision(15))), digits);
  if (optional) {
    const least = text.indexOf('.') + 1 + zeros.length;
    while (text.length > least && text.endsWith('0')) text = text.slice(0, -1);
  }
  return `${scaled < 0 && Number(text) !== 0 ? '-' : ''}${text}${percent}`;
}

/** Round a decimal string (not its binary value) half away from zero. */
function decimalString(value, digits) {
  let [mantissa, exponent = '0'] = value.toExponential(14).split('e');
  const all = mantissa.replace('.', '');
  const point = Number(exponent) + 1;
  let units = point >= 0 ? all.padEnd(point + digits + 1, '0') : '0'.repeat(-point) + all;
  let split = point >= 0 ? point + digits : digits;
  units = units.padEnd(split + 1, '0');
  let kept = BigInt(units.slice(0, split) || '0');
  if (units[split] >= '5') kept += 1n;
  const text = kept.toString().padStart(digits + 1, '0');
  return digits ? `${text.slice(0, -digits)}.${text.slice(-digits)}` : text;
}

const builtins = {
  abs: Math.abs, exp: (x) => checked(Math.exp(x)), int: Math.floor, cos: Math.cos, sin: Math.sin,
  sqr: (x) => { if (x < 0) throw new VbaError('Invalid procedure call'); return Math.sqrt(x); },
  log: (x) => { if (!(x > 0)) throw new VbaError('Invalid procedure call'); return Math.log(x); },
  round: (x, digits = 0) => { if (digits) throw new Error('Round with digits is not supported'); return toEven(x); },
  clng: (x) => toEven(toDouble(x)), cdbl: toDouble, isnumeric: isNumeric, iserror: () => false, isempty: (x) => x === undefined,
  len: (x) => builtins.cstr(x).length, trim: (x) => builtins.cstr(x).replace(/^ +| +$/g, ''),
  ucase: (x) => builtins.cstr(x).toUpperCase(), lcase: (x) => builtins.cstr(x).toLowerCase(),
  cstr: (x) => {
    if (x === undefined) return '';
    if (typeof x === 'boolean') return x ? 'True' : 'False';
    return typeof x === 'number' ? String(Number(x.toPrecision(15))) : x;
  },
  format, array: (...items) => items,
  lbound: (list) => (list.oneBased ? 1 : 0), ubound: (list) => list.length - 1,
  rnd: Math.random,
};

/** A one-sheet stand-in: only cells, because that is all the row calculation touches. */
export class Sheet {
  constructor() { this.values = new Map(); }

  cells(row, column) {
    const key = row * 1000 + column;
    const { values } = this;
    return {
      get value() { return values.get(key); },
      set value(value) { if (value === undefined || value === '') values.delete(key); else values.set(key, checked(value)); },
      clearcontents: () => { values.delete(key); },
      numberformat: '',
    };
  }
}

const runtime = {
  div: (a, b) => { if (b === 0) throw new VbaError('Division by zero'); return checked(a / b); },
  pow: (a, b) => checked(a ** b), num: (value) => checked(toDouble(value)),
  copy: (value) => ({ ...value }), VbaError, GoTo, builtin: builtins,
  application: { max: Math.max, min: Math.min },
  array: (...bounds) => {
    const make = ([size, ...rest]) => {
      const list = Array.from({ length: size + 1 }, () => (rest.length ? make(rest) : 0));
      list.oneBased = true;
      return list;
    };
    return make(bounds);
  },
};

/**
 * Compile the named procedures, and everything they call, from one VBA module.
 * `stubs` replaces worksheet helpers (by lower-case name) that touch Excel objects.
 */
export function compileVba(source, entries, stubs = {}) {
  const compiler = new Compiler(source, entries, stubs);
  const own = { ...runtime, stubs, builtin: { ...builtins } };
  const procedures = compiler.compile()(own);
  procedures.setRandom = (random) => { own.builtin.rnd = random; };
  return { procedures, reached: [...compiler.reached].map((name) => compiler.procs[name].original) };
}

/** Columns of RISK_CALC_SCRATCH, named as in computeOneRow8.js. */
export const INPUT_COLUMNS = {
  nominal: 6, lowerLimit: 7, upperLimit: 8, initialGB: 9, uCal: 10, mu: 11, xcal: 12, tur: 19, reop: 20,
  turNeeded: 21, originalInterval: 26, pfaTarget: 27, reopTarget: 28, decayModel: 29, weibullBeta: 30, resolution: 31,
};
export const OUTPUT_COLUMNS = {
  asymmetry: 13, tolType: 14, obs: 33, pfa: 34, pfr: 35, maxReop: 36, trueReop: 37, gbMult: 38,
  physGbLower: 39, physGbUpper: 40, mitPfa: 41, mitPfr: 42, gbInterval: 43, mitReop: 44,
  intPfa: 45, intPfr: 46, intInterval: 47, intReop: 48, statusCore: 50, statusMit: 51, statusInt: 52, mitObs: 53, intObs: 54,
};

/** The workbook's ComputeOneRow as a plain function: scratch-row inputs in, scratch-row outputs out. */
export function workbookRowCalculator(riskModule) {
  const { procedures, reached } = compileVba(riskModule, ['ComputeOneRow']);
  const calculate = (input) => {
    const sheet = new Sheet();
    for (const [key, column] of Object.entries(INPUT_COLUMNS)) {
      if (input[key] !== undefined && input[key] !== null) sheet.cells(7, column).value = input[key];
    }
    procedures.computeonerow(sheet, 7);
    return Object.fromEntries(Object.entries(OUTPUT_COLUMNS).map(([key, column]) => [key, sheet.cells(7, column).value ?? '']));
  };
  return { calculate, reached };
}
