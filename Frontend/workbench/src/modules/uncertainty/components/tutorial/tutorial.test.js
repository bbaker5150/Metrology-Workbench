import { TUTORIAL_CHAPTERS, TUTORIAL_STEPS, buildExample, stepIndexOf } from "./tutorialSteps";
import { apply, check, examplePoint, findString, findStringSet, pointsOf, rangesOf } from "./tutorialExample";
import { joinRects, placeCard } from "./tutorialLayout";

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
