// Display-only thousands separators. Never feed the result back into a
// calculation or an editable field. Decimals, exponents and alphanumeric names
// such as "5522A" are left as written.
const LONG_INTEGER = /(?<![\w.,])\d{4,}(?![\w,])/g;

export const groupDigits = (value) =>
  value == null
    ? ""
    : String(value).replace(LONG_INTEGER, (digits) =>
        digits.replace(/\B(?=(\d{3})+$)/g, ","),
      );
