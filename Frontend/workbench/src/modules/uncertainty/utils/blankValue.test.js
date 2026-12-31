import { expect, it } from "vitest";
import { BLANK, blankText } from "./blankValue";

it("shows one mark for every way a value can be missing", () => {
  for (const missing of [null, undefined, "", "-", "—", "---", "N/A"]) expect(blankText(missing)).toBe(BLANK);
});

it("leaves real values, zero, negatives and other wording alone", () => {
  for (const value of ["0", 0, "-5", "0.91", "NA", "Not Set", "±0.5 V"]) expect(blankText(value)).toBe(value);
});
