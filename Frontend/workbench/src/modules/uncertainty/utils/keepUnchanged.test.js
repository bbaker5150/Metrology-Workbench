import { describe, expect, it } from "vitest";
import { keepUnchanged } from "./keepUnchanged";

const session = () => ({
  id: 1, name: "Session", uuts: [{ id: "u1", instrument: { model: "A", ranges: [1, 2] } }],
  testPoints: [{ id: "a", value: "1", components: [{ id: "c", value: 2 }] }, { id: "b", value: "2" }, { id: "c", value: "3" }],
});

describe("keepUnchanged", () => {
  it("keeps every object an undo did not change", () => {
    const current = session(), restored = session();
    restored.testPoints[1].value = "20";
    const result = keepUnchanged(restored, current);
    expect(result).toEqual(restored);
    expect(result.uuts).toBe(current.uuts);
    expect(result.testPoints[0]).toBe(current.testPoints[0]);
    expect(result.testPoints[1]).not.toBe(current.testPoints[1]);
    expect(result.testPoints[2]).toBe(current.testPoints[2]);
    expect(keepUnchanged(session(), current)).toBe(current);
  });

  it("follows entries by id when one is added, removed or moved", () => {
    const current = session(), restored = session();
    restored.testPoints.splice(1, 1, { id: "new", value: "9" }, { id: "b", value: "2" });
    const added = keepUnchanged(restored, current);
    expect(added).toEqual(restored);
    [0, 2, 3].forEach((index, at) => expect(added.testPoints[index]).toBe(current.testPoints[at]));
    const reversed = { ...session(), testPoints: session().testPoints.reverse() };
    const moved = keepUnchanged(reversed, current);
    expect(moved.testPoints).toEqual(reversed.testPoints);
    expect(moved.testPoints[0]).toBe(current.testPoints[2]);
    const shorter = { ...session(), testPoints: session().testPoints.slice(0, 2) };
    expect(keepUnchanged(shorter, current).testPoints).toEqual(shorter.testPoints);
  });

  it("always returns exactly what was restored", () => {
    let seed = 7;
    const random = n => (seed = (seed * 48271) % 2147483647) % n;
    const value = depth => [() => random(3), () => String(random(3)), () => null, () => undefined, () => NaN, () => random(2) ? 0 : -0,
      () => Array.from({ length: random(4) }, () => value(depth - 1)),
      () => Object.fromEntries(Array.from({ length: random(4) }, () => [["id", "a", "b", "c"][random(4)], value(depth - 1)])),
      () => new Date(random(3))][random(depth > 0 ? 9 : 6)]();
    for (let run = 0; run < 5000; run++) {
      const current = value(4), restored = value(4), before = structuredClone(current);
      expect(keepUnchanged(restored, current)).toStrictEqual(restored);
      expect(current).toStrictEqual(before);
    }
  });
});
