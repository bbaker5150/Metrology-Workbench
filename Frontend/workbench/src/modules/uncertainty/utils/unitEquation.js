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
const typedUnitTex = node => {
  if (node.kind === "unit") return unitTex(node.value);
  if (node.kind === "number") return "1";
  if (node.kind === "group") return `\\left(${typedUnitTex(node.child)}\\right)`;
  if (node.kind === "power") return `\\left(${typedUnitTex(node.child)}\\right)^{${node.power}}`;
  if (node.operator === "/") return `\\frac{${typedUnitTex(node.left)}}{${typedUnitTex(node.right)}}`;
  return `${typedUnitTex(node.left)}\\cdot ${typedUnitTex(node.right)}`;
};

/** Validate the typed editor without changing how existing saved units resolve.
 * Arithmetic is left-associative. If legacy whole-unit matching would interpret
 * the text differently, save explicit grouping that preserves the typed math.
 */
export function validateTypedUnitEquation(raw) {
  const expression = String(raw ?? "").trim();
  const invalid = error => ({ status: "invalid", expression, definition: null, tex: "", error });
  if (!expression) return { status: "empty", expression, definition: null, tex: "", error: null };
  if (expression.length > 200) return invalid("Keep the unit equation within 200 characters.");
  const text = normalizedTypedSource(expression);
  let position = 0;
  const skip = () => { while (position < text.length && /\s/.test(text[position])) position++; };
  const completeDefinition = definition => ({ to_si: definition.to_si,
    dimensions: Object.fromEntries(dimensionKeys.map(key => [key, (definition.dimensions || DIMENSIONS_BY_QUANTITY[definition.quantity] || {})[key] || 0])) });
  const factor = () => {
    skip();
    let node;
    if (text[position] === "(") {
      position++;
      const child = arithmetic(); skip();
      if (text[position++] !== ")") throw new Error("Close the unit parentheses.");
      node = { kind: "group", child, definition: child.definition };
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
        node = { kind: "unit", value: name, definition: completeDefinition(unit) };
      } else if (text[position] === "1") {
        position++;
        node = { kind: "number", value: "1", definition: completeDefinition({ to_si: 1, quantity: "Unitless" }) };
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
      position += powerText.length; skip();
      if (parenthesized && text[position++] !== ")") throw new Error("Close the exponent parentheses.");
      node = { kind: "power", child: node, power, definition: {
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
      node = { kind: "operation", left: node, right, operator, definition: {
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
    return { status: "ok", expression: safeExpression, definition, tex: typedUnitTex(node), error: null };
  } catch (error) { return invalid(error.message); }
}
