import { TUTORIAL_CHAPTERS, TUTORIAL_STEPS, buildExample, stepIndexOf } from "./tutorialSteps";
import { apply, check, examplePoint, findString, findStringSet, isTutorialName, pointsOf, rangesOf, repeatabilityOf, setPoints, tutorialName } from "./tutorialExample";
import { hintCentre, joinRects, placeCard } from "./tutorialLayout";

const empty = () => ({ id: 1, name: "Tutorial Session", uuts: [], tmdes: [], testPoints: [], uncReq: {} });
const built = until => buildExample(empty(), until ? stepIndexOf(until) : TUTORIAL_STEPS.length);
const goalsMet = (step, session) => step.goals.map(goal => goal.done({ session, memo: {}, selectedPointIds: [] }));

test("follows the document's chapters and numbering", () => {
  expect(TUTORIAL_CHAPTERS.map(chapter => chapter.title)).toEqual(
    ["Site Overview", "Instrument Creation", "Uncertainty Budgets", "Instrument Tables", "Test Points Table"]);
  expect(TUTORIAL_STEPS.filter(step => step.number).map(step => step.number)).toEqual(
    [6, 10, 5, 6, 7].flatMap((count, chapter) => Array.from({ length: count }, (_, index) => `${chapter + 1}.${index + 1}`)));
});

test("Do it for me meets every goal of its step and is not already met before it", () => {
  let session = empty();
  for (const step of TUTORIAL_STEPS.filter(item => item.apply && !item.temporary)) {
    expect([step.id, goalsMet(step, session).every(Boolean)]).toEqual([step.id, false]);
    session = step.apply(session);
    expect([step.id, ...goalsMet(step, session)]).toEqual([step.id, ...step.goals.map(() => true)]);
  }
});

test("rebuilding a finished example changes nothing", () => {
  const session = built();
  expect(buildExample(session, TUTORIAL_STEPS.length)).toBe(session);
});

test("a deleted test point can be rebuilt when undo is not available", () => {
  const session = built();
  const repaired = buildExample(apply.deletePoint(session), TUTORIAL_STEPS.length);
  expect(pointsOf(repaired)).toHaveLength(4);
  expect([5, 6, 7].every(meters => check.setAssigned(repaired, meters))).toBe(true);
});

test("accepts equivalent entries and rejects a value typed in the wrong row", () => {
  const session = built("tmde-creation");
  const withTolerances = tolerances => {
    const next = structuredClone(session);
    rangesOf(findString(next))[0].tolerances = tolerances;
    return check.stringTolerance(next);
  };
  expect(withTolerances({ floor: { high: "0.05", low: "-0.05", unit: "m" } })).toBe(true);
  expect(withTolerances({ floor: { high: "5", low: "-5", unit: "cm" } })).toBe(true);
  expect(withTolerances({ floor: { high: "50", low: "-50", unit: "m" } })).toBe(false);
  expect(withTolerances({ floor: { high: "50", low: "-50", unit: "mm" }, reading: { high: "50", low: "-50", unit: "%" } })).toBe(false);
  expect(check.area({ measurementAreaGroups: [{ name: " length " }] })).toBe(true);
});

test("a value typed in the wrong row gets a hint", () => {
  const step = TUTORIAL_STEPS[stepIndexOf("tolerance")], session = built("tolerance");
  expect(step.hint({ session })).toBeFalsy();
  const wrong = structuredClone(session);
  rangesOf(findString(wrong))[0].tolerances = { reading: { high: "50", low: "-50", unit: "%" } };
  expect(step.hint({ session: wrong })).toMatch(/Floor/);
});

test("wrong readings are replaced, never added to the budget a second time", () => {
  const step = TUTORIAL_STEPS[stepIndexOf("repeatability")], session = built();
  const wrong = structuredClone(session), [saved] = repeatabilityOf(wrong);
  saved.savedInputs.readings = saved.savedInputs.readings.slice(1);
  expect(check.repeatability(wrong)).toBe(false);
  expect(step.hint({ session: wrong })).toBeTruthy();
  const repaired = apply.repeatability(wrong);
  expect(repeatabilityOf(repaired)).toHaveLength(1);
  expect(examplePoint(repaired).components).toHaveLength(4);
  expect(check.repeatability(repaired)).toBe(true);
});

test("typing 6 over the copied 5 m point does not pass for adding one", () => {
  const shortcut = TUTORIAL_STEPS[stepIndexOf("point-shortcut")], select = TUTORIAL_STEPS[stepIndexOf("select-points")];
  const copied = built("point-shortcut");
  expect(shortcut.needs({ session: copied })).toBeFalsy();
  // Ctrl+Enter on the upper 5 m row edits the copy, and once more adds a point.
  const [original, copy] = pointsOf(copied), valued = (point, id, value) => ({ ...structuredClone(point), id,
    testPointInfo: { ...point.testPointInfo, parameter: { ...point.testPointInfo.parameter, value } } });
  const short = { ...copied, testPoints: [original, valued(copy, copy.id, "6"), valued(copy, "added", "7")] };
  expect(goalsMet(shortcut, short)).toEqual([false, true]);
  expect(shortcut.needs({ session: short })).toMatch(/last row/);
  expect(select.needs({ session: short })).toBeTruthy();

  const repaired = buildExample(short, stepIndexOf("point-shortcut"));
  expect(goalsMet(shortcut, repaired)).toEqual([true, true]);
  expect(setPoints(repaired).map(point => point.testPointInfo.parameter.value)).toEqual(["5", "6", "7"]);
  expect(setPoints(repaired)).not.toContain(examplePoint(repaired));
  expect(select.needs({ session: repaired })).toBeFalsy();
  const chosen = setPoints(repaired).map(point => point.id);
  expect(select.goals[0].done({ session: repaired, selectedPointIds: chosen })).toBe(true);
  expect(select.goals[0].done({ session: repaired, selectedPointIds: [original.id, ...chosen.slice(1)] })).toBe(false);
});

test("selecting the three new test points starts from nothing selected", () => {
  const step = TUTORIAL_STEPS[stepIndexOf("select-points")], session = built("select-points");
  const api = { deselectPoints: vi.fn() };
  step.enter({ api, stepDone: true });
  expect(api.deselectPoints).not.toHaveBeenCalled();
  step.enter({ api, stepDone: false });
  expect(api.deselectPoints).toHaveBeenCalledOnce();

  const chosen = setPoints(session).map(point => point.id), original = examplePoint(session).id;
  const hint = selectedPointIds => step.hint({ session, selectedPointIds });
  const isDone = selectedPointIds => step.goals[0].done({ session, selectedPointIds });
  expect(hint([])).toBeFalsy();
  expect(hint(chosen.slice(0, 2))).toContain("**7 m**");
  expect(hint(chosen.slice(1, 2))).toContain("**5 m** and **7 m**");
  // The original keeps its own instrument, so it must not be reassigned too.
  expect(isDone([original, ...chosen])).toBe(false);
  expect(hint([original, ...chosen])).toMatch(/leave it out/);
  expect(isDone(chosen)).toBe(true);
  expect(hint(chosen)).toBeFalsy();
});

test("undo always has a deleted test point to bring back", () => {
  const step = TUTORIAL_STEPS[stepIndexOf("undo-redo")], memo = {}, session = built();
  const api = { updateSession: vi.fn() };
  step.enter({ api, memo, session, stepDone: false });
  const [shorter] = api.updateSession.mock.calls[0];
  expect(pointsOf(shorter)).toHaveLength(pointsOf(session).length - 1);
  expect(step.goals[0].done({ session: shorter, memo })).toBe(false);
  expect(step.goals[0].done({ session, memo })).toBe(true);

  // Coming from the step before, the user's own deletion is the one to undo.
  const played = { updateSession: vi.fn() };
  step.enter({ api: played, memo: { pointCount: 4 }, session: shorter, stepDone: false });
  expect(played.updateSession).not.toHaveBeenCalled();
});

test("each tutorial session has its own name", () => {
  expect(tutorialName([])).toBe("Tutorial Session");
  expect(tutorialName([{ name: "Tutorial Session" }])).toBe("Tutorial Session 2");
  expect(isTutorialName("Tutorial Session 2")).toBe(true);
  expect(isTutorialName("Tutorial Session for the lab")).toBe(false);
});

test("the copy keeps its own ranges and the budget has the document's four sources", () => {
  const session = built();
  expect(rangesOf(findStringSet(session)).map(range => range.value)).toEqual(["5", "6", "7"]);
  expect(rangesOf(findString(session))).toHaveLength(1);
  const [tape, resolution, straightness, repeatability] = examplePoint(session).components;
  expect(tape.value_native).toBeCloseTo(0.0025, 10);
  expect(resolution.value_native).toBeCloseTo(0.001 / Math.sqrt(24), 6);
  expect(straightness).toMatchObject({ budgetSourceKind: "uut", tmdeBudgetSourceId: findString(session).id });
  expect(straightness.sourceTmdeId).toBeUndefined();
  expect(straightness.value_native).toBeCloseTo(0.01 / Math.sqrt(3), 5);
  expect(repeatability.savedInputs).toMatchObject({ count: 10, dof: 9 });
});

test("the card sits beside the highlight and stays put while it is clear", () => {
  const viewport = { width: 1600, height: 900 }, card = { width: 400, height: 400 };
  const cell = { left: 600, top: 300, right: 800, bottom: 400 };
  const first = placeCard([cell], card, viewport);
  expect(first).toEqual({ left: 814, top: 300 });
  expect(placeCard([{ ...cell, bottom: 500 }], card, viewport, first)).toEqual(first);
  expect(placeCard([{ ...cell, right: 1000 }], card, viewport, first)).not.toEqual(first);
  expect(joinRects([cell, { ...cell, top: 401, bottom: 500 }])).toHaveLength(1);
});

test("the scroll hint is never behind the card", () => {
  const viewport = { width: 1280, height: 720 }, card = { width: 400, height: 400 };
  expect(hintCentre("down", { left: 820, top: 300 }, card, viewport)).toBe(640);
  expect(hintCentre("up", { left: 560, top: 300 }, card, viewport)).toBe(640);
  expect(hintCentre("down", { left: 560, top: 300 }, card, viewport)).toBe(1120 - 840);
  expect(hintCentre("down", { left: 200, top: 300 }, card, viewport)).toBe(640 + 300);
});

test("the card leaves the highlighted table readable when there is room beside it", () => {
  const viewport = { width: 1600, height: 900 }, card = { width: 400, height: 400 };
  const table = { left: 586, top: 150, right: 1570, bottom: 580 }, cell = { left: 1010, top: 280, right: 1230, bottom: 365 };
  const position = placeCard([cell], card, viewport, null, [table]);
  expect(position.left + card.width).toBeLessThanOrEqual(table.left);
});
