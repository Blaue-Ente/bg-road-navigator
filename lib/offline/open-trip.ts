import { getPlan } from "@/lib/offline/db";
import { routeOfPlan } from "@/lib/offline/pack-plan";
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

/** On the map page: takes over the plan asked for, once. */
export async function takeOfflineTrip(): Promise<void> {
  const id = sessionStorage.getItem(KEY);
  if (!id) return;
  sessionStorage.removeItem(KEY);
  const record = await getPlan(id);
  if (!record) return;
  const route = routeOfPlan(record.plan);
  const store = useRouteStore.getState();
  store.setPlanningVia(record.via);
  store.setTripPlan(record.plan);
  store.setActiveRoute(route);
  store.setAlternativeRoutes([]);
  store.setPlanDetailOpen(true);
  const storage = tripSessionStorage();
  if (storage) {
    writeRouteTripSession(storage, {
      tripPlan: record.plan,
      activeRoute: route,
      alternativeRoutes: [],
      planningVia: record.via,
      planDetailOpen: true,
    });
  }
}
