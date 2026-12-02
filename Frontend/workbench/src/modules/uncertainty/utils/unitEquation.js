import { parse } from "./equationMath";
import { getUnitDisplayLabel, parseCompoundUnit, unitSystem } from "./uncertaintyMath";
import { DIMENSIONS_BY_QUANTITY } from "./unitDimensions";

const names = Object.getOwnPropertyNames(unitSystem.units).sort((a, b) => b.length - a.length);

const escapeTex = value => String(value).replace(/[\\{}%$&#_]/g, character => `\\${character}`);
const symbolTex = value => `\\mathrm{${escapeTex(getUnitDisplayLabel(value) || value)}}`;
const unitTex = value => {
  if (!/^[\p{L}\d*/^()+.]+$/u.test(value) || value.includes(".")) return symbolTex(value);
  try {
    return parse(value).toTex({ handler: node => node.isSymbolNode ? symbolTex(node.name) : undefined });
  } catch { return symbolTex(value); }
};

const dimensionKeys = ["M", "L", "T", "I", "Th", "N", "J"];
const typedUnitNames = names.filter(name => !/[*/^()·×]/.test(name) ||
  // A prefix scales the complete registered compound. This spelling is an
  // atomic unit, not implicit multiplication: m(ft/s) means milli-(ft/s).
  (unitSystem.units[name]?.prefixKey && name.startsWith(`${unitSystem.units[name].prefixKey}(`) && name.endsWith(")")));
const normalizedTypedSource = source => source.replace(/[µμ]/g, "u").replace(/[ΩΩ]/g, "Ohm")
  .replace(/−/g, "-").replace(/[·×⋅]/g, "*")
  .replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻]+/g, power => `^${[...power].map(character =>
    ({ "⁰":"0", "¹":"1", "²":"2", "³":"3", "⁴":"4", "⁵":"5", "⁶":"6", "⁷":"7", "⁸":"8", "⁹":"9", "⁺":"+", "⁻":"-" })[character]).join("")}`);
const normalizedSourceSpans = (source, offset) => {
  let text = "", position = 0;
  const starts = [], ends = [];
  const append = (value, start, end) => {
    text += value;
    for (let index = 0; index < value.length; index++) {
      starts.push(offset + start);
      ends.push(offset + end);
    }
  };
  for (const match of source.matchAll(/[µμΩΩ−·×⋅]|[⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻]+/g)) {
    while (position < match.index) {
      append(source[position], position, position + 1);
      position++;
    }
    append(normalizedTypedSource(match[0]), position, position + match[0].length);
    position += match[0].length;
  }
  while (position < source.length) {
    append(source[position], position, position + 1);
    position++;
  }
  return { text, starts, ends };
};
// Accept the same symbols users see in the unit menus, including °C, g₀,
// chemical subscripts, and prefixed compound labels. Only atomic unit aliases
// are mapped; slash/power labels still follow conventional typed arithmetic.
const typedUnitAliases = new Map(typedUnitNames.map(name => [normalizedTypedSource(name), name]));
for (const name of typedUnitNames) {
  const label = normalizedTypedSource(getUnitDisplayLabel(name));
  if (!typedUnitAliases.has(label)) typedUnitAliases.set(label, name);
}
typedUnitAliases.set("h", "hr");
const typedUnitCandidates = [...typedUnitAliases].sort(([left], [right]) => right.length - left.length);
const completeDefinition = definition => ({ to_si: definition.to_si,
  dimensions: Object.fromEntries(dimensionKeys.map(key => [key, (definition.dimensions || DIMENSIONS_BY_QUANTITY[definition.quantity] || {})[key] || 0])) });
const compoundUnitAliases = new Map();
for (const name of names.filter(value => /[*/^()]/.test(value))) {
  for (const spelling of [name, getUnitDisplayLabel(name)]) {
    const key = normalizedTypedSource(spelling).replace(/\s/g, "");
    const candidates = compoundUnitAliases.get(key) || [];
    candidates.push(name);
    compoundUnitAliases.set(key, candidates);
  }
}
const sameUnitDefinition = (left, right) => left && right &&
  dimensionKeys.every(key => (left.dimensions?.[key] || 0) === (right.dimensions?.[key] || 0)) &&
  Math.abs(left.to_si - right.to_si) <= Math.max(Math.abs(left.to_si), Math.abs(right.to_si)) * 1e-12;

const typedUnitExpression = node => {
  // Isolate each leaf so legacy longest-name matching cannot recapture a
  // built-in such as L/min or g/kg with a different registered scale.
  if (node.kind === "unit") return `(${node.value})`;
  if (node.kind === "number") return node.value;
  if (node.kind === "group") return `(${typedUnitExpression(node.child)})`;
  if (node.kind === "power") return `(${typedUnitExpression(node.child)})^${node.power}`;
  return `(${typedUnitExpression(node.left)}${node.operator}${typedUnitExpression(node.right)})`;
};
const typedUnitTex = (node, decorate) => {
  const decorated = decorate?.(node);
  if (decorated !== undefined) return decorated;
  if (node.kind === "unit") return unitTex(node.value);
  if (node.kind === "number") return "1";
  if (node.kind === "group") return `\\left(${typedUnitTex(node.child, decorate)}\\right)`;
  if (node.kind === "power") return `\\left(${typedUnitTex(node.child, decorate)}\\right)^{${node.power}}`;
  if (node.operator === "/") return `\\frac{${typedUnitTex(node.left, decorate)}}{${typedUnitTex(node.right, decorate)}}`;
  return `${typedUnitTex(node.left, decorate)}\\cdot ${typedUnitTex(node.right, decorate)}`;
};

/** Validate the typed editor without changing how existing saved units resolve.
 * Arithmetic is left-associative. If legacy whole-unit matching would interpret
 * the text differently, save explicit grouping that preserves the typed math.
 */
export function validateTypedUnitEquation(raw) {
  const source = String(raw ?? ""), expression = source.trim();
  const invalid = error => ({ status: "invalid", expression, definition: null, tex: "", interactiveTex: "", units: [], error });
  if (!expression) return { status: "empty", expression, definition: null, tex: "", interactiveTex: "", units: [], error: null };
  if (expression.length > 200) return invalid("Keep the unit equation within 200 characters.");
  const spans = normalizedSourceSpans(expression, source.indexOf(expression));
  const { text } = spans;
  let position = 0;
  const skip = () => { while (position < text.length && /\s/.test(text[position])) position++; };
  const factor = () => {
    skip();
    const start = position;
    let node;
    if (text[position] === "(") {
      position++;
      const child = arithmetic(); skip();
      if (text[position++] !== ")") throw new Error("Close the unit parentheses.");
      node = { kind: "group", child, start, end: position, definition: child.definition };
    } else {
      const match = typedUnitCandidates.find(([candidate]) => text.startsWith(candidate, position) &&
        (!text[position + candidate.length] || /[\s*/^()]/.test(text[position + candidate.length])));
      if (match) {
        const [spelling, name] = match;
        position += spelling.length;
        const unit = unitSystem.units[name];
        if (!unit || !DIMENSIONS_BY_QUANTITY[unit.quantity] || name === "dBm" || unit.prefixBase === "dBm") {
          throw new Error("This unit cannot be used in a compound equation.");
        }
        node = { kind: "unit", value: name, start, end: position, definition: completeDefinition(unit) };
      } else if (text[position] === "1") {
        position++;
        node = { kind: "number", value: "1", start, end: position, definition: completeDefinition({ to_si: 1, quantity: "Unitless" }) };
      } else throw new Error("Enter a known unit symbol.");
    }
    skip();
    if (text[position] === "^") {
      position++; skip();
      const parenthesized = text[position] === "(";
      if (parenthesized) { position++; skip(); }
      const powerText = text.slice(position).match(/^[+-]?\d+/)?.[0];
      const power = Number(powerText);
      if (!powerText || !Number.isInteger(power) || Math.abs(power) > 12) throw new Error("Use a whole-number exponent from -12 to 12.");
      position += powerText.length;
      if (parenthesized) {
        skip();
        if (text[position++] !== ")") throw new Error("Close the exponent parentheses.");
      }
      node = { kind: "power", child: node, start, end: position, power, definition: {
        to_si: node.definition.to_si ** power,
        dimensions: Object.fromEntries(dimensionKeys.map(key => [key, node.definition.dimensions[key] * power])),
      } };
    }
    return node;
  };
  const arithmetic = () => {
    let node = factor(); skip();
    while (["*", "/"].includes(text[position])) {
      const operator = text[position++], right = factor();
      node = { kind: "operation", left: node, right, start: node.start, end: right.end, operator, definition: {
        to_si: operator === "/" ? node.definition.to_si / right.definition.to_si : node.definition.to_si * right.definition.to_si,
        dimensions: Object.fromEntries(dimensionKeys.map(key => [key,
          node.definition.dimensions[key] + (operator === "/" ? -1 : 1) * right.definition.dimensions[key]])),
      } };
      skip();
    }
    return node;
  };
  try {
    const node = arithmetic(); skip();
    if (position !== text.length) throw new Error("Use *, /, ^ and parentheses between unit symbols.");
    if (!Number.isFinite(node.definition.to_si) || node.definition.to_si <= 0) throw new Error("The unit scale must be finite and positive.");
    const original = parseCompoundUnit(expression);
    const safeExpression = sameUnitDefinition(original, node.definition) ? expression : typedUnitExpression(node);
    const definition = parseCompoundUnit(safeExpression);
    if (!sameUnitDefinition(definition, node.definition)) throw new Error("The unit equation cannot be saved without changing its meaning.");
    const units = [];
    const interactiveTex = typedUnitTex(node, current => {
      const spelling = text.slice(current.start, current.end).replace(/\s/g, "");
      const value = current.kind === "unit" ? current.value :
        compoundUnitAliases.get(spelling)?.find(name => sameUnitDefinition(completeDefinition(unitSystem.units[name]), current.definition));
      if (!value) return undefined;
      const id = units.length;
      units.push({ id, value, label: getUnitDisplayLabel(value), start: spans.starts[current.start], end: spans.ends[current.end - 1] });
      return `\\htmlData{unit-index=${id}}{${typedUnitTex(current)}}`;
    });
    return { status: "ok", expression: safeExpression, definition, tex: typedUnitTex(node), interactiveTex, units, error: null };
  } catch (error) { return invalid(error.message); }
}

/** Replace one rendered unit occurrence while retaining the rest of the draft. */
export function replaceUnitEquationUnit(raw, unitId, replacement) {
  const source = String(raw ?? "");
  const result = validateTypedUnitEquation(source);
  if ((typeof unitId !== "number" && typeof unitId !== "string") || String(unitId).trim() === "") return null;
  const index = Number(unitId);
  if (result.status !== "ok" || !Number.isInteger(index) || index < 0) return null;
  const unit = result.units[index];
  if (!unit || typeof replacement !== "string") return null;
  const selected = replacement.trim();
  if (validateTypedUnitEquation(selected).status !== "ok") return null;
  const inserted = typedUnitAliases.has(normalizedTypedSource(selected)) ? selected : `(${selected})`;
  const updated = source.slice(0, unit.start) + inserted + source.slice(unit.end);
  return validateTypedUnitEquation(updated).status === "ok" ? updated : null;
}
