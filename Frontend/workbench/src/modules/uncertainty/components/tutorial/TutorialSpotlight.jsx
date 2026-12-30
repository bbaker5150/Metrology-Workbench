import React from "react";
import * as m from "motion/react-m";
import { useMoves } from "./tutorialMotion";

const PAD = 5;
const boxOf = (rect, pad) => ({ attrX: rect.left - pad, attrY: rect.top - pad,
  width: Math.max(0, rect.right - rect.left + pad * 2), height: Math.max(0, rect.bottom - rect.top + pad * 2) });
// Keep outlines whole where a highlight reaches the edge of the window.
const inside = ({ left, top, right, bottom }, { width, height }) => ({
  left: Math.max(PAD + 2, left), top: Math.max(PAD + 2, top), right: Math.min(width - PAD - 2, right), bottom: Math.min(height - PAD - 2, bottom) });

/**
 * Dims the app except for `rects`, the highlights, and `editors`, whatever the
 * user opened to do the step. `isGliding` is on just after a step begins, while
 * the highlights travel to their new place; from then on they track the page
 * exactly, however it scrolls.
 */
const TutorialSpotlight = ({ rects, editors, viewport, isGliding, isComplete, arrival }) => {
  const moves = useMoves(), move = isGliding ? moves.glide : moves.still;
  const outlines = rects.map(rect => inside(rect, viewport));
  // A new outline closes in on its target; a changed one moves over from the last.
  const box = (rect, pad) => ({ initial: { opacity: 0, ...boxOf(rect, pad + 14) }, animate: { opacity: 1, ...boxOf(rect, pad) },
    transition: { ...move, opacity: moves.fade } });
  return <svg className="tutorial-dim" aria-hidden="true" width={viewport.width} height={viewport.height}>
    <mask id="tutorial-spotlight">
      <rect width="100%" height="100%" fill="#fff" />
      {rects.map((rect, key) => <m.rect key={key} rx="7" fill="#000" {...box(rect, PAD)} />)}
      {editors.map((rect, key) => <rect key={key} x={rect.left - 3} y={rect.top - 3} width={rect.right - rect.left + 6} height={rect.bottom - rect.top + 6} rx="7" fill="#000" />)}
    </mask>
    <mask id="tutorial-editors">
      <rect width="100%" height="100%" fill="#fff" />
      {editors.map((rect, key) => <rect key={key} x={rect.left} y={rect.top} width={rect.right - rect.left} height={rect.bottom - rect.top} fill="#000" />)}
    </mask>
    <m.rect className="tutorial-shade" width="100%" height="100%" mask="url(#tutorial-spotlight)" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={moves.fade} />
    <g mask="url(#tutorial-editors)">
      {outlines.map((rect, key) => <m.rect key={key} className={`tutorial-highlight${isComplete ? " is-complete" : ""}`} rx="8" {...box(rect, PAD)} />)}
      {moves.pulse.duration > 0 && outlines.map((rect, key) => <m.rect key={`${arrival}-${key}`} className={`tutorial-pulse${isComplete ? " is-complete" : ""}`} rx="10"
        x={rect.left - PAD} y={rect.top - PAD} width={rect.right - rect.left + PAD * 2} height={rect.bottom - rect.top + PAD * 2}
        initial={{ opacity: 0 }} animate={{ opacity: [0, 0.75, 0], strokeWidth: [3, 8, 20] }} transition={moves.pulse} />)}
    </g>
  </svg>;
};

export default TutorialSpotlight;
