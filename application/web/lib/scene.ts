"use client";

import { useEffect, useRef } from "react";

/** Draws one moment of a scene. `step` is the time since the previous drawing. Both are in seconds. */
type Draw = (seconds: number, step: number) => void;

/** Runs a scene while it is on screen. `setup` finds its elements once and returns the function that draws a moment. */
export function useScene<T extends HTMLElement>(setup: (root: T) => Draw) {
  const ref = useRef<T>(null);
  useEffect(() => {
    const root = ref.current!;
    const draw = setup(root);
    let clock = 0;
    let frame = 0;
    let last = 0;
    const tick = (now: number) => {
      // A tab that was in the background should not jump ahead.
      const step = last ? Math.min(now - last, 100) / 1_000 : 0;
      last = now;
      clock += step;
      draw(clock, step);
      frame = requestAnimationFrame(tick);
    };
    const observer = new IntersectionObserver(([entry]) => {
      cancelAnimationFrame(frame);
      last = 0;
      if (entry!.isIntersecting) frame = requestAnimationFrame(tick);
    });
    observer.observe(root);
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
    };
    // `setup` only reads the DOM, so it does not have to run again on every render.
  }, []);
  return ref;
}

/** Progress from 0 to 1 between two moments, with a soft start and end. */
export function ease(now: number, from: number, to: number) {
  const x = Math.min(1, Math.max(0, (now - from) / (to - from)));
  return x * x * (3 - 2 * x);
}
