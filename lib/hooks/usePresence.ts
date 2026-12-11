"use client";

import { useEffect, useState } from "react";

export type PresenceState = "open" | "closed";

function prefersReducedMotion(): boolean {
  if (typeof window === "undefined" || !window.matchMedia) return false;
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/**
 * Keeps a closing overlay mounted for its exit animation.
 *
 * `mounted` stays true for `exitMs` after `open` turns false, with
 * `state: "closed"`, so CSS can play the exit (`[data-state="closed"]`).
 * Opening again during the exit flips the state back at once: CSS transitions
 * reverse from where the element is, so nothing jumps. The overlay should stop
 * taking clicks as soon as it is closed (the CSS does that).
 */
export function usePresence(
  open: boolean,
  exitMs = 200
): { mounted: boolean; state: PresenceState } {
  const [mounted, setMounted] = useState(open);

  // Mount immediately on open (adjusting state during render, not in an effect).
  if (open && !mounted) setMounted(true);

  useEffect(() => {
    if (open || !mounted) return;
    const wait = prefersReducedMotion() ? Math.min(exitMs, 150) : exitMs;
    const timer = window.setTimeout(() => setMounted(false), wait);
    return () => window.clearTimeout(timer);
  }, [open, mounted, exitMs]);

  return { mounted: open || mounted, state: open ? "open" : "closed" };
}
