import { parse } from "./equationMath";
import { getUnitDisplayLabel, unitSystem } from "./uncertaintyMath";

// Match whole registered units first: ft/s^2 is one selectable field, just as
// it is in the app's normal unit menus. Operators outside it remain editable.
const names = Object.getOwnPropertyNames(unitSystem.units).sort((a, b) => b.length - a.length);
export function tokenizeUnitEquation(source) {
  const text = String(source || "").trim();
  if (text.length > 200) return null;
  const tokens = [];
  let position = 0;
  while (position < text.length) {
    if (/\s/.test(text[position])) { position++; continue; }
    if (text[position] === "^") {
      const power = text.slice(position + 1).match(/^\s*([+-]?\d+)/);
      if (!power) return null;
      tokens.push({ kind: "power", value: power[1] });
      position += 1 + power[0].length;
      continue;
    }
    const name = names.find(candidate => text.startsWith(candidate, position) &&
      (!text[position + candidate.length] || /[\s*/^()·×]/.test(text[position + candidate.length])));
    if (name) {
      tokens.push({ kind: "unit", value: name });
      position += name.length;
    } else if ("*/()·×".includes(text[position])) {
      tokens.push({ kind: "operator", value: "·×".includes(text[position]) ? "*" : text[position] });
      position++;
    } else if (text[position] === "1") {
      tokens.push({ kind: "number", value: "1" });
      position++;
    } else return null;
  }
  return tokens;
}

export const serializeUnitEquation = tokens => tokens.map(token => {
  if (token.kind === "power") return `^${token.value}`;
  // A saved compound unit used as a field is one factor, including when it
  // appears in a denominator or receives a power.
  if (token.kind === "unit" && unitSystem.units[token.value]?.custom) return `(${token.value})`;
  return token.value;
}).join("");

const escapeTex = value => String(value).replace(/[\\{}%$&#_]/g, character => `\\${character}`);
const symbolTex = value => `\\mathrm{${escapeTex(getUnitDisplayLabel(value) || value)}}`;
const unitTex = value => {
  if (!/^[\p{L}\d*/^()+.]+$/u.test(value) || value.includes(".")) return symbolTex(value);
  try {
    return parse(value).toTex({ handler: node => node.isSymbolNode ? symbolTex(node.name) : undefined });
  } catch { return symbolTex(value); }
};

// Presentation only. Validation and scale conversion remain in the existing
// unit-only parser; mathjs never evaluates a unit equation.
export function unitEquationToTex(tokens) {
  const symbols = {};
  const source = tokens.map((token, index) => {
    if (token.kind !== "unit") return token.kind === "power" ? `^${token.value}` : token.value;
    const name = `unit${index}`;
    symbols[name] = unitTex(token.value);
    return name;
  }).join("");
  return parse(source).toTex({ parenthesis: "keep", handler: node => node.isSymbolNode ? symbols[node.name] : undefined });
}
