import { getKeptRoute, getPlan, type OfflinePlanRecord } from "@/lib/offline/db";
import { routeOfPlan } from "@/lib/offline/pack-plan";
import { useMapStore } from "@/lib/stores/map.store";
import { useRouteStore } from "@/lib/stores/route.store";
import { tripSessionStorage, writeRouteTripSession } from "@/lib/stores/route-trip-session";

const KEY = "bg-road-offline-open";
/** The plan slot for a road found on the device. */
export const DRIVE_ID = "drive";

/**
 * Opens a saved plan on the map. A full page load, because moving between
 * pages inside the app asks the server; the saved page does not.
 */
export function openOfflineTrip(id: string) {
  sessionStorage.setItem(KEY, id);
  // eslint-disable-next-line @next/next/no-location-assign-relative-destination
  window.location.assign("/");
}

const PLACE = "place:";

/** Opens the map at a downloaded town. */
export function openOfflinePlace(at: { lng: number; lat: number }) {
  openOfflineTrip(`${PLACE}${at.lng},${at.lat}`);
}

/** On the map page: takes over the plan asked for, once. */
export async function takeOfflineTrip(): Promise<void> {
  const id = sessionStorage.getItem(KEY);
  if (!id) return;
  sessionStorage.removeItem(KEY);
  if (id.startsWith(PLACE)) {
    const [lng, lat] = id.slice(PLACE.length).split(",").map(Number);
    useMapStore.getState().requestFly({ lng: lng!, lat: lat!, zoom: 13 });
    return;
  }
  const record = (await getPlan(id)) ?? (await getKeptRoute(id));
  if (record) showPlan(record, true);
}

/** Puts a kept plan on the map as the trip of this page. */
export function showPlan(record: OfflinePlanRecord, planDetailOpen: boolean): void {
  const route = routeOfPlan(record.plan);
  const store = useRouteStore.getState();
  store.setPlanningVia(record.via);
  store.setTripPlan(record.plan);
  store.setActiveRoute(route);
  store.setAlternativeRoutes([]);
  store.setPlanDetailOpen(planDetailOpen);
  const storage = tripSessionStorage();
  if (storage) {
    writeRouteTripSession(storage, {
      tripPlan: record.plan,
      activeRoute: route,
      alternativeRoutes: [],
      planningVia: record.via,
      planDetailOpen,
    });
  }
}
