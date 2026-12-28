import { create } from "zustand";
import type { MapStyleChoice } from "@/lib/constants/map-style";
import type { Locale } from "@/lib/i18n/locale";
import { deletePack, listPacks, type OfflinePack } from "@/lib/offline/db";
import { downloadPack, NoRoomError, packIdOf } from "@/lib/offline/download";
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
  cancel: () => void;
  remove: (id: string) => Promise<void>;
}

let running: AbortController | null = null;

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
  save: async (input) => {
    if (running) return;
    const abort = new AbortController();
    running = abort;
    const id = packIdOf(input.plan);
    let shown = 0;
    set({ job: { id, share: 0, state: "running" } });
    // The screen going dark would stop the download.
    const lock = await navigator.wakeLock?.request("screen").catch(() => null);
    try {
      await downloadPack({
        ...input,
        signal: abort.signal,
        onProgress: (share) => {
          if (share < 1 && share - shown < 0.01) return;
          shown = share;
          set({ job: { id, share, state: "running" } });
        },
      });
      set({ job: null });
    } catch (error) {
      set({
        job: abort.signal.aborted
          ? null
          : { id, share: shown, state: isNoRoom(error) ? "noRoom" : "failed" },
      });
    } finally {
      // Stops what still runs beside a failed step.
      abort.abort();
      running = null;
      void lock?.release().catch(() => undefined);
      await get().refresh();
    }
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
