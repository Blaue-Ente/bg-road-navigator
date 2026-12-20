/**
 * In trip mode the camera follows the driver every frame, and MapLibre fires
 * movestart/move/moveend for each step. Those steps carry this event data so
 * map layers can tell them from a driver's own pan: data loads at most every
 * few seconds while following, and tile gates do not wait for a "still" map
 * that never comes while driving.
 */
export const FOLLOW_EVENT_DATA = { tripFollow: true } as const;

export function isFollowEvent(event: unknown): boolean {
  return Boolean(
    event && typeof event === "object" && (event as { tripFollow?: unknown }).tripFollow
  );
}

/**
 * Wraps a moveend handler: a driver's own move runs it at once; follow steps
 * run it at most every `everyMs`, with one last run after the steps stop.
 */
export function followThrottled(
  run: () => void,
  everyMs: number
): { handler: (event?: unknown) => void; cancel: () => void } {
  let last = 0;
  let timer: ReturnType<typeof setTimeout> | null = null;
  const fire = () => {
    timer = null;
    last = Date.now();
    run();
  };
  return {
    handler: (event?: unknown) => {
      if (!isFollowEvent(event)) {
        if (timer) clearTimeout(timer);
        fire();
        return;
      }
      const wait = last + everyMs - Date.now();
      if (wait <= 0) {
        if (timer) clearTimeout(timer);
        fire();
      } else if (!timer) {
        timer = setTimeout(fire, wait);
      }
    },
    cancel: () => {
      if (timer) clearTimeout(timer);
      timer = null;
    },
  };
}
