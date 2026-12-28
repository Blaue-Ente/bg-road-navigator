import type { Locale } from "@/lib/i18n/locale";
import { fetchRoad } from "@/components/trip/fetch-road";
import { hasOfflineMap } from "@/lib/offline/flag";
import type { TripPlannerResult } from "@/lib/planner/types";
import { useMapStore } from "@/lib/stores/map.store";
import { useRouteStore } from "@/lib/stores/route.store";
import { addWindow, insertStop, joinDetours, type AddWindow, type NewStop } from "@/lib/trip/add-stop";
import { tripProgress } from "@/lib/trip/progress";
import type { DetourRoute } from "@/lib/trip/reroute";

const DWELL_MIN = 15;

async function roadThrough(
  plan: TripPlannerResult,
  window: AddWindow,
  start: { lng: number; lat: number },
  heading: number | null,
  stop: { lng: number; lat: number; label: string },
  locale: Locale
): Promise<DetourRoute | null> {
  const road = await fetchRoad({ points: [start, stop, window.back], heading, locale, plan }).catch(() => null);
  if (road) return road;
  // No connection: the offline map, when it has both ways. It knows no lorry limits.
  if (plan.truck || !hasOfflineMap()) return null;
  try {
    const { offlineRoad } = await import("@/lib/offline/find-road");
    const out = await offlineRoad(start, stop, locale, heading);
    const on = out ? await offlineRoad(stop, window.back, locale) : null;
    return out && on ? joinDetours(out, on) : null;
  } catch {
    return null;
  }
}

/** Puts a stop into the trip under way. False when no road through it was found. */
export async function addStopToTrip(input: {
  place: { label: string; lng: number; lat: number };
  kind: NewStop["kind"];
  reason: string;
  locale: Locale;
}): Promise<boolean> {
  const { place, kind, reason, locale } = input;
  // Once more when a new road came in between: its kilometres count from elsewhere.
  for (let attempt = 0; attempt < 2; attempt++) {
    const plan = useRouteStore.getState().tripPlan;
    if (!plan) return false;
    const fix = useMapStore.getState().userLocation;
    const { alongKm } = tripProgress({ plan, position: fix, nowMs: Date.now() });
    const window = addWindow(plan, alongKm, place);
    const origin = plan.route.geometry.coordinates[0]!;
    const start = window.leave ?? fix ?? { lng: origin[0]!, lat: origin[1]! };
    const moving = (fix?.speed ?? 0) >= 3 && fix?.heading != null && Number.isFinite(fix.heading);
    const heading = window.leave ? window.leave.bearing : moving ? ((fix!.heading! % 360) + 360) % 360 : null;
    const detour = await roadThrough(plan, window, start, heading, place, locale);
    if (!detour) return false;
    const store = useRouteStore.getState();
    if (store.tripPlan !== plan) continue;
    const nowMs = Date.now();
    const id = `added-${nowMs}`;
    const next = insertStop({
      plan,
      window,
      detour,
      nowMs,
      stop: {
        id,
        title: place.label,
        reason,
        coords: { lng: place.lng, lat: place.lat },
        kind,
        dwellMin: DWELL_MIN,
      },
    });
    store.addStop(next, id, next.route.distance_km - (plan.route.distance_km - alongKm));
    return true;
  }
  return false;
}
