"use client";

import { useEffect, useRef, useSyncExternalStore } from "react";

/** One switch for every looping scene. It starts off when the device asks for less motion, and the person can change it. */
const KEY = "vaultix-motion";
const listeners = new Set<() => void>();
let chosen: boolean | null = null;

function moving() {
  if (chosen === null) {
    let saved: string | null = null;
    try {
      saved = localStorage.getItem(KEY);
    } catch {
      // Storage can be blocked. The choice then lasts until the page is closed.
    }
    chosen = saved ? saved === "on" : !matchMedia("(prefers-reduced-motion: reduce)").matches;
  }
  return chosen;
}
function toggle() {
  chosen = !moving();
  try {
    localStorage.setItem(KEY, chosen ? "on" : "off");
  } catch {
    // See above.
  }
  listeners.forEach((tell) => tell());
}
const subscribe = (tell: () => void) => {
  listeners.add(tell);
  return () => void listeners.delete(tell);
};

export function useMotion() {
  return { on: useSyncExternalStore(subscribe, moving, () => true), toggle };
}

/** Draws one moment of a scene. `still` is true when nothing moves, so the scene can show its result instead. */
type Draw = (seconds: number, still: boolean) => void;

/**
 * Runs a scene only while it is on screen and motion is on. `setup` finds its elements once and returns the function that
 * draws a moment. `rest` is the moment shown while motion is off.
 */
export function useScene<T extends HTMLElement>(setup: (root: T) => Draw, rest: number) {
  const ref = useRef<T>(null);
  const { on } = useMotion();
  const clock = useRef(0);
  useEffect(() => {
    const root = ref.current!;
    const draw = setup(root);
    let frame = 0;
    let last = 0;
    const tick = (now: number) => {
      // A tab that was in the background should not jump ahead.
      clock.current += last ? Math.min(now - last, 100) / 1_000 : 0;
      last = now;
      draw(on ? clock.current : rest, !on);
      // Without motion one drawing is enough, except that scrolling can still change what the scene is about.
      if (on) frame = requestAnimationFrame(tick);
    };
    const redraw = () => draw(rest, true);
    const observer = new IntersectionObserver(([entry]) => {
      cancelAnimationFrame(frame);
      removeEventListener("scroll", redraw);
      last = 0;
      if (!entry!.isIntersecting) return;
      frame = requestAnimationFrame(tick);
      if (!on) addEventListener("scroll", redraw, { passive: true });
    });
    observer.observe(root);
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
      removeEventListener("scroll", redraw);
    };
    // `setup` only reads the DOM, so it does not have to run again on every render.
  }, [on, rest]);
  return ref;
}

/** Progress from 0 to 1 between two moments, with a soft start and end. */
export function ease(now: number, from: number, to: number) {
  const x = Math.min(1, Math.max(0, (now - from) / (to - from)));
  return x * x * (3 - 2 * x);
}
