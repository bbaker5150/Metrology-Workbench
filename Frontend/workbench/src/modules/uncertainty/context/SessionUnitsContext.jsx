import React, { createContext, useContext, useMemo } from "react";
import { parseCompoundUnit } from "../utils/uncertaintyMath";

const SessionUnitsContext = createContext({ customUnits: [], addCustomUnit: () => {} });
export const useSessionUnits = () => useContext(SessionUnitsContext);

export function SessionUnitsProvider({ units = [], onChange, children }) {
  const value = useMemo(() => {
    const customUnits = [...new Set((Array.isArray(units) ? units : []).filter(unit => parseCompoundUnit(unit)))];
    return {
      customUnits,
      addCustomUnit: (expression) => {
        const unit = expression.trim();
        if (parseCompoundUnit(unit) && !customUnits.includes(unit)) onChange?.([...customUnits, unit]);
      },
    };
  }, [units, onChange]);
  return <SessionUnitsContext.Provider value={value}>{children}</SessionUnitsContext.Provider>;
}
export default SessionUnitsProvider;
