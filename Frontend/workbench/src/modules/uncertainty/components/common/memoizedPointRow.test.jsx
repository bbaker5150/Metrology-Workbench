import { render, screen, fireEvent } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import memoizedPointRow, { pointRowPropsEqual } from "./memoizedPointRow";

const run = (ids, index) => ({ isStart: index === 0, isEnd: index === ids.length - 1, span: ids.length,
  pointIds: ids, pointIdSet: new Set(ids), key: ids.join("|") });
const rendered = vi.fn();
const Row = memoizedPointRow(({ point, onSave, rowRef, columnWidths }) => {
  rendered(point.id);
  return <button ref={rowRef} style={{ gridTemplateColumns: `${columnWidths.value}px` }} onClick={() => onSave(point)}>{point.id}</button>;
}, ({ columnWidths }) => `${columnWidths.value}px`);

it("skips unchanged rows but always calls the newest callback", () => {
  rendered.mockClear();
  const point = { id: "a" }, widths = { value: 50 }, stale = vi.fn(), fresh = vi.fn();
  const { rerender } = render(<Row point={point} columnWidths={widths} onSave={stale} />);
  rerender(<Row point={point} columnWidths={widths} onSave={fresh} />);
  expect(rendered).toHaveBeenCalledTimes(1);
  fireEvent.click(screen.getByRole("button"));
  expect(stale).not.toHaveBeenCalled();
  expect(fresh).toHaveBeenCalledWith(point);
  rerender(<Row point={{ id: "b" }} columnWidths={widths} onSave={fresh} />);
  expect(rendered).toHaveBeenLastCalledWith("b");
});

it("applies width changes without rendering, and keeps them through later renders", () => {
  rendered.mockClear();
  const point = { id: "a" };
  const { rerender } = render(<Row point={point} columnWidths={{ value: 50 }} />);
  const row = screen.getByRole("button");
  rerender(<Row point={point} columnWidths={{ value: 80 }} />);
  expect(rendered).toHaveBeenCalledTimes(1);
  expect(row.style.gridTemplateColumns).toBe("80px");
  // React last wrote 50px, so returning to it is the case it would skip.
  rerender(<Row point={{ id: "c" }} columnWidths={{ value: 50 }} />);
  expect(row.style.gridTemplateColumns).toBe("50px");
});

it("renders a merged row when its run, highlight or preferred member changes", () => {
  const ids = ["a", "b"], base = { point: ids, cellGroups: { uut: run(ids, 0) }, highlightedPointIdSet: new Set(), preferredSharedEditPointId: "z" };
  expect(pointRowPropsEqual(base, { ...base, cellGroups: { uut: run([...ids], 0) } })).toBe(true);
  expect(pointRowPropsEqual(base, { ...base, cellGroups: { uut: run(["a", "b", "c"], 0) } })).toBe(false);
  expect(pointRowPropsEqual(base, { ...base, highlightedPointIdSet: new Set(["q"]) })).toBe(true);
  expect(pointRowPropsEqual(base, { ...base, highlightedPointIdSet: new Set(["b"]) })).toBe(false);
  expect(pointRowPropsEqual(base, { ...base, preferredSharedEditPointId: "y" })).toBe(true);
  expect(pointRowPropsEqual(base, { ...base, preferredSharedEditPointId: "b" })).toBe(false);
});
