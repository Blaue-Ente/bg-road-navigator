import { create } from "zustand";
import {
  deleteKeptRoutes,
  getKeptRoute,
  listKeptRoutes,
  putKeptRoute,
  type KeptRoute,
  type OfflinePlanRecord,
} from "@/lib/offline/db";
import { planForOffline } from "@/lib/offline/pack-plan";
import { checklistPlanKey } from "@/lib/pdf/plan-pdf";
import type { TripPlannerResult } from "@/lib/planner/types";
import type { PlanningVia } from "@/lib/stores/route.store";

export const KEEP_ROUTES = 20;

interface KeptRoutesState {
  routes: KeptRoute[] | null;
  refresh: () => Promise<void>;
  record: (plan: TripPlannerResult, via: PlanningVia[]) => Promise<void>;
  read: (id: string) => Promise<OfflinePlanRecord | null>;
  remove: (id: string) => Promise<void>;
  clear: () => Promise<void>;
}

/** The last plans made on this device, with or without an account. */
export const useKeptRoutesStore = create<KeptRoutesState>()((set, get) => ({
  routes: null,
  refresh: async () => set({ routes: await listKeptRoutes().catch(() => []) }),
  record: async (plan, via) => {
    try {
      await putKeptRoute(
        {
          // The same trip planned again replaces itself, and matches its offline package.
          id: checklistPlanKey(plan),
          saved_at: Date.now(),
          depart_at: plan.depart_at,
          from: plan.route.origin.label,
          to: plan.route.destination.label,
          distance_km: plan.route.distance_km,
          duration_min: plan.route.duration_min,
        },
        { plan: planForOffline(plan), via }
      );
      const old = (await listKeptRoutes()).slice(KEEP_ROUTES).map((route) => route.id);
      if (old.length) await deleteKeptRoutes(old);
    } catch {
      // No room or no storage: the list is a convenience.
    }
    await get().refresh();
  },
  read: async (id) => (await getKeptRoute(id).catch(() => undefined)) ?? null,
  remove: async (id) => {
    await deleteKeptRoutes([id]).catch(() => undefined);
    await get().refresh();
  },
  clear: async () => {
    const ids = (await listKeptRoutes().catch(() => [])).map((route) => route.id);
    await deleteKeptRoutes(ids).catch(() => undefined);
    await get().refresh();
  },
}));
