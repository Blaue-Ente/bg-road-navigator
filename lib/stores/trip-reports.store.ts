import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { TripReport } from "@/lib/trip/report";

/** The oldest go when there are more. */
export const REPORTS_KEEP = 30;

/** Reports of finished trips, kept on this device only. */
interface TripReportsState {
  reports: TripReport[];
  /** Which one the page opens first; not kept. */
  openId: string | null;
  setOpenId: (id: string | null) => void;
  /** Adds a report, or replaces the one of the same trip. */
  save: (report: TripReport) => void;
  /** Fills in something looked up later; nothing happens when it is gone. */
  patch: (id: string, change: (report: TripReport) => TripReport) => void;
  remove: (id: string) => void;
}

export const useTripReportsStore = create<TripReportsState>()(
  persist(
    (set) => ({
      reports: [],
      openId: null,
      setOpenId: (openId) => set({ openId }),
      save: (report) =>
        set((state) => ({
          reports: [report, ...state.reports.filter((row) => row.id !== report.id)]
            .sort((a, b) => b.startMs - a.startMs)
            .slice(0, REPORTS_KEEP),
        })),
      patch: (id, change) =>
        set((state) => ({
          reports: state.reports.map((row) => (row.id === id ? change(row) : row)),
        })),
      remove: (id) =>
        set((state) => ({ reports: state.reports.filter((row) => row.id !== id) })),
    }),
    {
      name: "bg-road-trip-reports",
      partialize: (state) => ({ reports: state.reports }),
    }
  )
);
