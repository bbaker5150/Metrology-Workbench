import { useEffect } from "react";

/** Numbers are shown with thousands separators, so people type and paste them
 * that way too. Browsers drop the commas in number inputs; the workspace's
 * numeric text inputs (inputMode="decimal") get the same treatment here, before
 * React reads the value. setRangeText keeps the caret where it was. */
export default function useCommaNumberInput() {
  useEffect(() => {
    const dropCommas = ({ target }) => {
      if (!target?.matches?.('input[inputmode="decimal"]') || target.type === "number") return;
      for (let at = target.value.lastIndexOf(","); at >= 0; at = target.value.lastIndexOf(",")) {
        target.setRangeText("", at, at + 1, "preserve");
      }
    };
    document.addEventListener("input", dropCommas, true);
    return () => document.removeEventListener("input", dropCommas, true);
  }, []);
}
