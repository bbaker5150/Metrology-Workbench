import React, { useEffect } from "react";
import { animate, useMotionValue } from "motion/react";
import * as m from "motion/react-m";
import { TUTORIAL_CHAPTERS, TUTORIAL_STEPS, stepIndexOf } from "./tutorialSteps";
import { useMoves } from "./tutorialMotion";

const WIDTH = 366, AXIS = 10, HEIGHT = 30, BADGE = 7.5;
const xOf = index => index / TUTORIAL_STEPS.length * WIDTH;
const CHAPTERS = TUTORIAL_CHAPTERS.map(({ number }) => ({ number, from: xOf(stepIndexOf(`chapter-${number}`)),
  to: number === TUTORIAL_CHAPTERS.length ? WIDTH : xOf(stepIndexOf(`chapter-${number + 1}`)) }));
const TICKS = TUTORIAL_STEPS.map((step, key) => `M${xOf(key).toFixed(1)} ${AXIS}v${step.isIntro ? 12 : 5}`).join("") + `M${WIDTH} ${AXIS}v12`;

/**
 * Progress through the whole tutorial, drawn as a ruler: a tick for every step,
 * a longer one for every chapter, and a pointer that settles on the current
 * step. At the end the ruler lights up green and its pointer becomes a check.
 */
const TutorialScale = ({ index, chapter, label }) => {
  const moves = useMoves();
  const isFinished = index >= TUTORIAL_STEPS.length;
  const target = xOf(index), pointer = useMotionValue(target);
  useEffect(() => {
    const motion = animate(pointer, target, moves.needle);
    return () => motion.stop();
  }, [pointer, target, moves]);

  return <div className={`tutorial-scale${isFinished ? " is-finished" : ""}`} role="img" aria-label={label}>
    <svg viewBox={`-5 0 ${WIDTH + 10} ${HEIGHT}`} aria-hidden="true">
      <clipPath id="tutorial-scale-reached"><m.rect x="0" y="0" height={HEIGHT} width={pointer} /></clipPath>
      <path className="tutorial-scale-ticks" d={TICKS} />
      <line className="tutorial-scale-axis" x1="0" x2={WIDTH} y1={AXIS} y2={AXIS} />
      <line className="tutorial-scale-axis is-reached" x1="0" x2={WIDTH} y1={AXIS} y2={AXIS} clipPath="url(#tutorial-scale-reached)" />
      {CHAPTERS.map(({ number, from, to }) => <text key={number} className={number === chapter ? "is-current" : ""} x={(from + to) / 2} y={HEIGHT - 3}>{number}</text>)}
      {!isFinished && <m.path className="tutorial-scale-pointer" d={`M0 ${AXIS - 1}l-4.5 -7.5h9z`} style={{ x: pointer }} />}
      {isFinished && <>
        <clipPath id="tutorial-scale-lit"><m.rect x="-2" y="0" height={HEIGHT} initial={{ width: 0 }} animate={{ width: WIDTH + 4 }} transition={moves.draw} /></clipPath>
        <g className="tutorial-scale-lit" clipPath="url(#tutorial-scale-lit)">
          <path d={TICKS} /><line x1="0" x2={WIDTH} y1={AXIS} y2={AXIS} />
        </g>
        <g transform={`translate(${WIDTH - 3} ${AXIS})`}>
          <m.g className="tutorial-scale-badge" initial={{ scale: 0 }} animate={{ scale: 1 }} transition={moves.badge}>
            <circle r={BADGE} /><path d="M-3.3 0.2l2.3 2.3l4.3 -4.8" />
          </m.g>
        </g>
      </>}
    </svg>
  </div>;
};

export default TutorialScale;
