import { useRouteStore } from "@/lib/stores/route.store";
import { useTripSessionStore } from "@/lib/stores/trip-session.store";

/** Goes on after a pause: the trip, and the driving time a long rest resets. */
export function endPause(): void {
  const session = useTripSessionStore.getState();
  if (!session.pause) return;
  const now = Date.now();
  useRouteStore.getState().endPause(session.pause, now);
  session.endPause(now);
}
