import { create } from "zustand";
import { persist } from "zustand/middleware";
import { haversineKm } from "@/lib/geo/haversine";
import { useSettingsStore } from "@/lib/stores/settings.store";
import type { RoutePoint } from "@/types/route.types";

export const RECENT_PLACES_KEY = "bg-road-recent-places";
const KEEP = 20;
/** Closer than this with the same name it is the same place. */
const SAME_KM = 0.5;

interface RecentPlacesState {
  places: RoutePoint[];
  /** The newest first; the same place again moves up. */
  add: (place: RoutePoint) => void;
  remove: (id: string) => void;
  clear: () => void;
}

const same = (a: RoutePoint, b: RoutePoint) =>
  a.id === b.id || (a.label === b.label && haversineKm(a.coords, b.coords) < SAME_KM);

/** Places the driver chose in a search, on this device only. */
export const useRecentPlacesStore = create<RecentPlacesState>()(
  persist(
    (set) => ({
      places: [],
      add: (place) => {
        // The driver's own position is no search.
        if (!useSettingsStore.getState().historyRecording || place.id.startsWith("gps-")) return;
        const { id, label, subtitle, coords, source, countryCode } = place;
        const row: RoutePoint = {
          id,
          label,
          coords: { lng: coords.lng, lat: coords.lat },
          source,
          ...(subtitle ? { subtitle } : {}),
          ...(countryCode ? { countryCode } : {}),
        };
        set((state) => ({
          places: [row, ...state.places.filter((other) => !same(other, row))].slice(0, KEEP),
        }));
      },
      remove: (id) => set((state) => ({ places: state.places.filter((place) => place.id !== id) })),
      clear: () => set({ places: [] }),
    }),
    { name: RECENT_PLACES_KEY }
  )
);

/** Those that fit what is typed so far, or simply the newest. */
export function matchingRecent(places: readonly RoutePoint[], query: string, limit: number): RoutePoint[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  return places
    .filter((place) => {
      const text = `${place.label} ${place.subtitle ?? ""}`.toLowerCase();
      return words.every((word) => text.includes(word));
    })
    .slice(0, limit);
}
