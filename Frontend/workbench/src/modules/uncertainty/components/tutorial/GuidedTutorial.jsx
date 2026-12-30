import React, { Fragment, useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faArrowDown, faArrowLeft, faArrowRight, faArrowUp, faCheck, faListUl, faPlus, faWandMagicSparkles } from "@fortawesome/free-solid-svg-icons";
import SymbolButton from "../common/SymbolButton";
import { TUTORIAL_CHAPTERS, TUTORIAL_STEPS, buildExample, lengthAreaKey, stepIndexOf } from "./tutorialSteps";
import { TUTORIAL_SESSION_NAME, examplePoint, findString, isBlankSession } from "./tutorialExample";
import { clampCard, joinRects, placeCard, resolveTargets } from "./tutorialLayout";

const PROGRESS_KEY = "uncertalytics.tutorial.v1";
const HELP_BUTTON = '[data-tour="help-walkthrough"]';
// Whatever the user opens to do a step stays lit along with the step's target.
const OPEN_EDITORS = [".inline-unit-menu", ".inline-tolerance-shape-menu", ".context-menu", '[data-tour="budget-component-menu"]',
  ".repeatability-modal", ".instrument-source-settings", '[role="alertdialog"]'].join(", ");
const ICONS = { plus: faPlus, check: faCheck, up: faArrowUp, down: faArrowDown };
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

const readProgress = () => {
  try { return JSON.parse(localStorage.getItem(PROGRESS_KEY)) || {}; } catch { return {}; }
};
const saveProgress = progress => {
  try { localStorage.setItem(PROGRESS_KEY, JSON.stringify(progress)); } catch { /* Resuming is optional. */ }
};

const RichText = ({ children }) => String(children).split(/(\*\*.+?\*\*|\[\[.+?\]\]|\{\w+\})/).map((part, index) => {
  if (part.startsWith("**")) return <strong key={index}>{part.slice(2, -2)}</strong>;
  if (part.startsWith("[[")) return <kbd key={index}>{part.slice(2, -2)}</kbd>;
  const icon = /^\{\w+\}$/.test(part) && part.slice(1, -1);
  if (icon) return <span key={index} className="tutorial-inline-icon" role="img" aria-label={{ plus: "the plus button", check: "the checkmark", up: "the up arrow", down: "the down arrow" }[icon]}><FontAwesomeIcon icon={ICONS[icon]} /></span>;
  return <Fragment key={index}>{part}</Fragment>;
});

const EMPTY = { rects: [], editors: [], done: [], position: { left: 12, top: 12 }, missing: false, away: null };

/**
 * The Uncertalytics tutorial. `app` is the workspace as it is right now:
 * { sessions, session, view, viewReady, selectedPointIds } plus the actions
 * { createSession, updateSession, selectSession, editView, setWorkspace,
 *   expandArea, selectPoint, undo }.
 */
const GuidedTutorial = ({ isOpen, onClose, app }) => {
  const [screen, setScreen] = useState("welcome");
  const [index, setIndex] = useState(0);
  const [sessionId, setSessionId] = useState(() => readProgress().sessionId ?? null);
  const [completed, setCompleted] = useState(() => new Set());
  const [busy, setBusy] = useState(false);
  const [layout, setLayout] = useState(EMPTY);
  const layerRef = useRef(null), cardRef = useRef(null);
  const memo = useRef({}), dragged = useRef(null), placed = useRef(null), scrolledTo = useRef(null), hiddenTarget = useRef(null);
  const latest = useRef(null);

  const step = TUTORIAL_STEPS[index];
  const session = app.sessions.find(item => item.id === sessionId) || null;
  const onStep = isOpen && screen === "step";
  const stepDone = !step.goals || completed.has(step.id);
  // Everything after the first step belongs to the tutorial's own session.
  const needsSession = onStep && index > stepIndexOf("analysis-sessions") && !step.isIntro;
  const lostSession = needsSession && !session;
  const otherSession = needsSession && session && app.session?.id !== session.id;

  latest.current = { app, session, screen, step, index, onStep, stepDone, completed, lostSession, otherSession, busy };
  const context = useCallback(() => {
    const { app: api, session: current } = latest.current;
    return { api, session: current, view: api.view, selectedPointIds: api.selectedPointIds, memo: memo.current };
  }, []);
  const complete = useCallback(id => setCompleted(previous => previous.has(id) ? previous : new Set(previous).add(id)), []);

  // Create or repair the tutorial session so that step `target` can start.
  const prepare = useCallback((target) => {
    const { app: api, session: existing } = latest.current;
    let current = existing;
    if (!current) {
      const created = api.createSession();
      if (!created?.id) return null;
      current = { ...created, name: TUTORIAL_SESSION_NAME };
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
    if (target.workspace) api.setWorkspace(target.workspace);
  }, []);

  const goTo = useCallback((next) => {
    dragged.current = placed.current = scrolledTo.current = null;
    setLayout(previous => ({ ...previous, done: [], missing: false, away: null }));
    setIndex(next);
    setScreen("step");
  }, []);

  const jumpTo = useCallback((target) => {
    // Chapter 1 starts from an empty workspace; later chapters need the example.
    if (target >= stepIndexOf("chapter-2") || (latest.current.session && target > stepIndexOf("analysis-sessions"))) prepare(target);
    goTo(target);
  }, [goTo, prepare]);

  // Opening always lands on the welcome card, which offers to resume.
  useLayoutEffect(() => {
    if (isOpen) { setScreen("welcome"); setBusy(false); }
  }, [isOpen]);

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
  }, [onStep, step, index]);
  useEffect(() => {
    if (!onStep || !ready || !entering.current) return;
    entering.current = false;
    showWorkspace(step, latest.current.session);
    step.enter?.({ ...context(), stepDone: latest.current.stepDone });
  }, [onStep, step, ready, context, showWorkspace]);
  useEffect(() => {
    if (onStep && !step.isIntro) saveProgress({ stepId: step.id, sessionId });
  }, [onStep, step, sessionId]);

  // Step 1.1: the blank session the user creates becomes the tutorial session.
  // An imported or shared session can appear here too, and must stay untouched.
  useEffect(() => {
    if (!onStep || !step.createsSession || session) return;
    const created = app.sessions.find(item => !memo.current.knownSessions?.has(item.id) && isBlankSession(item));
    if (!created) return;
    app.updateSession({ ...created, name: TUTORIAL_SESSION_NAME });
    setSessionId(created.id);
  }, [onStep, step, session, app]);

  const measure = useCallback(() => {
    const layer = layerRef.current, card = cardRef.current;
    if (!layer || !card) return;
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
    let targets = [], done = [];
    if (now.screen === "welcome" || now.screen === "finish") targets = resolveTargets(HELP_BUTTON);
    else if (now.onStep && !now.lostSession && !now.otherSession && !now.step.isIntro && (ctx.session || now.step.createsSession)) {
      targets = resolveTargets(now.step.targets(ctx));
      done = (now.step.goals || []).map(goal => Boolean(goal.done(ctx)));
      if (now.step.goals && !now.busy && done.every(Boolean)) complete(now.step.id);
    }
    const first = targets.find(target => target.element);
    if (first && scrolledTo.current !== first.element && now.onStep) {
      const isNew = !scrolledTo.current || !document.contains(scrolledTo.current) || !first.rect;
      scrolledTo.current = first.element;
      if (isNew) reveal(first.element);
    }
    const rects = joinRects(targets.map(target => target.rect).filter(Boolean));
    const editors = now.onStep ? resolveTargets(OPEN_EDITORS).map(target => target.rect).filter(Boolean) : [];
    // Point the way when a highlight, or part of one, is scrolled out of view.
    const hidden = targets.find(target => target.element && (rects.length ? isBeyond(target, viewport) : !target.rect));
    hiddenTarget.current = hidden?.element || null;
    const box = hidden?.element.getBoundingClientRect();
    const away = box ? (box.top + box.height / 2 > viewport.height / 2 ? "down" : "up") : null;
    const size = { width: card.offsetWidth, height: card.offsetHeight };
    const position = dragged.current ? clampCard(dragged.current, size, viewport) : placeCard([...rects, ...editors], size, viewport, placed.current);
    placed.current = position;
    const next = { rects, editors, done, position, away, viewport, missing: now.onStep && !now.step.isIntro && !targets.length };
    setLayout(previous => JSON.stringify(previous) === JSON.stringify(next) ? previous : next);
  }, [complete, context]);

  // Follow the page: edits, menus, scrolling, resizing and zooming.
  useLayoutEffect(() => {
    if (!isOpen || !layerRef.current) return undefined;
    const layer = layerRef.current;
    let frame = null;
    const queue = () => { frame ??= requestAnimationFrame(() => { frame = null; measure(); }); };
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
    if (cardRef.current) sizes?.observe(cardRef.current);
    // Dragged dividers and animated panels settle without a mutation of their own.
    const settle = setInterval(queue, 400);
    window.addEventListener("resize", queue);
    window.addEventListener("scroll", queue, true);
    document.addEventListener("toggle", stayOnTop, true);
    return () => {
      if (frame !== null) cancelAnimationFrame(frame);
      clearInterval(settle); mutations.disconnect(); sizes?.disconnect();
      window.removeEventListener("resize", queue);
      window.removeEventListener("scroll", queue, true);
      document.removeEventListener("toggle", stayOnTop, true);
      layer.hidePopover?.();
    };
  }, [isOpen, measure]);
  useLayoutEffect(() => { if (isOpen) measure(); }, [isOpen, measure, screen, index, app, stepDone]);

  // Using the card must not count as clicking away from the budget menu.
  useEffect(() => {
    if (!onStep || !step.keepMenu) return undefined;
    const hold = event => { if (cardRef.current?.contains(event.target)) event.stopPropagation(); };
    const events = ["pointerdown", "mousedown"];
    events.forEach(name => window.addEventListener(name, hold, true));
    return () => events.forEach(name => window.removeEventListener(name, hold, true));
  }, [onStep, step]);

  useEffect(() => { if (isOpen) cardRef.current?.focus({ preventScroll: true }); }, [isOpen, screen, index]);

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
  const keepKeysHere = event => { if (!event.ctrlKey && !event.metaKey) event.stopPropagation(); };

  const progress = readProgress();
  const resumeIndex = stepIndexOf(progress.stepId);
  const canResume = resumeIndex > 0 && app.sessions.some(item => item.id === progress.sessionId);
  const chapterSteps = TUTORIAL_STEPS.filter(item => item.chapter === step.chapter && !item.isIntro);
  const isLast = index === TUTORIAL_STEPS.length - 1;
  const blocked = lostSession || otherSession;
  const { rects, editors, done, position, away, missing, viewport = { width: window.innerWidth, height: window.innerHeight } } = layout;
  const holes = [...rects.map(rect => ({ ...rect, pad: 5 })), ...editors.map(rect => ({ ...rect, pad: 3 }))];
  const heading = { welcome: "Tutorial", chapters: "Chapter selection", finish: "Tutorial complete" }[screen]
    || `Chapter ${step.chapter}${step.isIntro ? "" : ` · ${TUTORIAL_CHAPTERS[step.chapter - 1].title}`}`;

  return createPortal(
    <div ref={layerRef} popover="manual" className="tutorial-layer">
      <svg className="tutorial-dim" aria-hidden="true" width={viewport.width} height={viewport.height}>
        <mask id="tutorial-spotlight">
          <rect width="100%" height="100%" fill="#fff" />
          {holes.map((rect, key) => <rect key={key} x={rect.left - rect.pad} y={rect.top - rect.pad} rx="7" fill="#000"
            width={rect.right - rect.left + rect.pad * 2} height={rect.bottom - rect.top + rect.pad * 2} />)}
        </mask>
        <mask id="tutorial-editors">
          <rect width="100%" height="100%" fill="#fff" />
          {editors.map((rect, key) => <rect key={key} x={rect.left} y={rect.top} width={rect.right - rect.left} height={rect.bottom - rect.top} fill="#000" />)}
        </mask>
        <rect width="100%" height="100%" mask="url(#tutorial-spotlight)" />
        <g mask="url(#tutorial-editors)">
          {rects.map((rect, key) => <rect key={key} className={`tutorial-highlight${onStep && step.goals && stepDone ? " is-complete" : ""}`}
            x={rect.left - 5} y={rect.top - 5} width={rect.right - rect.left + 10} height={rect.bottom - rect.top + 10} rx="8" />)}
        </g>
      </svg>
      {away && onStep && <button type="button" className={`tutorial-scroll-cue is-${away}`} onClick={() => reveal(hiddenTarget.current)}>
        <FontAwesomeIcon icon={away === "down" ? faArrowDown : faArrowUp} /> Scroll {away} to {rects.length ? "see the rest" : "the highlighted area"}
      </button>}
      <section ref={cardRef} className="tutorial-card" role="dialog" tabIndex={-1} aria-modal="false" aria-label="Uncertalytics walkthrough"
        data-step={screen === "step" ? step.id : screen} style={position} onKeyDown={keepKeysHere}>
        <div className="tutorial-header" onPointerDown={startDrag} title="Drag to move">
          <span>{heading}</span>
          <SymbolButton onClick={close} title="Close walkthrough" aria-label="Close walkthrough" />
        </div>

        {screen === "welcome" && <>
          <h3>Welcome to Uncertalytics!</h3>
          <div className="tutorial-body">
            <p>In this tutorial, you will be guided through an example analysis session to learn the basics of Uncertalytics.</p>
            <p>You may leave the tutorial at any time. Revisit the tutorial later on by pressing the highlighted <strong>?</strong> button.</p>
          </div>
          {canResume && <button type="button" className="tutorial-resume" onClick={() => jumpTo(resumeIndex)}>
            <span>Resume where you left off</span><strong>{TUTORIAL_STEPS[resumeIndex].number} {TUTORIAL_STEPS[resumeIndex].title}</strong>
          </button>}
          <div className="tutorial-actions">
            <button type="button" onClick={close}>Skip Tutorial</button>
            <button type="button" onClick={() => setScreen("chapters")}>Chapter Selection</button>
            <button type="button" className="is-primary" onClick={() => goTo(0)}>Continue <FontAwesomeIcon icon={faArrowRight} /></button>
          </div>
        </>}

        {screen === "chapters" && <>
          <h3>Where would you like to start?</h3>
          <ol className="tutorial-chapters">
            {TUTORIAL_CHAPTERS.map(chapter => <li key={chapter.number}>
              <button type="button" onClick={() => jumpTo(stepIndexOf(`chapter-${chapter.number}`))}><b>{chapter.number}</b> {chapter.title}</button>
              <div>{TUTORIAL_STEPS.map((item, target) => item.chapter === chapter.number && !item.isIntro &&
                <button type="button" key={item.id} className={completed.has(item.id) ? "is-complete" : ""} onClick={() => jumpTo(target)}>{item.number} {item.title}</button>)}</div>
            </li>)}
          </ol>
          <p className="tutorial-note">Starting partway through fills in the earlier parts of the example in a separate Tutorial Session.</p>
          <div className="tutorial-actions"><button type="button" onClick={() => setScreen("welcome")}><FontAwesomeIcon icon={faArrowLeft} /> Back</button></div>
        </>}

        {screen === "finish" && <>
          <h3>You’ve finished the tutorial!</h3>
          <div className="tutorial-body">
            <p>You created instruments, built an uncertainty budget, and customized both tables.</p>
            <p>Keep the Tutorial Session to experiment with, or delete it from the <strong>ANALYSIS SESSION</strong> section. Press the highlighted <strong>?</strong> button to revisit any chapter.</p>
          </div>
          <div className="tutorial-actions">
            <button type="button" onClick={() => goTo(TUTORIAL_STEPS.length - 1)}><FontAwesomeIcon icon={faArrowLeft} /> Previous</button>
            <button type="button" onClick={() => setScreen("chapters")}>Chapter Selection</button>
            <button type="button" className="is-primary" onClick={() => { saveProgress({ sessionId }); close(); }}><FontAwesomeIcon icon={faCheck} /> Finish</button>
          </div>
        </>}

        {screen === "step" && <>
          <h3>{step.number && <span>{step.number}</span>} {step.title}</h3>
          <div className="tutorial-body">
            {step.body.map(text => <p key={text}><RichText>{text}</RichText></p>)}
            {step.list && <ul>{step.list.map(text => <li key={text}><RichText>{text}</RichText></li>)}</ul>}
            {step.after?.map(text => <p key={text}><RichText>{text}</RichText></p>)}
            {step.readings && <p className="tutorial-readings">{step.readings.map((value, key) => <code key={key}>{value}</code>)}</p>}
            {step.goals && <div className={`tutorial-goals${stepDone ? " is-complete" : ""}`}>
              <strong>{stepDone ? "Done! Press Continue when you are ready." : "To continue:"}</strong>
              {step.lead && <p><RichText>{step.lead}</RichText></p>}
              <ul>{step.goals.map((goal, key) => <li key={key} className={stepDone || done[key] ? "is-done" : ""}>
                <i aria-hidden="true">{(stepDone || done[key]) && <FontAwesomeIcon icon={faCheck} />}</i>
                <span><RichText>{goal.label}</RichText></span></li>)}</ul>
            </div>}
            {step.note && <p className="tutorial-note"><RichText>{step.note}</RichText></p>}
          </div>
          {blocked && <div className="tutorial-notice" role="status">
            {lostSession ? "This step uses the Tutorial Session, which is no longer here." : "This step uses the Tutorial Session, but another session is open."}
            <button type="button" onClick={() => jumpTo(index)}>{lostSession ? "Rebuild it" : "Go back to it"}</button>
          </div>}
          {!blocked && missing && !stepDone && index > 1 && <div className="tutorial-notice" role="status">
            Something this step builds on is missing.
            <button type="button" onClick={() => { prepare(index); showWorkspace(step, latest.current.session); }}>Fill it in</button>
          </div>}
          <span className="tutorial-status" role="status">{step.goals && stepDone ? `${step.title} complete` : ""}</span>
          {!step.isIntro && <div className="tutorial-progress" aria-label={`Step ${chapterSteps.indexOf(step) + 1} of ${chapterSteps.length}`} role="img">
            {chapterSteps.map((item, key) => <span key={item.id} className={key <= chapterSteps.indexOf(step) ? "is-reached" : ""} />)}
          </div>}
          <div className="tutorial-actions">
            <button type="button" onClick={() => index ? goTo(index - 1) : setScreen("welcome")}><FontAwesomeIcon icon={faArrowLeft} /> Previous</button>
            <button type="button" className="tutorial-chapters-button" onClick={() => setScreen("chapters")} title="Chapter selection" aria-label="Chapter selection"><FontAwesomeIcon icon={faListUl} /></button>
            {step.goals && !stepDone && <button type="button" onClick={doItForMe} disabled={busy || Boolean(blocked)}><FontAwesomeIcon icon={faWandMagicSparkles} /> Do it for me</button>}
            <button type="button" className="is-primary" disabled={!stepDone || busy || Boolean(blocked)}
              onClick={() => isLast ? setScreen("finish") : goTo(index + 1)}>Continue <FontAwesomeIcon icon={faArrowRight} /></button>
          </div>
        </>}
      </section>
    </div>,
    document.body,
  );
};

function reveal(element) {
  if (!element?.scrollIntoView) return;
  const rect = element.getBoundingClientRect();
  const calm = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  const onScreen = rect.top >= 0 && rect.bottom <= window.innerHeight && isUnclipped(element, rect);
  if (!onScreen) element.scrollIntoView({ behavior: calm ? "auto" : "smooth", block: rect.height > window.innerHeight * 0.6 ? "start" : "center", inline: "nearest" });
}
// Mostly below or above the fold, though small enough to be seen whole.
function isBeyond({ element, rect }, viewport) {
  const full = element.getBoundingClientRect();
  if (!full.height || full.height > viewport.height / 2) return false;
  return rect ? rect.bottom - rect.top < full.height / 2 : full.top > viewport.height - 4 || full.bottom < 4;
}
function isUnclipped(element, rect) {
  for (let node = element.parentElement; node && node !== document.body; node = node.parentElement) {
    if (!/(auto|scroll)/.test(getComputedStyle(node).overflowY)) continue;
    const box = node.getBoundingClientRect();
    if (rect.top < box.top - 1 || rect.bottom > box.bottom + 1) return false;
  }
  return true;
}

export default GuidedTutorial;
