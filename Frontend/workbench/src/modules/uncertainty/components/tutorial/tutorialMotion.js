// How things move in the tutorial, in one place. Every movement here is short
// and settles by itself; with "reduce motion" on, everything simply appears.
import { useReducedMotion } from "motion/react";

const STILL = { duration: 0 };
const MOVES = {
  still: STILL,
  // The spotlight and the card travelling to the next part of the app.
  glide: { type: "spring", stiffness: 210, damping: 27 },
  // The pointer on the scale swings a little past its mark, like a gauge.
  needle: { type: "spring", stiffness: 90, damping: 11 },
  pop: { type: "spring", stiffness: 520, damping: 22 },
  settle: { duration: 0.45, ease: "easeInOut" },
  fade: { duration: 0.28, ease: "easeOut" },
  draw: { duration: 0.9, ease: "easeInOut" },
  pulse: { duration: 1.1, delay: 0.35, ease: "easeOut", repeat: 1 },
  // The check at the end of the ruler, once the green has reached it.
  badge: { type: "spring", stiffness: 420, damping: 16, delay: 0.8 },
};
const REDUCED = Object.fromEntries(Object.keys(MOVES).map(name => [name, STILL]));

export const useMoves = () => useReducedMotion() ? REDUCED : MOVES;
