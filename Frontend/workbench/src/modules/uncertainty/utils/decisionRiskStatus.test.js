import { expect, it } from "vitest";
import { decisionRiskStatus } from "./decisionRiskStatus";

it("keeps PFA on the session requirement and PFR on its own 15% threshold", () => {
  expect(decisionRiskStatus(3, 4, "pfa")).toBe("good");
  expect(decisionRiskStatus(3, 2, "pfa")).toBe("bad");
  for (const requirement of [0, 2, 20, undefined]) {
    expect(decisionRiskStatus(3, requirement, "pfr")).toBe("good");
    expect(decisionRiskStatus(15, requirement, "pfr")).toBe("good");
    expect(decisionRiskStatus(15.001, requirement, "pfr")).toBe("bad");
  }
});
it("retains the list's PFA rounding rule without rounding PFR", () => {
  expect(decisionRiskStatus(2.004, 2, "pfa")).toBe("good");
  expect(decisionRiskStatus(15.004, 2, "pfr")).toBe("bad");
  expect(decisionRiskStatus(2.006, 2, "pfa")).toBe("bad");
});
it("keeps missing results neutral and handles zero and missing requirements", () => {
  for (const value of [null, undefined, "", NaN, Infinity]) expect(decisionRiskStatus(value, 2)).toBe("neutral");
  expect(decisionRiskStatus(0, 0)).toBe("good");
  expect(decisionRiskStatus(1, 0)).toBe("bad");
  expect(decisionRiskStatus(1, undefined)).toBe("good");
});
