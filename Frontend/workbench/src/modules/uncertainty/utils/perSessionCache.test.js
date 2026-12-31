import { expect, it, vi } from "vitest";
import { createPerSessionCache } from "./perSessionCache";
import { createIndependentPointCache } from "./independentPointCache";

it("reuses a session's results when it is opened again, and only while nothing in it changed", () => {
  const evaluate = vi.fn((point, session) => `${session.id}:${session.name}:${point.value}`);
  const cached = createPerSessionCache(() => createIndependentPointCache(evaluate), 2);
  const session = id => ({ id, name: `s${id}`, testPoints: [{ id: "p", value: id }, { id: "q", value: id + 10 }] });
  const sessions = [session(1), session(2), session(3)];
  const open = (value, calls) => {
    evaluate.mockClear();
    const result = cached(value.testPoints, value);
    expect([...result.values()]).toEqual(value.testPoints.map(point => `${value.id}:${value.name}:${point.value}`));
    expect(evaluate).toHaveBeenCalledTimes(calls);
  };
  open(sessions[0], 2);
  open(sessions[1], 2);
  open(sessions[0], 0);
  open({ ...sessions[0], testPoints: [{ id: "p", value: 99 }, sessions[0].testPoints[1]] }, 1);
  open(sessions[1], 0);
  open({ ...sessions[1], name: "renamed" }, 2);
  open(sessions[2], 2);
  open(sessions[0], 2); // Only the last two sessions are kept.
});
