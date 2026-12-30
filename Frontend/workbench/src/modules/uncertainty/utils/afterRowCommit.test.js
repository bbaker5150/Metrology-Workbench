import { expect, test, vi } from "vitest";
import afterRowCommit from "./afterRowCommit";

test("measurements wait for the whole commit, then run together", async () => {
  const order = [];
  ["first", "second"].forEach(name => {
    order.push(`write ${name}`);
    afterRowCommit(() => order.push(`measure ${name}`));
  });
  await Promise.resolve();
  expect(order).toEqual(["write first", "write second", "measure first", "measure second"]);
});

test("a row removed before the measurement is not measured", async () => {
  const removed = vi.fn(), kept = vi.fn();
  const cancel = afterRowCommit(removed);
  afterRowCommit(kept);
  cancel();
  await Promise.resolve();
  expect(removed).not.toHaveBeenCalled();
  expect(kept).toHaveBeenCalledOnce();
});
