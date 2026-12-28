import { create } from "zustand";
import type { MapStyleChoice } from "@/lib/constants/map-style";
import type { Locale } from "@/lib/i18n/locale";
import { deletePack, listPacks, type OfflinePack } from "@/lib/offline/db";
import { cityArea, cityName, cityPackId, type CityData, type OfflineCity } from "@/lib/offline/cities";
import { downloadPack, fetchPack, NoRoomError, packIdOf } from "@/lib/offline/download";
import { hasOfflineMap, setHasOfflineMap } from "@/lib/offline/flag";
import type { TripPlannerResult } from "@/lib/planner/types";
import type { PlanningVia } from "@/lib/stores/route.store";

export interface OfflineJob {
  id: string;
  share: number;
  state: "running" | "failed" | "noRoom";
}

interface OfflineState {
  packs: OfflinePack[] | null;
  job: OfflineJob | null;
  refresh: () => Promise<void>;
  save: (input: {
    plan: TripPlannerResult;
    via: PlanningVia[];
    styleChoice: MapStyleChoice;
    locale: Locale;
  }) => Promise<void>;
  saveCity: (input: { city: OfflineCity; data: CityData; styleChoice: MapStyleChoice; locale: Locale }) => Promise<void>;
  cancel: () => void;
  remove: (id: string) => Promise<void>;
}

let running: AbortController | null = null;

/** One download at a time, shown in `job` while it runs. */
async function run(
  id: string,
  work: (signal: AbortSignal, onProgress: (share: number) => void) => Promise<unknown>
): Promise<void> {
  if (running) return;
  const abort = new AbortController();
  running = abort;
  const show = (job: OfflineJob | null) => useOfflineStore.setState({ job });
  let shown = 0;
  show({ id, share: 0, state: "running" });
  // The screen going dark would stop the download.
  const lock = await navigator.wakeLock?.request("screen").catch(() => null);
  try {
    await work(abort.signal, (share) => {
      if (share < 1 && share - shown < 0.01) return;
      shown = share;
      show({ id, share, state: "running" });
    });
    show(null);
  } catch (error) {
    show(abort.signal.aborted ? null : { id, share: shown, state: isNoRoom(error) ? "noRoom" : "failed" });
  } finally {
    // Stops what still runs beside a failed step.
    abort.abort();
    running = null;
    void lock?.release().catch(() => undefined);
    await useOfflineStore.getState().refresh();
  }
}

/** The offline packages on this device and the one being saved. */
export const useOfflineStore = create<OfflineState>()((set, get) => ({
  packs: null,
  job: null,
  refresh: async () => {
    const packs = await listPacks().catch(() => []);
    // The browser may have cleared the packages behind our back.
    const some = packs.length > 0;
    if (some !== hasOfflineMap()) setHasOfflineMap(some);
    set({ packs });
  },
  save: (input) =>
    run(packIdOf(input.plan), (signal, onProgress) => downloadPack({ ...input, signal, onProgress })),
  saveCity: ({ city, data, styleChoice, locale }) => {
    const name = cityName(city, locale);
    const center = { lng: city.lng, lat: city.lat };
    return run(cityPackId(city.id), (signal, onProgress) =>
      fetchPack({
        area: cityArea(data, city),
        head: { id: cityPackId(city.id), kind: "city", center, from: name, to: name, distance_km: 0 },
        styleChoice,
        locale,
        signal,
        onProgress,
      })
    );
  },
  cancel: () => running?.abort(),
  remove: async (id) => {
    if (get().job?.id === id) running?.abort();
    await deletePack(id).catch(() => undefined);
    await get().refresh();
  },
}));

function isNoRoom(error: unknown): boolean {
  return error instanceof NoRoomError || (error instanceof DOMException && error.name === "QuotaExceededError");
}
