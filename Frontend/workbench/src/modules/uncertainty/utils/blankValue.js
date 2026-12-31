// The one mark the interface shows where there is no value yet. Calculations
// and exports keep their own sentinels ("-", "—", "N/A"); swap them only where
// they are rendered. "NA" (does not apply) and the "Not Set" prompt keep their
// own meaning.
export const BLANK = "–";

const SENTINELS = new Set(["", "-", "—", "---", "N/A"]);

export const blankText = (value) =>
  value == null || (typeof value === "string" && SENTINELS.has(value.trim())) ? BLANK : value;
