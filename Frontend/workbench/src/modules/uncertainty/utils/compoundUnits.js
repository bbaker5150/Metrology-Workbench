import { DIMENSIONS_BY_QUANTITY } from "./unitDimensions";

const KEYS = ["M", "L", "T", "I", "Th", "N", "J"];
const dimensions = (source = {}) => Object.fromEntries(KEYS.map(key => [key, source[key] || 0]));
const sameDimensions = (a, b) => KEYS.every(key => (a[key] || 0) === (b[key] || 0));

// A small unit-only grammar: known unit names, multiplication, division,
// parentheses and integer powers. No functions, variables or JavaScript eval.
export function createCompoundUnitResolver(units, canonical = value => value) {
  const names = Object.getOwnPropertyNames(units).sort((a, b) => b.length - a.length);
  const cache = new Map();
  return function resolve(raw) {
    if (typeof raw !== "string" || raw.length > 200) return undefined;
    const text = raw.trim();
    if (!text) return undefined;
    if (cache.has(text)) return cache.get(text);
    let position = 0;
    const skip = () => { while (/\s/.test(text[position] || "") && position < text.length) position++; };
    const factor = () => {
      skip();
      let value;
      if (text[position] === "(") {
        position++;
        value = expression();
        skip();
        if (text[position++] !== ")") throw new Error("Close the unit parentheses.");
      } else {
        const name = names.find(candidate => text.startsWith(candidate, position) &&
          (!text[position + candidate.length] || /[\s*/^()·×]/.test(text[position + candidate.length])));
        if (name) {
          position += name.length;
          const unit = units[canonical(name)];
          if (!unit || !DIMENSIONS_BY_QUANTITY[unit.quantity] || name === "dBm" || unit.prefixBase === "dBm") throw new Error("Unsupported compound unit.");
          value = { to_si: unit.to_si, dimensions: dimensions(DIMENSIONS_BY_QUANTITY[unit.quantity]) };
        } else if (text[position] === "1") {
          position++;
          value = { to_si: 1, dimensions: dimensions() };
        } else throw new Error("Choose a recognized unit.");
      }
      skip();
      if (text[position] === "^") {
        position++; skip();
        const powerText = text.slice(position).match(/^[+-]?\d+/)?.[0];
        const power = Number(powerText);
        if (!powerText || !Number.isInteger(power) || Math.abs(power) > 12) throw new Error("Use an integer power from -12 to 12.");
        position += powerText.length;
        value = { to_si: value.to_si ** power, dimensions: Object.fromEntries(KEYS.map(key => [key, value.dimensions[key] * power])) };
      }
      return value;
    };
    const expression = () => {
      let value = factor();
      skip();
      while (["*", "/", "·", "×"].includes(text[position])) {
        const divide = text[position++] === "/";
        const next = factor();
        value = {
          to_si: divide ? value.to_si / next.to_si : value.to_si * next.to_si,
          dimensions: Object.fromEntries(KEYS.map(key => [key, value.dimensions[key] + (divide ? -1 : 1) * next.dimensions[key]])),
        };
        skip();
      }
      return value;
    };
    let result;
    try {
      result = expression();
      skip();
      if (position !== text.length || !Number.isFinite(result.to_si) || result.to_si <= 0) result = undefined;
      if (result) {
        const quantity = Object.entries(DIMENSIONS_BY_QUANTITY).find(([, dim]) => sameDimensions(result.dimensions, dim))?.[0]
          || `Compound:${KEYS.map(key => result.dimensions[key]).join(",")}`;
        result = { ...result, quantity, custom: true, expression: text };
      }
    } catch { result = undefined; }
    // Failed user input is not cached; avoid unbounded cache growth while typing.
    if (result && cache.size < 200) cache.set(text, result);
    return result;
  };
}
