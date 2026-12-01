import { describe, it, expect } from "vitest";
import { parseCompoundUnit, unitSystem, calculateDerivedUncertainty } from "./uncertaintyMath";

describe("session compound units", () => {
  it("resolves the torque-workbook conversion constant and scales it to SI", () => {
    const unit = "ft/s^2*(lb/lbf)";
    expect(parseCompoundUnit(unit)?.quantity).toBe("Unitless");
    const scale = .3048 * .453592 / 4.44822;
    expect(unitSystem.toBaseUnit(32.174, unit)).toBeCloseTo(32.174 * scale, 12);
    expect(unitSystem.fromBaseUnit(1, unit)).toBeCloseTo(1 / scale, 12);
    // Expressions work on import without registering a global menu option.
    expect(Object.keys(unitSystem.units)).not.toContain(unit);
  });

  it("uses compound dimensions and scale in derived propagation", () => {
    const result = calculateDerivedUncertainty("x", { x: "constant" }, [], {
      unit: "Units", variableNominals: { x: { value: 32.174, unit: "ft/s^2*(lb/lbf)" } },
    }, [{ id: "manual", variableType: "constant", nominal: 32.174,
      value_native: 0.1, unit_native: "ft/s^2*(lb/lbf)" }], { strictUnitValidation: true });
    expect(result.error).toBeNull();
    expect(result.nominalResult).toBeCloseTo(unitSystem.toBaseUnit(32.174, "ft/s^2*(lb/lbf)"), 10);
    expect(result.combinedUncertaintyNative).toBeCloseTo(unitSystem.toBaseUnit(0.1, "ft/s^2*(lb/lbf)"), 10);
  });

  it("handles parentheses, exponents, aliases and arbitrary physical dimensions", () => {
    expect(parseCompoundUnit("(mm/s)^2")).toMatchObject({ to_si: 1e-6, dimensions: { L: 2, T: -2 } });
    expect(parseCompoundUnit("(Ω * A) / V")?.quantity).toBe("Unitless");
    expect(parseCompoundUnit("m^2 / s")?.dimensions).toMatchObject({ L: 2, T: -1 });
  });

  it("validates derived dimensions even when no named quantity exists", () => {
    const result = calculateDerivedUncertainty("x*y", { x: "length", y: "speed" }, [], {
      unit: "m^2/s", variableNominals: { x: { value: 3, unit: "m" }, y: { value: 2, unit: "m/s" } },
    }, [{ variableType: "length", nominal: 3, value_native: .1, unit_native: "m" }], { strictUnitValidation: true });
    expect(result.error).toBeNull();
    expect(result.nominalResult).toBe(6);
    expect(result.combinedUncertaintyNative).toBeCloseTo(.2, 10);
  });

  it.each(["unknown/s", "m + s", "m^^2", "m^1.5", "m^99", "(m/s", "m;s", "Math.random()", "dBm/m"])("rejects malformed or unsupported expression %s", expression => {
    expect(parseCompoundUnit(expression)).toBeUndefined();
    expect(unitSystem.getQuantity(expression)).toBeNull();
  });
});
