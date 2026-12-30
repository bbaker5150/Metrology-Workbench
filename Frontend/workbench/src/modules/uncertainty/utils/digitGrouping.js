// Thousands separators. Grouped text is for display only: never feed it back
// into a calculation. Decimals, exponents and alphanumeric names such as
// "5522A" are left as written.
const LONG_INTEGER = /(?<![\w.,])\d{4,}(?![\w,])/g;
const MATH_SEGMENT = /\$\$[^$]*\$\$|\$[^$]*\$/g;
const LARGE_EXPONENT = /(?<![\w.])\d(?:\.(\d+))?e\+(\d+)(?!\w)/g;

const groupIntegers = (text, separator) =>
  text.replace(LONG_INTEGER, (digits) =>
    digits.replace(/\B(?=(\d{3})+$)/g, separator),
  );

export const groupDigits = (value) =>
  value == null ? "" : groupIntegers(String(value), ",");

// toPrecision() writes 24,750 to four figures as "2.475e+4". Keep the whole
// digits instead, up to the size where a double stops holding all of them.
export const toSignificant = (value, digits) => {
  const number = Number(value);
  const text = number.toPrecision(digits);
  return text.includes("e+") && Math.abs(number) < 1e15 ? number.toFixed(0) : text;
};
export const formatSignificant = (value, digits) => groupDigits(toSignificant(value, digits));

// The same for the numbers in $...$ and $$...$$ segments. A bare comma in math
// mode is punctuation with a space after it, so the separator is {,}.
export const groupMathDigits = (text) =>
  text.replace(MATH_SEGMENT, (segment) =>
    groupIntegers(
      segment.replace(LARGE_EXPONENT, (number, decimals = "", exponent) =>
        Number(number) < 1e15
          ? Number(number).toFixed(Math.max(0, decimals.length - exponent))
          : number),
      "{,}",
    ),
  );

// Typed or pasted "12,000" means 12000; parseFloat() alone reads 12.
export const withoutDigitGroups = (text) =>
  String(text).replace(/(?<=\d),(?=\d)/g, "");
