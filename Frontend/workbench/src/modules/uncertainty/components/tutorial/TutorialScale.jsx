import React, { useEffect } from "react";
import { animate, useMotionValue } from "motion/react";
import * as m from "motion/react-m";
import { TUTORIAL_CHAPTERS, TUTORIAL_STEPS, stepIndexOf } from "./tutorialSteps";
import { useMoves } from "./tutorialMotion";

const WIDTH = 366, AXIS = 80, HEIGHT = 100, PEAK = 72;
const xOf = index => index / TUTORIAL_STEPS.length * WIDTH;
const curveAt = x => AXIS - PEAK * Math.exp(-(((x - WIDTH / 2) / (WIDTH / 6.4)) ** 2) / 2);
const CURVE = Array.from({ length: 62 }, (_, key) => key * WIDTH / 61).map((x, key) => `${key ? "L" : "M"}${x.toFixed(1)} ${curveAt(x).toFixed(1)}`).join("");
const CHAPTERS = TUTORIAL_CHAPTERS.map(({ number }) => ({ number, from: xOf(stepIndexOf(`chapter-${number}`)),
  to: number === TUTORIAL_CHAPTERS.length ? WIDTH : xOf(stepIndexOf(`chapter-${number + 1}`)) }));

/**
 * Progress through the whole tutorial, drawn as an instrument scale: a tick for
 * every step, a longer one for every chapter, and a pointer that settles on the
 * current step. Between chapters (`isTall`) a normal curve rises from the scale
 * and fills in as the tutorial goes on.
 */
const TutorialScale = ({ index, chapter, isTall, isSweeping, label }) => {
  const moves = useMoves();
  const target = xOf(index), pointer = useMotionValue(target);
  useEffect(() => {
    // A new tutorial starts like a gauge being switched on: one full sweep.
    const motion = isSweeping && moves.sweep.duration ? animate(pointer, [0, WIDTH, 0], moves.sweep) : animate(pointer, target, moves.needle);
    return () => motion.stop();
  }, [pointer, target, isSweeping, moves]);

  return <div className={`tutorial-scale${isTall ? " is-tall" : ""}${index >= TUTORIAL_STEPS.length ? " is-finished" : ""}`} role="img" aria-label={label}>
    <svg viewBox={`-5 0 ${WIDTH + 10} ${HEIGHT}`} aria-hidden="true">
      <clipPath id="tutorial-scale-reached"><m.rect x="0" y="0" height={HEIGHT} width={pointer} /></clipPath>
      {isTall && <>
        <m.path className="tutorial-scale-area" d={`${CURVE}L${WIDTH} ${AXIS}L0 ${AXIS}Z`} clipPath="url(#tutorial-scale-reached)"
          initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={moves.draw} />
        {CHAPTERS.slice(1).map(({ number, from }) => <line key={number} className="tutorial-scale-division" x1={from} x2={from} y1={curveAt(from)} y2={AXIS} />)}
        <m.path className="tutorial-scale-curve" d={CURVE} initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={moves.draw} />
      </>}
      <path className="tutorial-scale-ticks" d={TUTORIAL_STEPS.map((step, key) => `M${xOf(key).toFixed(1)} ${AXIS}v${step.isIntro ? 12 : 5}`).join("") + `M${WIDTH} ${AXIS}v12`} />
      <line className="tutorial-scale-axis" x1="0" x2={WIDTH} y1={AXIS} y2={AXIS} />
      <line className="tutorial-scale-axis is-reached" x1="0" x2={WIDTH} y1={AXIS} y2={AXIS} clipPath="url(#tutorial-scale-reached)" />
      {CHAPTERS.map(({ number, from, to }) => <text key={number} className={number === chapter ? "is-current" : ""} x={(from + to) / 2} y={HEIGHT - 3}>{number}</text>)}
      <m.path className="tutorial-scale-pointer" d={`M0 ${AXIS - 1}l-4.5 -7.5h9z`} style={{ x: pointer }} />
    </svg>
  </div>;
};

export default TutorialScale;
