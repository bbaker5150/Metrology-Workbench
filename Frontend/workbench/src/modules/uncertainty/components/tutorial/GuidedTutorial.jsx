import React, { Fragment, useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faArrowDown, faArrowLeft, faArrowRight, faArrowUp, faCheck, faListUl, faPlus, faTools, faWandMagicSparkles } from "@fortawesome/free-solid-svg-icons";
import { LazyMotion, MotionConfig, domAnimation } from "motion/react";
import * as m from "motion/react-m";
import SymbolButton from "../common/SymbolButton";
import TutorialScale from "./TutorialScale";
import TutorialSpotlight from "./TutorialSpotlight";
import { useMoves } from "./tutorialMotion";
import { TUTORIAL_CHAPTERS, TUTORIAL_STEPS, buildExample, lengthAreaKey, nextToExpand, stepIndexOf } from "./tutorialSteps";
import { examplePoint, findString, isBlankSession, isTutorialName, tutorialName } from "./tutorialExample";
import { clampCard, findHidden, hintCentre, joinRects, placeCard, resolveTargets, reveal, shownElements, surroundingsOf } from "./tutorialLayout";

const PROGRESS_KEY = "uncertalytics.tutorial.v1";
const HELP_BUTTON = '[data-tour="help-walkthrough"]';
// Whatever the user opens to do a step stays lit along with the step's target.
const OPEN_EDITORS = [".inline-unit-menu", ".inline-tolerance-shape-menu", ".context-menu", '[data-tour="budget-component-menu"]',
  ".repeatability-modal", ".instrument-source-settings", '[role="alertdialog"]'].join(", ");
// Expanding something now would interrupt the user, who is in one of these.
const IN_USE = [OPEN_EDITORS, '[role="dialog"]:not(.tutorial-card)', '[role="menu"]', '[role="listbox"]'].join(", ");
const CELL_EDITORS = ".inline-tolerance-editor, .inline-range-editor.is-editing, .inline-resolution-editor, .inline-desc-fields";
// These close as soon as they lose the keyboard focus.
const FOCUSED_EDITORS = ".inline-range-editor.is-editing, .inline-resolution-editor";
const ICONS = { plus: [[faPlus], "the plus button"], add: [[faPlus, faTools], "the add instrument button"], check: [[faCheck], "the checkmark"],
  up: [[faArrowUp], "the up arrow"], down: [[faArrowDown], "the down arrow"] };
const CUES = { up: faArrowUp, down: faArrowDown, left: faArrowLeft, right: faArrowRight };
// How long after a step begins its highlights and card still travel.
const GLIDE_MS = 900;
// How long arriving at a step takes to settle, and the wait before expanding
// something, so that it never fights a click or a scroll still going on.
const ARRIVE_MS = 1500, EXPAND_MS = 120, SCROLL_MS = 300;
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

const readProgress = () => {
  try { return JSON.parse(localStorage.getItem(PROGRESS_KEY)) || {}; } catch { return {}; }
};
const saveProgress = progress => {
  try { localStorage.setItem(PROGRESS_KEY, JSON.stringify(progress)); } catch { /* Resuming is optional. */ }
};
// The sessions the tutorial itself has made in this browser, oldest first.
const runIds = progress => [...new Set([...(progress.runs || []), progress.sessionId])].filter(id => id != null);
const inWords = names => names.map((name, key) => <Fragment key={name}>{key ? (key === names.length - 1 ? " and " : ", ") : ""}<strong>{name}</strong></Fragment>);

const RichText = ({ children }) => String(children).split(/(\*\*.+?\*\*|\[\[.+?\]\]|\{\w+\})/).map((part, index) => {
  if (part.startsWith("**")) return <strong key={index}>{part.slice(2, -2)}</strong>;
  if (part.startsWith("[[")) return <kbd key={index}>{part.slice(2, -2)}</kbd>;
  const [icons, label] = /^\{\w+\}$/.test(part) ? ICONS[part.slice(1, -1)] : [];
  if (icons) return <span key={index} className="tutorial-inline-icon" role="img" aria-label={label}>{icons.map(icon => <FontAwesomeIcon key={icon.iconName} icon={icon} />)}</span>;
  return <Fragment key={index}>{part}</Fragment>;
});

// Which of the readings to type in are already in the open calculator.
const enteredReadings = (readings) => {
  const entered = Array.from(document.querySelectorAll(".repeatability-modal .repeatability-reading > span"), node => Number(node.lastChild.textContent));
  return readings.map(value => {
    const match = entered.indexOf(Number(value));
    return match >= 0 && Boolean(entered.splice(match, 1).length);
  });
};

const Goal = ({ isDone, children }) => {
  const moves = useMoves();
  return <li className={isDone ? "is-done" : ""}>
    <m.i aria-hidden="true" initial={false} animate={{ scale: isDone ? [0.6, 1] : 1 }} transition={moves.pop}>
      <svg viewBox="0 0 16 16"><m.path d="M4.4 8.4l2.5 2.5l4.8 -5.4" initial={false} animate={{ pathLength: isDone ? 1 : 0, opacity: isDone ? 1 : 0 }} transition={moves.fade} /></svg>
    </m.i>
    <span>{children}</span>
  </li>;
};

// A chapter's number inside a ring that closes as its steps are completed.
const ChapterRing = ({ number, share }) => {
  const moves = useMoves();
  return <span className={`tutorial-chapter-ring${share === 1 ? " is-complete" : ""}`} aria-hidden="true">
    <svg viewBox="0 0 28 28"><circle cx="14" cy="14" r="12" />
      {share > 0 && <m.circle cx="14" cy="14" r="12" initial={{ pathLength: 0 }} animate={{ pathLength: share }} transition={moves.draw} />}</svg>
    {number}
  </span>;
};

const EMPTY = { rects: [], editors: [], done: [], entered: [], hint: null, position: null, missing: null, away: null };

/**
 * The Uncertalytics tutorial. `app` is the workspace as it is right now:
 * { sessions, session, view, viewReady, selectedPointIds } plus the actions
 * { createSession, updateSession, selectSession, deleteSession, editView,
 *   setWorkspace, expandArea, selectPoint, deselectPoints, undo }.
 *
 * A run plays in one session of its own. Resume goes on in the last run's
 * session; every other way in starts a new run, which gets a new session.
 */
const GuidedTutorial = ({ isOpen, onClose, app }) => {
  const [screen, setScreen] = useState("welcome");
  const [index, setIndex] = useState(0);
  // Each arrival at a step, and the last one whose workspace has been set up.
  const [visit, setVisit] = useState(0);
  const [enteredVisit, setEnteredVisit] = useState(null);
  const [sessionId, setSessionId] = useState(() => readProgress().sessionId ?? null);
  const [completed, setCompleted] = useState(() => new Set());
  const [busy, setBusy] = useState(false);
  const [layout, setLayout] = useState(EMPTY);
  const layerRef = useRef(null), cardRef = useRef(null), contentRef = useRef(null);
  const moves = useMoves(), glide = useRef({ to: null, until: 0 });
  const memo = useRef({}), dragged = useRef(null), placed = useRef(null), scrolledTo = useRef(null), hiddenTarget = useRef(null);
  const chaptersFrom = useRef("welcome"), direction = useRef(1);
  // The step a new run will start at, and the screen that asked for it.
  const fresh = useRef({ target: 0, from: "welcome" });
  const arrivedAt = useRef(0), scrolledAt = useRef(0), expanding = useRef(null);
  const latest = useRef(null);

  const step = TUTORIAL_STEPS[index];
  const session = app.sessions.find(item => item.id === sessionId) || null;
  const onStep = isOpen && screen === "step";
  const stepDone = !step.goals || completed.has(step.id);
  // Everything after the first step belongs to the tutorial's own session.
  const needsSession = onStep && index > stepIndexOf("analysis-sessions") && !step.isIntro;
  const lostSession = needsSession && !session;
  const otherSession = needsSession && session && app.session?.id !== session.id;

  latest.current = { app, isOpen, session, screen, step, index, onStep, stepDone, completed, lostSession, otherSession, busy, isEntered: step.createsSession || enteredVisit === visit };
  const context = useCallback(() => {
    const { app: api, session: current } = latest.current;
    return { api, session: current, view: api.view, selectedPointIds: api.selectedPointIds, memo: memo.current };
  }, []);
  const complete = useCallback(id => setCompleted(previous => previous.has(id) ? previous : new Set(previous).add(id)), []);

  // Create or repair the tutorial session so that step `target` can start.
  const prepare = useCallback((target, existing = latest.current.session, deleted = []) => {
    const { app: api } = latest.current;
    let current = existing;
    if (!current) {
      const created = api.createSession();
      if (!created?.id) return null;
      current = { ...created, name: tutorialName(api.sessions.filter(item => !deleted.includes(item.id))) };
      setSessionId(created.id);
    }
    const built = buildExample(current, target);
    if (built !== existing) api.updateSession(built);
    if (api.session?.id !== built.id) api.selectSession(built.id);
    return built;
  }, []);

  const showWorkspace = useCallback((target, current) => {
    const api = latest.current.app;
    if (target.expandArea) api.expandArea(lengthAreaKey);
    const point = target.workspace === "budget" && examplePoint(current);
    if (point) api.selectPoint(point, findString(current)?.id);
    // Lessons that work in the instrument tables need room for them.
    if (target.workspace) api.setWorkspace(target.workspace, target.isRoomy ? Math.min(900, window.innerWidth * 0.6) : undefined);
  }, []);

  const goTo = useCallback((next) => {
    dragged.current = placed.current = scrolledTo.current = null;
    direction.current = latest.current.screen !== "finish" && next >= latest.current.index ? 1 : -1;
    setLayout(previous => ({ ...previous, done: [], hint: null, entered: [], missing: null, away: null }));
    setIndex(next);
    setVisit(count => count + 1);
    setScreen("step");
  }, []);

  const jumpTo = useCallback((target) => {
    // Step 1.1 is where the user creates the session; every later step needs it.
    if (target > stepIndexOf("analysis-sessions")) prepare(target);
    goTo(target);
  }, [goTo, prepare]);

  // A new run takes nothing over from the last one. The last one can still be
  // resumed until this run has a session of its own.
  const begin = (target, deleted) => {
    memo.current = {};
    setSessionId(null);
    setCompleted(new Set());
    if (target > stepIndexOf("analysis-sessions")) prepare(target, null, deleted);
    goTo(target);
  };
  // Sessions of earlier runs, unless the user has renamed or deleted them.
  const progress = isOpen ? readProgress() : {};
  const earlierRuns = runIds(progress).map(id => app.sessions.find(item => item.id === id)).filter(item => item && isTutorialName(item.name));
  const startFresh = (target) => {
    if (!earlierRuns.length) { begin(target); return; }
    fresh.current = { target, from: screen };
    direction.current = 1;
    setScreen("fresh");
  };
  const deleteAndBegin = async () => {
    setBusy(true);
    try {
      const deleted = [];
      for (const { id } of earlierRuns) if (await app.deleteSession(id)) deleted.push(id);
      if (latest.current.isOpen && latest.current.screen === "fresh") begin(fresh.current.target, deleted);
    } finally { setBusy(false); }
  };
  const finish = () => {
    dragged.current = placed.current = null; direction.current = 1;
    // Nothing is left to resume.
    saveProgress({ ...readProgress(), stepId: undefined });
    setScreen("finish");
  };
  const showChapters = () => { chaptersFrom.current = screen; setScreen("chapters"); };
  // Within a run the list moves around in it, except back to where it began.
  const isMidRun = chaptersFrom.current === "step" && Boolean(session);
  const pickStep = (target) => {
    if (chaptersFrom.current === "step" && (!session || target > stepIndexOf("analysis-sessions"))) jumpTo(target);
    else startFresh(target);
  };

  // Opening always lands on the welcome card, which offers to resume.
  useLayoutEffect(() => {
    if (!isOpen) return;
    setScreen("welcome"); setBusy(false); setLayout(EMPTY); glide.current = { to: null, until: 0 };
    // A run closed before it had a session leaves the one before it to resume.
    setSessionId(readProgress().sessionId ?? null);
  }, [isOpen]);
  // A tutorial session the user has since renamed is theirs now: leave it alone.
  useEffect(() => {
    if (isOpen && screen === "welcome" && session && !isTutorialName(session.name)) setSessionId(null);
  }, [isOpen, screen, session]);

  // Lets the workspace style itself for a step. The stylesheet must not look
  // for the card with body:has(): that restyles the app on every DOM change.
  useLayoutEffect(() => {
    if (!onStep) return undefined;
    document.body.dataset.tutorialStep = step.id;
    return () => { delete document.body.dataset.tutorialStep; };
  }, [onStep, step]);

  // Entering a step: bring its part of the workspace into view. A session that
  // was just opened first restores its own saved view, so wait for that.
  const ready = Boolean(session) && app.session?.id === session.id && app.viewReady;
  const entering = useRef(false);
  useEffect(() => {
    if (!onStep) return;
    const { app: api, session: current } = latest.current;
    if (step.createsSession) memo.current.knownSessions = new Set(api.sessions.map(item => item.id));
    if (current && index > stepIndexOf("analysis-sessions") && api.session?.id !== current.id) api.selectSession(current.id);
    entering.current = true;
  }, [onStep, step, index, visit]);
  useEffect(() => {
    if (!onStep || !ready || !entering.current) return;
    entering.current = false;
    showWorkspace(step, latest.current.session);
    step.enter?.({ ...context(), stepDone: latest.current.stepDone });
    arrivedAt.current = performance.now();
    setEnteredVisit(visit);
  }, [onStep, step, visit, ready, context, showWorkspace]);
  useEffect(() => {
    if (!onStep || sessionId === null) return;
    const lesson = step.isIntro ? TUTORIAL_STEPS[index + 1] : step;
    saveProgress({ stepId: lesson.id, sessionId, runs: runIds({ runs: runIds(readProgress()), sessionId }) });
  }, [onStep, step, index, sessionId]);

  // Step 1.1: the blank session the user creates becomes the tutorial session.
  // An imported or shared session can appear here too, and must stay untouched;
  // the one just created is also the one on screen.
  useEffect(() => {
    if (!onStep || !step.createsSession || session) return;
    const created = app.sessions.find(item => !memo.current.knownSessions?.has(item.id) && item.id === app.session?.id && isBlankSession(item));
    if (!created) return;
    app.updateSession({ ...created, name: tutorialName(app.sessions) });
    setSessionId(created.id);
  }, [onStep, step, session, app]);

  // What the step works in but is collapsed right now: always expanded when
  // arriving, and again if it collapses before the step is done.
  const findCollapsed = useCallback(() => {
    const now = latest.current, isArriving = performance.now() - arrivedAt.current < ARRIVE_MS;
    if (!now.onStep || !now.isEntered || now.busy || now.lostSession || now.otherSession || (now.stepDone && !isArriving)) return null;
    const control = nextToExpand(now.step, context());
    if (!control || shownElements(IN_USE).length || performance.now() - scrolledAt.current < SCROLL_MS) return { control, isWaiting: true };
    const focused = document.activeElement, isInCard = cardRef.current?.contains(focused);
    return { control, isWaiting: !isArriving && !isInCard && (focused?.matches("input, textarea, select") || shownElements(CELL_EDITORS).length > 0) };
  }, [context]);
  const expandNext = useCallback(() => {
    expanding.current ??= setTimeout(() => {
      expanding.current = null;
      const { control, isWaiting } = findCollapsed() || {};
      if (!control || isWaiting) return;
      control.click();
      // Bring what it reveals into view, like the step's first highlight.
      scrolledTo.current = null;
      // An opened editor selects its first value. Unless it needs the focus to
      // stay open, keep the next key press from replacing that value.
      setTimeout(() => { if (!document.activeElement?.closest(FOCUSED_EDITORS)) cardRef.current?.focus({ preventScroll: true }); });
    }, EXPAND_MS);
  }, [findCollapsed]);
  useEffect(() => () => clearTimeout(expanding.current), []);

  const measure = useCallback(() => {
    const layer = layerRef.current, content = contentRef.current;
    if (!layer || !content) return;
    // Rectangles already include the app's zoom; cancel only the inherited zoom
    // on this portal so the spotlight's coordinates stay exact.
    let zoom = 1;
    for (let node = layer.parentElement; node; node = node.parentElement) {
      const value = getComputedStyle(node).zoom || "1";
      zoom *= (parseFloat(value) || 1) / (value.endsWith("%") ? 100 : 1);
    }
    layer.style.zoom = String(1 / zoom);

    const now = latest.current, ctx = context();
    const viewport = { width: window.innerWidth, height: window.innerHeight };
    let targets = [], done = [], hint = null;
    const collapsed = findCollapsed();
    if (collapsed && !collapsed.isWaiting) expandNext();
    if (now.screen === "welcome" || now.screen === "finish") targets = resolveTargets(HELP_BUTTON);
    else if (now.onStep && !now.lostSession && !now.otherSession && !now.step.isIntro && (ctx.session || now.step.createsSession)) {
      targets = resolveTargets(now.step.targets(ctx));
      // Until then the workspace is as the step before left it, which could
      // look like this step's work already done.
      if (now.isEntered) {
        done = (now.step.goals || []).map(goal => Boolean(goal.done(ctx)));
        if (now.step.goals && !now.busy && done.every(Boolean)) complete(now.step.id);
        else if (performance.now() - arrivedAt.current > GLIDE_MS) hint = now.step.hint?.(ctx) || null;
      }
    }
    const first = targets.find(target => target.element);
    if (first && scrolledTo.current !== first.element && now.onStep) {
      const isNew = !scrolledTo.current || !document.contains(scrolledTo.current) || !first.rect;
      scrolledTo.current = first.element;
      if (isNew && now.step.panel) reveal(document.querySelector(now.step.panel), "start");
      else if (isNew) reveal(first.element, undefined, targets.map(target => target.element).filter(Boolean));
    }
    const rects = joinRects(targets.map(target => target.rect).filter(Boolean));
    const editors = now.onStep ? resolveTargets(OPEN_EDITORS).map(target => target.rect).filter(Boolean) : [];
    // Point the way when a highlight, or part of one, is scrolled out of view.
    const isEnough = rects.length && (now.step.isAnyTarget || (done.length && done.every(Boolean)));
    const hidden = now.onStep && !isEnough ? findHidden(targets, viewport) : null;
    hiddenTarget.current = hidden?.element || null;
    // The card's own height may still be on its way to that of its content.
    const size = { width: content.offsetWidth + 2, height: content.offsetHeight + 2 };
    const position = dragged.current ? clampCard(dragged.current, size, viewport) : placeCard([...rects, ...editors], size, viewport, placed.current, surroundingsOf(targets, now.onStep && now.step.panel));
    const isFirst = !glide.current.to, stop = `${now.screen} ${now.step.id}`;
    if (glide.current.to !== stop) glide.current = { to: stop, until: isFirst ? 0 : performance.now() + GLIDE_MS };
    const isGliding = performance.now() < glide.current.until;
    // The card always travels to a new spot, unless it is being dragged there.
    const isCarried = isFirst || Boolean(dragged.current);
    placed.current = position;
    const entered = now.onStep && now.step.readings ? enteredReadings(now.step.readings) : [];
    const text = content.querySelector(".tutorial-body, .tutorial-chapters");
    const hasMore = Boolean(text) && text.scrollHeight - text.clientHeight - text.scrollTop > 4;
    // What an earlier step made can be changed or deleted again.
    const lack = now.onStep && now.isEntered && targets.length > 0 && now.step.needs?.(ctx);
    const missing = lack || (now.onStep && !now.step.isIntro && !targets.length && !collapsed?.control && "Something this step builds on is missing.") || null;
    const next = { hasMore, rects, editors, done, hint, entered, position, size, isGliding, isCarried, away: hidden?.away || null, viewport, missing };
    setLayout(previous => JSON.stringify(previous) === JSON.stringify(next) ? previous : next);
  }, [complete, context, expandNext, findCollapsed]);

  // Follow the page: edits, menus, scrolling, resizing and zooming.
  useLayoutEffect(() => {
    if (!isOpen || !layerRef.current) return undefined;
    const layer = layerRef.current;
    let frame = null;
    const queue = () => { frame ??= requestAnimationFrame(() => { frame = null; measure(); }); };
    const scrolled = () => { scrolledAt.current = performance.now(); queue(); };
    // Menus use the browser's top layer; re-raise the card above a new one.
    const stayOnTop = event => {
      if (event.target === layer || event.newState !== "open") return;
      layer.hidePopover?.(); layer.showPopover?.();
    };
    layer.showPopover?.();
    measure();
    const mutations = new MutationObserver(records => { if (records.some(record => !layer.contains(record.target))) queue(); });
    mutations.observe(document.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ["style", "class", "hidden", "open"] });
    const sizes = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(queue);
    if (contentRef.current) sizes?.observe(contentRef.current);
    // Dragged dividers and animated panels settle without a mutation of their own.
    const settle = setInterval(queue, 400);
    window.addEventListener("resize", queue);
    window.addEventListener("scroll", scrolled, true);
    document.addEventListener("toggle", stayOnTop, true);
    return () => {
      if (frame !== null) cancelAnimationFrame(frame);
      clearInterval(settle); mutations.disconnect(); sizes?.disconnect();
      window.removeEventListener("resize", queue);
      window.removeEventListener("scroll", scrolled, true);
      document.removeEventListener("toggle", stayOnTop, true);
      layer.hidePopover?.();
    };
  }, [isOpen, measure]);
  useLayoutEffect(() => { if (isOpen) measure(); }, [isOpen, measure, screen, index, enteredVisit, app, stepDone]);

  useEffect(() => { if (isOpen) cardRef.current?.focus({ preventScroll: true }); }, [isOpen, screen, index]);
  // In a short window the chapter list opens at the step it was opened from.
  useEffect(() => { if (screen === "chapters") reveal(contentRef.current?.querySelector('[aria-current="step"]')); }, [screen]);

  if (!isOpen) return null;

  const close = () => onClose();
  const doItForMe = async () => {
    setBusy(true);
    try {
      // An open editor saves what it holds when it loses focus; let it finish
      // before filling in the step.
      document.activeElement?.blur?.();
      await pause(80);
      const current = latest.current.session;
      if (step.createsSession) {
        if (!current) prepare(0);
      } else if (current) {
        let next = buildExample(current, index);
        if (step.apply) next = step.apply(next);
        if (next !== current) latest.current.app.updateSession(next);
        await step.run?.(context());
        if (step.rebuild) {
          await pause(150);
          const after = latest.current.session, repaired = buildExample(after, index);
          if (repaired !== after) latest.current.app.updateSession(repaired);
        }
      }
      complete(step.id);
      // What it changed may have moved out of view.
      if (!step.panel) scrolledTo.current = null;
    } finally { setBusy(false); }
  };
  const startDrag = (event) => {
    if (event.button !== 0 || event.target.closest("button")) return;
    event.preventDefault();
    const from = { x: event.clientX - layout.position.left, y: event.clientY - layout.position.top };
    const move = next => { dragged.current = { left: next.clientX - from.x, top: next.clientY - from.y }; measure(); };
    const stop = () => { window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", stop); };
    window.addEventListener("pointermove", move); window.addEventListener("pointerup", stop);
  };
  // Reading or moving the card is not clicking away from an open editor or menu.
  // Turning to another step is, unless that step goes on in the same place.
  const keepsOpen = { "data-keeps-editors-open": "" };
  const turnsTo = next => next?.opens || next?.usesMenu ? keepsOpen : {};
  const holdFocus = event => {
    if (!event.target.closest("button") && document.activeElement?.closest(FOCUSED_EDITORS)) event.preventDefault();
  };
  const keepKeysHere = event => { if (!event.ctrlKey && !event.metaKey) event.stopPropagation(); };

  const resumeIndex = stepIndexOf(progress.stepId);
  const canResume = resumeIndex > 0 && Boolean(session);
  const chapterSteps = TUTORIAL_STEPS.filter(item => item.chapter === step.chapter && !item.isIntro);
  const isLast = index === TUTORIAL_STEPS.length - 1;
  const blocked = lostSession || otherSession;
  const { rects, editors, done, hint, entered, position, size, isGliding, isCarried, away, missing, viewport = { width: window.innerWidth, height: window.innerHeight } } = layout;
  const isUnlocked = onStep && Boolean(step.goals) && stepDone;
  const travel = isCarried === false ? moves.glide : moves.still;
  // Each screen slides in from the side it was turned to.
  const turning = { className: "tutorial-page", initial: { opacity: 0, x: 18 * direction.current }, animate: { opacity: 1, x: 0 }, transition: { ...moves.glide, opacity: moves.fade } };
  const heading = { welcome: "Tutorial", chapters: "Chapter selection", fresh: "Start fresh", finish: "Tutorial complete" }[screen]
    || `Chapter ${step.chapter}${step.isIntro ? "" : ` · ${TUTORIAL_CHAPTERS[step.chapter - 1].title}`}`;

  return createPortal(
    <LazyMotion features={domAnimation} strict><MotionConfig reducedMotion="user"><div ref={layerRef} popover="manual" className="tutorial-layer">
      <TutorialSpotlight {...{ rects, editors, viewport, isGliding }} isComplete={isUnlocked} arrival={`${screen} ${index} ${isUnlocked}`} />
      {away && onStep && <button type="button" className={`tutorial-scroll-cue is-${away}`}
        style={/up|down/.test(away) ? { left: hintCentre(away, position, size, viewport) } : undefined} onClick={() => reveal(hiddenTarget.current)}>
        <FontAwesomeIcon icon={CUES[away]} /> Scroll {away} to {rects.length ? "see the rest" : "the highlighted area"}
      </button>}
      <m.section ref={cardRef} className="tutorial-card" role="dialog" tabIndex={-1} aria-modal="false" aria-label="Uncertalytics walkthrough"
        data-step={screen === "step" ? step.id : screen} onKeyDown={keepKeysHere} onMouseDown={holdFocus} initial={{ opacity: 0, scale: 0.96, height: 0 }}
        animate={{ opacity: 1, scale: 1, x: Math.round(position?.left ?? 12), y: Math.round(position?.top ?? 12), height: size?.height ?? 0 }}
        transition={{ ...travel, opacity: moves.fade, scale: moves.glide }}>
      <div ref={contentRef} className={`tutorial-card-content${layout.hasMore ? " has-more" : ""}`}>
        <div className="tutorial-header" {...keepsOpen} onPointerDown={startDrag} title="Drag to move">
          <span>{heading}</span>
          <SymbolButton onClick={close} title="Close walkthrough" aria-label="Close walkthrough" />
        </div>
        {screen !== "chapters" && <TutorialScale index={{ welcome: canResume ? resumeIndex : 0, fresh: fresh.current.target, finish: TUTORIAL_STEPS.length }[screen] ?? index}
          chapter={screen === "step" ? step.chapter : null}
          label={screen === "step" && !step.isIntro ? `Step ${chapterSteps.indexOf(step) + 1} of ${chapterSteps.length}` : "Tutorial progress"} />}

        {screen === "welcome" && <m.div key="welcome" {...turning}>
          <h3>Welcome to Uncertalytics!</h3>
          <div className="tutorial-body">
            <p>In this tutorial, you will be guided through an example analysis session to learn the basics of Uncertalytics.</p>
            <p>You may leave the tutorial at any time. Revisit the tutorial later on by pressing the highlighted <strong>?</strong> button.</p>
          </div>
          {canResume && <div className="tutorial-choices">
            <button type="button" className="is-resume" onClick={() => jumpTo(resumeIndex)}>
              <span>Resume</span><strong>{TUTORIAL_STEPS[resumeIndex].number} {TUTORIAL_STEPS[resumeIndex].title}</strong><small>in {session.name}</small>
            </button>
            <button type="button" onClick={() => startFresh(0)}>
              <span>Start fresh</span><strong>From the beginning</strong><small>in a new session</small>
            </button>
          </div>}
          {!canResume && earlierRuns.length > 0 && <p className="tutorial-note">Starting fresh uses a new session. Your last run stays in {inWords([earlierRuns.at(-1).name])}.</p>}
          <div className="tutorial-actions">
            <button type="button" onClick={close}>Skip Tutorial</button>
            <button type="button" onClick={showChapters}>Chapter Selection</button>
            {!canResume && <button type="button" className="is-primary" onClick={() => startFresh(0)}>{earlierRuns.length ? "Start Fresh" : "Continue"} <FontAwesomeIcon icon={faArrowRight} /></button>}
          </div>
        </m.div>}

        {screen === "fresh" && <m.div key="fresh" {...turning}>
          <h3>Start in a new session</h3>
          <div className="tutorial-body">
            <p>{fresh.current.target > stepIndexOf("analysis-sessions")
              ? "You will work in a new session, with only the earlier parts of the example filled in." : "You will work in a new session, with nothing filled in yet."}</p>
            <p>You still have {inWords(earlierRuns.map(item => item.name))} from before. Keep {earlierRuns.length > 1 ? "them" : "it"}, or delete {earlierRuns.length > 1 ? "them" : "it"} along with anything you changed there?</p>
          </div>
          <div className="tutorial-actions">
            <button type="button" onClick={() => { direction.current = -1; setScreen(fresh.current.from); }} disabled={busy}><FontAwesomeIcon icon={faArrowLeft} /> Back</button>
            <button type="button" className="is-pushed" onClick={deleteAndBegin} disabled={busy}>Delete and Start</button>
            <button type="button" className="is-primary" onClick={() => begin(fresh.current.target)} disabled={busy}>Keep and Start <FontAwesomeIcon icon={faArrowRight} /></button>
          </div>
        </m.div>}

        {screen === "chapters" && <m.div key="chapters" {...turning}>
          <h3>Where would you like to start?</h3>
          <ol className="tutorial-chapters">
            {TUTORIAL_CHAPTERS.map(chapter => {
              const lessons = TUTORIAL_STEPS.filter(item => item.chapter === chapter.number && !item.isIntro);
              const count = lessons.filter(item => completed.has(item.id)).length, practice = lessons.filter(item => item.goals).length;
              return <li key={chapter.number}>
                <button type="button" onClick={() => pickStep(stepIndexOf(`chapter-${chapter.number}`))}>
                  <ChapterRing number={chapter.number} share={count / practice} /> {chapter.title}</button>
                <div>{lessons.map(item => <button type="button" key={item.id} className={completed.has(item.id) ? "is-complete" : ""}
                  aria-current={item === step && chaptersFrom.current === "step" ? "step" : undefined} onClick={() => pickStep(stepIndexOf(item.id))}>{item.number} {item.title}</button>)}</div>
              </li>;
            })}
          </ol>
          <p className="tutorial-note">{isMidRun ? <>Steps open in <strong>{session.name}</strong>, where you are now. Site Overview and step 1.1 start fresh in a new session.</>
            : "Picking a step starts fresh in a new session, with the earlier parts of the example filled in."}</p>
          <div className="tutorial-actions"><button type="button" onClick={() => setScreen(chaptersFrom.current)}><FontAwesomeIcon icon={faArrowLeft} /> Back</button></div>
        </m.div>}

        {screen === "finish" && <m.div key="finish" {...turning}>
          <h3>You’ve finished the tutorial!</h3>
          <div className="tutorial-body">
            <p>You created instruments, built an uncertainty budget, and customized both tables.</p>
            <p>Keep the Tutorial Session to experiment with, or delete it from the <strong>ANALYSIS SESSION</strong> section. Press the highlighted <strong>?</strong> button to go through any chapter again, in a new session.</p>
          </div>
          <div className="tutorial-actions">
            <button type="button" onClick={() => goTo(TUTORIAL_STEPS.length - 1)}><FontAwesomeIcon icon={faArrowLeft} /> Previous</button>
            <button type="button" onClick={showChapters}>Chapter Selection</button>
            <button type="button" className="is-primary" onClick={close}><FontAwesomeIcon icon={faCheck} /> Finish</button>
          </div>
        </m.div>}

        {screen === "step" && <>
          <m.div key={step.id} {...turning} {...keepsOpen}>
          <h3>{step.number && <span>{step.number}</span>} {step.title}</h3>
          <div className="tutorial-body">
            {step.body.map(text => <p key={text}><RichText>{text}</RichText></p>)}
            {step.list && <ul>{step.list.map(text => <li key={text}><RichText>{text}</RichText></li>)}</ul>}
            {step.after?.map(text => <p key={text}><RichText>{text}</RichText></p>)}
            {step.readings && <p className="tutorial-readings">{step.readings.map((value, key) => <code key={key} className={entered[key] ? "is-entered" : ""}>{value}</code>)}</p>}
            {step.goals && <div className={`tutorial-goals${stepDone ? " is-complete" : ""}`}>
              <strong>{stepDone ? "Done! Press Continue when you are ready." : "To continue:"}</strong>
              {step.lead && <p><RichText>{step.lead}</RichText></p>}
              <ul>{step.goals.map((goal, key) => <Goal key={key} isDone={stepDone || Boolean(done[key])}><RichText>{goal.label}</RichText></Goal>)}</ul>
              {hint && !stepDone && <p className="tutorial-hint" role="status"><RichText>{hint}</RichText></p>}
            </div>}
            {step.note && <p className="tutorial-note"><RichText>{step.note}</RichText></p>}
          </div>
          {blocked && <div className="tutorial-notice" role="status">
            {lostSession ? "This step uses the Tutorial Session, which is no longer here." : "This step uses the Tutorial Session, but another session is open."}
            <button type="button" onClick={() => jumpTo(index)}>{lostSession ? "Rebuild it" : "Go back to it"}</button>
          </div>}
          {!blocked && missing && !stepDone && index > 1 && <div className="tutorial-notice" role="status">
            <span><RichText>{missing}</RichText></span> <button type="button" onClick={() => { prepare(index); showWorkspace(step, latest.current.session); }}>Put it back</button>
          </div>}
          <span className="tutorial-status" role="status">{step.goals && stepDone ? `${step.title} complete` : ""}</span>
          </m.div>
          <div className="tutorial-actions">
            <button type="button" {...turnsTo(TUTORIAL_STEPS[index - 1])} onClick={() => index ? goTo(index - 1) : setScreen("welcome")}><FontAwesomeIcon icon={faArrowLeft} /> Previous</button>
            <button type="button" className="tutorial-chapters-button" onClick={showChapters} title="Chapter selection" aria-label="Chapter selection"><FontAwesomeIcon icon={faListUl} /></button>
            {step.goals && !stepDone && <button type="button" onClick={doItForMe} disabled={busy || Boolean(blocked)}><FontAwesomeIcon icon={faWandMagicSparkles} /> Do it for me</button>}
            <m.button type="button" className="is-primary" disabled={!stepDone || busy || Boolean(blocked)} initial={false}
              animate={{ scale: isUnlocked ? [1, 1.09, 1] : 1 }} transition={moves.settle} {...turnsTo(TUTORIAL_STEPS[index + 1])}
              onClick={() => isLast ? finish() : goTo(index + 1)}>Continue <FontAwesomeIcon icon={faArrowRight} /></m.button>
          </div>
        </>}
      </div>
      </m.section>
    </div></MotionConfig></LazyMotion>,
    document.body,
  );
};

export default GuidedTutorial;
