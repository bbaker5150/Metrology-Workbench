import React from "react";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, expect, test, vi } from "vitest";
import GuidedTutorial from "./GuidedTutorial";

const blank = { id: 2, name: "New Session", uuts: [], tmdes: [], testPoints: [] };
const imported = { id: 3, name: "Bench 4 DMM", tmdes: [], testPoints: [], uuts: [{ id: "dmm", description: "Reference Multimeter",
  instrument: { id: "i", manufacturer: "Fluke", model: "8508A", description: "Reference Multimeter", functions: [] } }] };
const unnamedImport = { ...imported, id: 4, name: "New Session" };

const makeApp = sessions => ({
  sessions, session: sessions.at(-1) || null, viewReady: true, selectedPointIds: [],
  view: { isSessionInfoOpen: true, isRequirementsOpen: true, sidebarWidth: 550, workspacePane: "split" },
  updateSession: vi.fn(), selectSession: vi.fn(), editView: vi.fn(), setWorkspace: vi.fn(), expandArea: vi.fn(),
  selectPoint: vi.fn(), undo: vi.fn(), createSession: vi.fn(() => ({ ...blank, id: 99 })),
});
const openStepOne = sessions => {
  const view = render(<GuidedTutorial isOpen onClose={() => {}} app={makeApp(sessions)} />);
  fireEvent.click(screen.getByRole("button", { name: "Continue" }));
  fireEvent.click(screen.getByRole("button", { name: "Continue" }));
  return next => { const app = makeApp(next); view.rerender(<GuidedTutorial isOpen onClose={() => {}} app={app} />); return app; };
};
beforeEach(() => localStorage.clear());

test.each([["named", imported], ["called New Session", unnamedImport]])(
  "a session imported during step 1.1 and %s is never taken over", async (_label, session) => {
    const show = openStepOne([]);
    const app = show([session]);
    await act(async () => {});
    expect(app.updateSession).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Continue" })).toBeDisabled();
    expect(JSON.parse(localStorage.getItem("uncertalytics.tutorial.v1")).sessionId).toBeNull();

    // Jumping ahead builds the example in a new session instead.
    fireEvent.click(screen.getByRole("button", { name: "Chapter selection" }));
    fireEvent.click(screen.getByRole("button", { name: "2.4 Range" }));
    expect(app.createSession).toHaveBeenCalledOnce();
    expect(app.updateSession.mock.calls.map(([saved]) => saved.id)).toEqual([99]);
  });

test("the blank session made with the plus button is used, even after an import", async () => {
  const show = openStepOne([]);
  show([imported]);
  const app = show([imported, blank]);
  await waitFor(() => expect(screen.getByRole("button", { name: "Continue" })).toBeEnabled());
  expect(app.updateSession.mock.calls).toEqual([[{ ...blank, name: "Tutorial Session" }]]);
});
