import React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import SessionLoadWarning from "./SessionLoadWarning";

const named = (...names) => names.map((name, id) => ({ id, name }));

test("names the missing sessions and offers another try", () => {
  const onRetry = vi.fn(), onDismiss = vi.fn();
  render(<SessionLoadWarning issue={{ missing: named("A", "B", "C", "D", "E"), retryInSeconds: 40 }} onRetry={onRetry} onDismiss={onDismiss} />);
  expect(screen.getByRole("alert")).toHaveTextContent("5 sessions could not be loaded: A, B, C and 2 more.");
  expect(screen.getByRole("alert")).toHaveTextContent("wait about 40 seconds");
  fireEvent.click(screen.getByRole("button", { name: "Try again" }));
  fireEvent.click(screen.getByRole("button", { name: "Dismiss" }));
  expect(onRetry).toHaveBeenCalledOnce();
  expect(onDismiss).toHaveBeenCalledOnce();
});

test("cannot be pressed twice, and says when even the names are unknown", () => {
  render(<SessionLoadWarning issue={{ missing: null, isRetrying: true }} />);
  expect(screen.getByRole("alert")).toHaveTextContent("Your saved sessions could not be loaded.");
  expect(screen.getByRole("button", { name: "Trying again…" })).toBeDisabled();
});

test("stays away when the list is complete or the user dismissed it", () => {
  const { container, rerender } = render(<SessionLoadWarning issue={null} />);
  expect(container).toBeEmptyDOMElement();
  rerender(<SessionLoadWarning issue={{ missing: null, isDismissed: true }} />);
  expect(container).toBeEmptyDOMElement();
});
