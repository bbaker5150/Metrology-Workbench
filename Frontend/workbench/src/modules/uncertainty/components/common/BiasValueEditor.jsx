import GrowingNumericInput from "./GrowingNumericInput";
import React, { useEffect, useRef, useState } from "react";
import InlineMenuSelect from "./InlineMenuSelect";
import { canonicalUnit, getUnitDisplayLabel, unitSystem } from "../../utils/uncertaintyMath";
import { SI_PREFIX_OPTIONS, prefixedUnitKey } from "../../utils/siPrefixes";
import "./MeasurementBias.css";

/** Shared instrument/budget editor; the persisted spec is the source of truth.
 * Draft text permits intermediate signed decimals without recalculating risk on
 * every keystroke. Blur (including Enter) validates and commits the whole spec,
 * preserving provenance/mode/correction fields; blank and explicit zero differ.
 * Changing the display basis does not perform a hidden numerical conversion:
 * the current number is reinterpreted in native units or percent as selected.
 */
export default function BiasValueEditor({ value, unit, onChange, label = "Bias", allowCorrection = false, commitOnEdit = false, autoFocus = false }) {
  const spec = value || {};
  const nativeUnit = canonicalUnit(spec.unit || unit || "Units");
  const definition = unitSystem.units[nativeUnit];
  const baseUnit = definition?.prefixBase || nativeUnit;
  const prefix = definition?.prefixKey || "";
  const [draft, setDraft] = useState(spec.value ?? "");
  const edited = useRef(false);
  useEffect(() => setDraft(spec.value ?? ""), [spec.value]);
  const commit = event => {
    const text = String(draft).trim();
    if (text && !Number.isFinite(Number(text))) {
      event.currentTarget.setCustomValidity("Enter a finite signed number.");
      event.currentTarget.reportValidity();
      return;
    }
    event.currentTarget.setCustomValidity("");
    // An inherited net value is display-only until edited. Deliberately typing
    // its current value (including zero) still creates an explicit override.
    if (text !== String(spec.value ?? "") || (commitOnEdit && edited.current)) onChange({ ...spec, value: text, unit: spec.unit || unit });
    edited.current = false;
  };
  return <span className="bias-value-editor" title="">
    <GrowingNumericInput autoFocus={autoFocus} onFocus={event => autoFocus && event.target.select()} aria-label={label} title={`${label}: signed offset, positive or negative`} className="bias-value-input" type="text" inputMode="decimal" placeholder="0"
      value={draft} onChange={event => { edited.current = true; event.target.setCustomValidity(""); setDraft(event.target.value); }} onBlur={commit}
      onKeyDown={event => { if (event.key === "Enter") { event.preventDefault(); event.currentTarget.blur(); } }} />
    <InlineMenuSelect ariaLabel={`${label} units`} title={spec.kind === "percent" ? "Percent of the final UUT tolerance: half-span for two-sided limits, nominal-to-limit distance for known single-sided limits (Excel MUA basis)" : "Signed bias in native units"} value={spec.kind || "absolute"} width="auto" showOptionMeta={false}
      options={[{ value: "absolute", label: getUnitDisplayLabel(baseUnit) || "Native unit" }, { value: "percent", label: "%" }]}
      onChange={kind => onChange({ ...spec, kind, unit: spec.unit || unit })} />
    {spec.kind !== "percent" && definition?.prefixBase && <InlineMenuSelect ariaLabel={`${label} prefix`} title="Bias unit prefix"
      value={prefix} width="74px" menuWidth={300} prefixTable
      options={SI_PREFIX_OPTIONS.map(option => ({ value: option.key, label: option.label, shortLabel: option.shortLabel, power: option.power }))}
      onChange={selectedPrefix => {
        const candidate = prefixedUnitKey(baseUnit, selectedPrefix);
        const prefixed = unitSystem.units[candidate]?.prefixBase === baseUnit ? candidate : `${selectedPrefix}(${baseUnit})`;
        onChange({ ...spec, kind: "absolute", unit: prefixed === "Units" ? "" : prefixed });
      }} />}
    {allowCorrection && <label className="bias-correction" title="The reported value has already had this bias removed"><input type="checkbox" checked={!!spec.corrected}
      onChange={event => onChange({ ...spec, corrected: event.target.checked })} />Already corrected</label>}
  </span>;
}
