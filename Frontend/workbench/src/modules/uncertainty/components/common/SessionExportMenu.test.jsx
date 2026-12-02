import React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import SessionExportMenu from "./SessionExportMenu";

it("offers one export control and keeps report/backup actions separate", () => {
  const onPdf = vi.fn(), onBackup = vi.fn();
  render(<SessionExportMenu onPdf={onPdf} onBackup={onBackup} />);
  const trigger = screen.getByRole("button", { name: "Export session" });
  expect(screen.queryByRole("menu")).toBeNull();
  fireEvent.click(trigger);
  expect(screen.getByText(/Firepit removes embedded session data/)).toBeInTheDocument();
  fireEvent.click(screen.getByRole("menuitem", { name: /PDF report/ }));
  expect(onPdf).toHaveBeenCalledOnce();
  expect(onBackup).not.toHaveBeenCalled();
  expect(screen.queryByRole("menu")).toBeNull();
  fireEvent.click(trigger);
  fireEvent.click(screen.getByRole("menuitem", { name: /Session backup/ }));
  expect(onBackup).toHaveBeenCalledOnce();
  expect(trigger).toHaveFocus();
});

it("supports keyboard navigation and dismisses without exporting", () => {
  const onPdf = vi.fn(), onBackup = vi.fn();
  render(<SessionExportMenu onPdf={onPdf} onBackup={onBackup} />);
  const trigger = screen.getByRole("button", { name: "Export session" });
  fireEvent.keyDown(trigger, { key: "ArrowDown" });
  expect(screen.getByRole("menuitem", { name: /PDF report/ })).toHaveFocus();
  fireEvent.keyDown(document.activeElement, { key: "ArrowDown" });
  expect(screen.getByRole("menuitem", { name: /Session backup/ })).toHaveFocus();
  fireEvent.keyDown(document.activeElement, { key: "Escape" });
  expect(trigger).toHaveFocus();
  expect(screen.queryByRole("menu")).toBeNull();
  fireEvent.click(trigger);
  fireEvent.mouseDown(document.body);
  expect(screen.queryByRole("menu")).toBeNull();
  expect(onPdf).not.toHaveBeenCalled();
  expect(onBackup).not.toHaveBeenCalled();
});
