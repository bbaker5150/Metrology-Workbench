import React, { useState } from "react";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, expect, test, vi } from "vitest";
import GuidedTutorial from "./GuidedTutorial";
import { findString } from "./tutorialExample";
import { buildExample, stepIndexOf } from "./tutorialSteps";

const blank = { id: 2, name: "New Session", uuts: [], tmdes: [], testPoints: [] };
const imported = { id: 3, name: "Bench 4 DMM", tmdes: [], testPoints: [], uuts: [{ id: "dmm", description: "Reference Multimeter",
  instrument: { id: "i", manufacturer: "Fluke", model: "8508A", description: "Reference Multimeter", functions: [] } }] };
const unnamedImport = { ...imported, id: 4, name: "New Session" };

const makeApp = sessions => ({
  sessions, session: sessions.at(-1) || null, viewReady: true, selectedPointIds: [],
  view: { isSessionInfoOpen: true, isRequirementsOpen: true, sidebarWidth: 550, workspacePane: "split" },
  updateSession: vi.fn(), selectSession: vi.fn(), editView: vi.fn(), setWorkspace: vi.fn(), expandArea: vi.fn(), deselectPoints: vi.fn(),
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

test("Back returns from chapter selection to the step it was opened from", () => {
  openStepOne([]);
  fireEvent.click(screen.getByRole("button", { name: "Chapter selection" }));
  expect(screen.getByRole("button", { name: "1.1 Analysis Sessions" })).toHaveAttribute("aria-current", "step");
  fireEvent.click(screen.getByRole("button", { name: "Back" }));
  expect(screen.getByRole("dialog")).toHaveAttribute("data-step", "analysis-sessions");
});

test("Start Over plays the tutorial again in a new session", async () => {
  const tutorial = { ...blank, name: "Tutorial Session" };
  localStorage.setItem("uncertalytics.tutorial.v1", JSON.stringify({ stepId: "undo-redo", sessionId: tutorial.id }));
  const app = makeApp([tutorial]);
  render(<GuidedTutorial isOpen onClose={() => {}} app={app} />);
  expect(screen.getByText("Resume where you left off")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Start Over" }));
  fireEvent.click(screen.getByRole("button", { name: "Continue" }));
  await act(async () => {});
  expect(screen.getByRole("dialog")).toHaveAttribute("data-step", "analysis-sessions");
  expect(screen.getByRole("button", { name: "Continue" })).toBeDisabled();
  expect(app.updateSession).not.toHaveBeenCalled();
});

test("a tutorial session the user has renamed is no longer offered or changed", async () => {
  const kept = { ...blank, name: "Bench 4 string" };
  localStorage.setItem("uncertalytics.tutorial.v1", JSON.stringify({ stepId: "range", sessionId: kept.id }));
  const app = makeApp([kept]);
  render(<GuidedTutorial isOpen onClose={() => {}} app={app} />);
  await waitFor(() => expect(screen.queryByText("Resume where you left off")).not.toBeInTheDocument());
  fireEvent.click(screen.getByRole("button", { name: "Chapter Selection" }));
  fireEvent.click(screen.getByRole("button", { name: "2.4 Range" }));
  expect(app.createSession).toHaveBeenCalledOnce();
  expect(app.updateSession.mock.calls.map(([saved]) => saved.id)).toEqual([99]);
});

test("a chapter 1 step opened from the chapter list makes the session it needs", () => {
  const app = makeApp([]);
  render(<GuidedTutorial isOpen onClose={() => {}} app={app} />);
  fireEvent.click(screen.getByRole("button", { name: "Chapter Selection" }));
  fireEvent.click(screen.getByRole("button", { name: "1.2 Session Info" }));
  expect(screen.getByRole("dialog")).toHaveAttribute("data-step", "session-info");
  expect(app.createSession).toHaveBeenCalledOnce();
  expect(app.updateSession.mock.calls).toEqual([[expect.objectContaining({ id: 99, name: "Tutorial Session" })]]);
});

test("Rebuild it replaces a tutorial session deleted during chapter 1", async () => {
  const show = openStepOne([]);
  const tutorial = { ...blank, name: "Tutorial Session" };
  show([blank]);
  show([tutorial]);
  await waitFor(() => expect(screen.getByRole("button", { name: "Continue" })).toBeEnabled());
  fireEvent.click(screen.getByRole("button", { name: "Continue" }));
  expect(screen.getByRole("dialog")).toHaveAttribute("data-step", "session-info");

  const app = show([]);
  fireEvent.click(screen.getByRole("button", { name: "Rebuild it" }));
  expect(app.createSession).toHaveBeenCalledOnce();
  show([{ ...tutorial, id: 99 }]);
  expect(screen.queryByRole("button", { name: "Rebuild it" })).not.toBeInTheDocument();
  expect(screen.getByRole("dialog")).toHaveAttribute("data-step", "session-info");
});

test("a step expands the cell it works in, again when it collapses, until the step is done", async () => {
  const tutorial = buildExample({ ...blank, name: "Tutorial Session", uncReq: {} }, stepIndexOf("biases"));
  localStorage.setItem("uncertalytics.tutorial.v1", JSON.stringify({ stepId: "biases", sessionId: tutorial.id }));
  const Workspace = ({ session }) => {
    const [isExpanded, setExpanded] = useState(false);
    return <>
      <GuidedTutorial isOpen onClose={() => {}} app={makeApp([session])} />
      <table data-tour="uut-table"><tbody><tr data-instrument-id={findString(session).id}><td className="cell-tolerance">
        {isExpanded ? <div className="inline-tolerance-editor"><input aria-label="Floor" /><button type="button" title="Edit bias">Bias</button></div>
          : <button type="button" className="inline-tolerance-summary" onClick={() => setExpanded(true)}>±50 mm</button>}
      </td></tr></tbody></table>
      <button type="button" onClick={() => setExpanded(false)}>Collapse</button>
    </>;
  };
  const view = render(<Workspace session={tutorial} />);
  expect(screen.queryByLabelText("Floor")).not.toBeInTheDocument();
  fireEvent.click(screen.getByText("Resume where you left off"));
  expect(await screen.findByLabelText("Floor")).toBeInTheDocument();
  await waitFor(() => expect(screen.getByRole("dialog")).toHaveFocus());

  fireEvent.click(screen.getByRole("button", { name: "Collapse" }));
  expect(screen.queryByLabelText("Floor")).not.toBeInTheDocument();
  expect(await screen.findByLabelText("Floor")).toBeInTheDocument();

  view.rerender(<Workspace session={buildExample(tutorial, stepIndexOf("biases") + 1)} />);
  await waitFor(() => expect(screen.getByRole("button", { name: "Continue" })).toBeEnabled());
  // Arriving at a finished step still expands it; after that it is the user's.
  await act(() => new Promise(resolve => setTimeout(resolve, 1600)));
  fireEvent.click(screen.getByRole("button", { name: "Collapse" }));
  await act(() => new Promise(resolve => setTimeout(resolve, 600)));
  expect(screen.queryByLabelText("Floor")).not.toBeInTheDocument();
});

test("a panel left collapsed earlier does not count as this step's work", async () => {
  const tutorial = { ...blank, name: "Tutorial Session" };
  localStorage.setItem("uncertalytics.tutorial.v1", JSON.stringify({ stepId: "session-info", sessionId: tutorial.id }));
  const app = makeApp([tutorial]);
  const Workspace = () => {
    const [view, setView] = useState({ ...app.view, isSessionInfoOpen: false });
    const editView = patch => setView(previous => ({ ...previous, ...patch }));
    return <>
      <GuidedTutorial isOpen onClose={() => {}} app={{ ...app, view, editView }} />
      <button type="button" onClick={() => editView({ isSessionInfoOpen: false })}>Collapse</button>
    </>;
  };
  render(<Workspace />);
  fireEvent.click(screen.getByText("Resume where you left off"));
  await act(async () => {});
  expect(screen.getByRole("button", { name: "Continue" })).toBeDisabled();
  fireEvent.click(screen.getByRole("button", { name: "Collapse" }));
  await waitFor(() => expect(screen.getByRole("button", { name: "Continue" })).toBeEnabled());
});

test("the page names the step being shown, so styles need not search for the card", () => {
  const app = makeApp([]);
  const view = render(<GuidedTutorial isOpen onClose={() => {}} app={app} />);
  expect(document.body.dataset.tutorialStep).toBeUndefined();
  fireEvent.click(screen.getByRole("button", { name: "Chapter Selection" }));
  fireEvent.click(screen.getByRole("button", { name: "4.3 Reorder Instruments" }));
  expect(document.body.dataset.tutorialStep).toBe("reorder-instruments");
  view.rerender(<GuidedTutorial isOpen={false} onClose={() => {}} app={app} />);
  expect(document.body.dataset.tutorialStep).toBeUndefined();
});
