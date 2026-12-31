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
  updateSession: vi.fn(), selectSession: vi.fn(), deleteSession: vi.fn(async () => true), editView: vi.fn(), setWorkspace: vi.fn(), expandArea: vi.fn(), deselectPoints: vi.fn(),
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
    expect(localStorage.getItem("uncertalytics.tutorial.v1")).toBeNull();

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

const PROGRESS = "uncertalytics.tutorial.v1";
const lastRun = { ...blank, name: "Tutorial Session" };
const olderRun = { ...blank, id: 5, name: "Tutorial Session 2" };
const progress = () => JSON.parse(localStorage.getItem(PROGRESS));
const openWith = (sessions, saved) => {
  localStorage.setItem(PROGRESS, JSON.stringify(saved));
  const app = makeApp(sessions);
  const view = render(<GuidedTutorial isOpen onClose={() => {}} app={app} />);
  const show = (next, isOpen = true) => view.rerender(<GuidedTutorial isOpen={isOpen} onClose={() => {}} app={{ ...app, sessions: next, session: next.at(-1) || null }} />);
  return { app, show };
};
const press = name => fireEvent.click(screen.getByRole("button", { name }));
const at = () => screen.getByRole("dialog").getAttribute("data-step");

test("starting fresh plays the tutorial again in a new session", async () => {
  const { app, show } = openWith([lastRun], { stepId: "undo-redo", sessionId: lastRun.id });
  expect(screen.getByRole("button", { name: /^Resume/ })).toHaveTextContent("5.7 Undo and Redoin Tutorial Session");
  press(/^Start fresh/);
  press("Keep and Start");
  press("Continue");
  await act(async () => {});
  expect(at()).toBe("analysis-sessions");
  expect(screen.getByRole("button", { name: "Continue" })).toBeDisabled();
  expect(app.updateSession).not.toHaveBeenCalled();
  expect(app.deleteSession).not.toHaveBeenCalled();

  // Closed before it has a session, it leaves the last run to resume.
  show([lastRun], false);
  show([lastRun]);
  expect(screen.getByRole("button", { name: /^Resume/ })).toHaveTextContent("5.7");

  press(/^Start fresh/);
  press("Keep and Start");
  press("Continue");
  show([lastRun, { ...blank, id: 7 }]);
  await waitFor(() => expect(screen.getByRole("button", { name: "Continue" })).toBeEnabled());
  expect(app.updateSession.mock.calls).toEqual([[{ ...blank, id: 7, name: "Tutorial Session 2" }]]);
  expect(progress()).toEqual({ stepId: "analysis-sessions", sessionId: 7, runs: [lastRun.id, 7] });
});

test.each([["halfway", { stepId: "biases", sessionId: lastRun.id }], ["after finishing", { sessionId: lastRun.id }]])(
  "a step picked from the welcome card %s starts in a new session", (_label, saved) => {
    const done = buildExample({ ...lastRun, uncReq: {} }, stepIndexOf("undo-redo"));
    const { app } = openWith([done], saved);
    press("Chapter Selection");
    press("2.2 UUT Creation");
    expect(at()).toBe("fresh");
    expect(app.createSession).not.toHaveBeenCalled();
    press("Keep and Start");
    expect(at()).toBe("uut-creation");
    expect(app.updateSession.mock.calls).toEqual([[expect.objectContaining({ id: 99, name: "Tutorial Session 2", uuts: [] })]]);
    expect(app.deleteSession).not.toHaveBeenCalled();
  });

test("within a run the chapter list stays in its session, except step 1.1", () => {
  const { app } = openWith([lastRun], { stepId: "session-info", sessionId: lastRun.id });
  press(/^Resume/);
  press("Chapter selection");
  press("1.4 Test Points Table");
  expect(at()).toBe("test-points-table");
  press("Chapter selection");
  press("1.1 Analysis Sessions");
  expect(at()).toBe("fresh");
  press("Back");
  press("Back");
  expect(at()).toBe("test-points-table");
  expect(app.createSession).not.toHaveBeenCalled();
  expect(progress().sessionId).toBe(lastRun.id);
});

test("earlier tutorial sessions are deleted only on request, and never any other session", async () => {
  const mine = { ...blank, id: 6, name: "Tutorial Session 3" }, kept = { ...blank, id: 8, name: "Bench 4 string" };
  const { app } = openWith([lastRun, olderRun, mine, kept, imported], { sessionId: lastRun.id, runs: [olderRun.id, kept.id, 1234] });
  app.deleteSession.mockImplementation(async id => id !== olderRun.id);
  press("Chapter Selection");
  press("2.4 Range");
  expect(screen.getByText(/You still have/)).toHaveTextContent("You still have Tutorial Session 2 and Tutorial Session from before.");
  await act(async () => press("Delete and Start"));
  expect(app.deleteSession.mock.calls).toEqual([[olderRun.id], [lastRun.id]]);
  // The name of the one that could not be deleted is still taken.
  expect(app.updateSession.mock.calls).toEqual([[expect.objectContaining({ id: 99, name: "Tutorial Session" })]]);
  expect(at()).toBe("range");
});

test("a finished run is not offered to resume", async () => {
  openWith([lastRun], { stepId: "undo-redo", sessionId: lastRun.id });
  press(/^Resume/);
  await waitFor(() => expect(screen.getByRole("button", { name: "Continue" })).toBeEnabled());
  press("Continue");
  expect(at()).toBe("finish");
  expect(progress()).toEqual({ sessionId: lastRun.id, runs: [lastRun.id] });
});

test("a tutorial session the user has renamed is no longer offered or changed", async () => {
  const kept = { ...blank, name: "Bench 4 string" };
  localStorage.setItem("uncertalytics.tutorial.v1", JSON.stringify({ stepId: "range", sessionId: kept.id }));
  const app = makeApp([kept]);
  render(<GuidedTutorial isOpen onClose={() => {}} app={app} />);
  await waitFor(() => expect(screen.queryByRole("button", { name: /^Resume/ })).not.toBeInTheDocument());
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
  fireEvent.click(screen.getByRole("button", { name: /^Resume/ }));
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
  fireEvent.click(screen.getByRole("button", { name: /^Resume/ }));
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
