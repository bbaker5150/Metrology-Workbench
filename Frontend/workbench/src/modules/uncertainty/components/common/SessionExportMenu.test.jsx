import React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import SessionExportMenu from "./SessionExportMenu";

afterEach(() => vi.unstubAllGlobals());

it("keeps original session PDFs available outside Firepit", () => {
  const onPdf = vi.fn(), onBackup = vi.fn();
  render(<SessionExportMenu onPdf={onPdf} onBackup={onBackup} />);
  const trigger = screen.getByRole("button", { name: "Export session" });
  expect(screen.queryByRole("menu")).toBeNull();
  fireEvent.click(trigger);
  expect(screen.getByText("Report with an editable session")).toBeInTheDocument();
  expect(screen.queryByText(/rebuilds PDF exports/)).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("menuitem", { name: /PDF report/ }));
  expect(onPdf).toHaveBeenCalledOnce();
  expect(onBackup).not.toHaveBeenCalled();
  expect(screen.queryByRole("menu")).toBeNull();
  fireEvent.click(trigger);
  fireEvent.click(screen.getByRole("menuitem", { name: /Session backup/ }));
  expect(onBackup).toHaveBeenCalledOnce();
  expect(trigger).toHaveFocus();
});

it("explains the JSON fallback only when hosted in Firepit", () => {
  vi.stubGlobal("firepit", { sharepoint: { siteUrl: "https://tenant.sharepoint.com/sites/lab" } });
  render(<SessionExportMenu onPdf={vi.fn()} onBackup={vi.fn()} />);
  fireEvent.click(screen.getByRole("button", { name: "Export session" }));
  expect(screen.getByText(/This host rebuilds PDF exports without session attachments/)).toBeInTheDocument();
  expect(screen.getByText("For viewing and sharing")).toBeInTheDocument();
  expect(screen.queryByText("Report with an editable session")).not.toBeInTheDocument();
  expect(screen.getByRole("menuitem", { name: /Session backup/ })).toBeInTheDocument();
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
