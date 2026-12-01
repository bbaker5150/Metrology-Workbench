import { describe, it, expect } from "vitest";
import { resolveSourceCorrelations, sourcePairCorrelation, correlationSourceGroups, sourceComponentId } from "./sourceCorrelations";

const left = { id: "x", standardUncertainty: 5, sources: [{ id: "a", uncertainty: 3 }, { id: "b", uncertainty: 4 }] };
const right = { id: "y", standardUncertainty: 2, sources: [{ id: "c", uncertainty: 2 }] };
describe("workbook source-pair correlation", () => {
  it("weights source covariance by both total input uncertainties", () => {
    expect(sourcePairCorrelation(left, right, { "a|c": 0.5 })).toBeCloseTo(0.3, 12);
    expect(resolveSourceCorrelations([left, right], { "x|y": { "a|c": -0.5 } }, { "x|y": 1 })).toEqual({ "x|y": -0.3 });
    expect(sourcePairCorrelation(left, right, {})).toBe(0);
  });
  it("rejects mutually impossible source pairs even when aggregate rho is within bounds", () => {
    // Each coefficient alone is valid. Together the block source matrix has
    // a negative eigenvalue (sqrt(.8^2+.8^2)>1).
    expect(() => sourcePairCorrelation(left, right, { "a|c": .8, "b|c": .8 })).toThrow();
  });
  it("recomputes after source magnitudes change and ignores removed source pairs", () => {
    const smaller = { ...left, standardUncertainty: Math.sqrt(17), sources: [{ id: "a", uncertainty: 1 }, { id: "b", uncertainty: 4 }] };
    expect(sourcePairCorrelation(smaller, right, { "a|c": .5, "removed|c": 1 })).toBeCloseTo(.5 / Math.sqrt(17), 12);
  });
  it("rejects globally impossible source triples even when all pairs and aggregate coefficients are valid", () => {
    const groups = ["x", "y", "z"].map(id => ({ id, standardUncertainty: Math.sqrt(2), sources: [
      {id:`${id}1`,uncertainty:1},{id:`${id}2`,uncertainty:1},
    ] }));
    expect(sourcePairCorrelation(groups[0], groups[1], {"x1|y1":.9})).toBeCloseTo(.45);
    expect(() => resolveSourceCorrelations(groups, {
      "x|y":{"x1|y1":.9},"x|z":{"x1|z1":-.9},"y|z":{"y1|z1":.9},
    })).toThrow();
  });
  it("normalizes mixed native units to SI and keeps source identity across reorder", () => {
    const [group] = correlationSourceGroups([{kind:"input",componentId:"x",variable:"x",unit:"V",standardUncertaintyBase:.005,
      components:[{id:"a",value_native:3,unit_native:"mV"},{id:"b",value_native:.004,unit_native:"V"}]}]);
    expect(group.sources.map(source => source.uncertainty)).toEqual([.003,.004]);
    const row = {id:"primary"}, tmde = {id:"stable-instrument"};
    expect(sourceComponentId(row,"x",tmde,0,0)).toBe(sourceComponentId(row,"x",tmde,7,0));
    expect(sourceComponentId(row,"x",tmde,0,0)).not.toBe(sourceComponentId(row,"x",tmde,0,1));
  });
  it("preserves source models when input display names change", () => {
    expect(resolveSourceCorrelations([
      {...left,id:"Renamed length",sourceId:"input:x"}, {...right,id:"Renamed force",sourceId:"input:y"},
    ], {"input:x|input:y":{"a|c":.5}})).toEqual({"Renamed force|Renamed length":.3});
  });
});
