import React, { useMemo, useRef, useState } from "react";
import UnitPicker from "../../../components/common/UnitPicker";
import CustomUnitDialog from "../../../components/common/CustomUnitDialog";
import { useSessionUnits } from "../../../context/SessionUnitsContext";

/** Shared unit and prefix controls with session-scoped custom unit creation. */
export default function BuilderUnitSelect({ options = [], onChange, ...props }) {
  const [customOpen, setCustomOpen] = useState(false);
  const returnFocus = useRef(null);
  const { customUnits, addCustomUnit } = useSessionUnits();
  const allOptions = useMemo(() => [...options, ...customUnits.map(unit => ({ value: unit, label: unit }))], [options, customUnits]);
  return <>
    <UnitPicker {...props} options={allOptions} onChange={onChange} onCustom={restoreFocus => { returnFocus.current = restoreFocus; setCustomOpen(true); }} />
    <CustomUnitDialog isOpen={customOpen} onClose={() => { setCustomOpen(false); returnFocus.current?.(); }}
      onSelect={expression => { addCustomUnit(expression); onChange(expression); setCustomOpen(false); returnFocus.current?.(); }} />
  </>;
}
