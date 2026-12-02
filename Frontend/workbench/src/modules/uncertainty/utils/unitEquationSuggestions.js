import { getUnitDisplayLabel } from "./uncertaintyMath";
import { validateTypedUnitEquation } from "./unitEquation";

const superscriptDigits = { "⁰": "0", "¹": "1", "²": "2", "³": "3", "⁴": "4", "⁵": "5", "⁶": "6", "⁷": "7", "⁸": "8", "⁹": "9", "⁺": "+", "⁻": "-" };
const normalize = value => String(value ?? "").replace(/[µμ]/g, "u").replace(/[ΩΩ]/g, "Ohm")
  .replace(/−/g, "-").replace(/[·×⋅]/g, "*")
  .replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻]+/g, power => `^${[...power].map(character => superscriptDigits[character]).join("")}`)
  .replace(/\s+/g, " ").trim();
const valueOf = option => typeof option === "string" ? option : option?.value;
const spellingsOf = option => {
  const value = valueOf(option);
  if (typeof value !== "string") return [];
  return [...new Set([value, typeof option?.label === "string" ? option.label : getUnitDisplayLabel(value)])];
};
const boundary = character => !character || /[\s*/·×⋅^()+,=;:⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻]/.test(character);
const beginsUnit = text => /^[\p{L}µμΩΩ°′″%_]/u.test(text);
const insideExponent = before => {
  const exponent = [...before.matchAll(/\^|[⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻]+/g)].at(-1);
  if (!exponent) return false;
  const tail = before.slice(exponent.index + exponent[0].length).trimStart();
  if (exponent[0] === "^" && tail.startsWith("(")) {
    let depth = 0;
    for (const character of tail) {
      if (character === "(") depth++;
      if (character === ")" && --depth === 0) return false;
    }
    return true;
  }
  // An invalid letter is still an exponent draft. Resume unit completion only
  // after an operator or closing group, not when integer parsing would fail.
  return !/[*/·×⋅()^,=;:+]/.test(tail.replace(/^[+\-−]/, ""));
};

/** Prefix matches use only the selectable value and its displayed label. */
export function suggestUnitEquationOptions(options, query) {
  const normalizedQuery = normalize(query);
  if (!normalizedQuery) return [];
  const foldedQuery = normalizedQuery.toLocaleLowerCase();
  const seen = new Set();
  const uniqueOptions = (Array.isArray(options) ? options : []).filter(option => {
    const value = valueOf(option);
    if (seen.has(value)) return false;
    seen.add(value);
    return true;
  });
  return uniqueOptions.map((option, index) => {
    let rank = Infinity;
    for (const spelling of spellingsOf(option)) {
      const normalized = normalize(spelling), folded = normalized.toLocaleLowerCase();
      if (normalized === normalizedQuery) rank = Math.min(rank, 0);
      else if (folded === foldedQuery) rank = Math.min(rank, 1);
      else if (normalized.startsWith(normalizedQuery)) rank = Math.min(rank, 2);
      else if (folded.startsWith(foldedQuery)) rank = Math.min(rank, 3);
    }
    return { option, index, rank };
  }).filter(match => Number.isFinite(match.rank)).sort((a, b) => a.rank - b.rank || a.index - b.index).map(match => match.option);
}

/** Find the operand at the caret, even when the surrounding equation is unfinished.
 * Options are only needed to recognize spaced names and prefix wrappers as one
 * unit; ordinary slash operators always remain outside the active token.
 */
export function getUnitEquationToken(raw, selectionStart, selectionEnd = selectionStart, options = []) {
  const source = String(raw ?? "");
  if (!Number.isInteger(selectionStart) || !Number.isInteger(selectionEnd) ||
      selectionStart < 0 || selectionEnd < selectionStart || selectionEnd > source.length) return null;
  const caret = selectionEnd;
  if (!caret) return null;
  const before = source.slice(0, caret);
  if (insideExponent(before)) return null;

  let start = selectionStart, end = caret;
  while (start > 0 && !boundary(source[start - 1])) start--;
  while (end < source.length && !boundary(source[end])) end++;
  let token = start < caret && beginsUnit(source.slice(start, caret)) && !/[*/·×⋅^()+,=;:\s]/.test(source.slice(start, caret))
    ? { start, end, query: source.slice(start, caret) } : null;

  const expanded = (Array.isArray(options) ? options : []).flatMap(spellingsOf)
    .filter(spelling => /\s/.test(spelling) || /^[^\s*/·×⋅^()+]+\(/.test(spelling))
    .map(spelling => normalize(spelling).toLocaleLowerCase());
  if (!expanded.length) return token;
  for (let candidateStart = 0; candidateStart < caret; candidateStart++) {
    if (candidateStart && !boundary(source[candidateStart - 1])) continue;
    const query = source.slice(candidateStart, caret);
    if (!beginsUnit(query)) continue;
    const normalizedQuery = normalize(query).toLocaleLowerCase();
    const matches = expanded.filter(spelling => spelling.startsWith(normalizedQuery));
    if (!matches.length) continue;

    let candidateEnd = end;
    // If the caret is inside an existing complete spaced/wrapped unit, replace
    // that whole unit instead of leaving its suffix behind.
    for (let cursor = caret; cursor <= source.length; cursor++) {
      const text = normalize(source.slice(candidateStart, cursor)).toLocaleLowerCase();
      if (matches.includes(text) && boundary(source[cursor])) candidateEnd = cursor;
      if (!matches.some(spelling => spelling.startsWith(text))) break;
    }
    // An incomplete prefix wrapper may already have an unmatched or edited
    // suffix. Its balanced closing parenthesis still belongs to this token.
    const opening = source.indexOf("(", candidateStart);
    if (opening >= candidateStart && opening < caret && /^[^\s*/·×⋅^()+]+\($/.test(source.slice(candidateStart, opening + 1))) {
      let depth = 1, cursor = opening + 1;
      while (cursor < source.length && depth) {
        if (source[cursor] === "(") depth++;
        if (source[cursor] === ")") depth--;
        cursor++;
      }
      if (!depth) candidateEnd = cursor;
    }
    while (candidateEnd > caret && /\s/.test(source[candidateEnd - 1])) candidateEnd--;
    if (!token || candidateStart < token.start || (candidateStart === token.start && candidateEnd > token.end)) {
      token = { start: candidateStart, end: candidateEnd, query };
    }
  }
  return token;
}

/** Insert one valid option without requiring the rest of the draft to be valid. */
export function replaceUnitEquationToken(raw, token, replacement) {
  const source = String(raw ?? "");
  const value = typeof replacement === "string" ? replacement.trim() : "";
  if (!token || !Number.isInteger(token.start) || !Number.isInteger(token.end) || token.start < 0 ||
      token.end < token.start || token.end > source.length || typeof token.query !== "string" ||
      !source.slice(token.start, token.end).startsWith(token.query) || validateTypedUnitEquation(value).status !== "ok") return null;
  const inserted = /[*/^()·×⋅]/.test(value) ? `(${value})` : value;
  return { expression: source.slice(0, token.start) + inserted + source.slice(token.end), caret: token.start + inserted.length };
}
