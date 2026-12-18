import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { MapStyleChoice } from "@/lib/constants/map-style";

interface MapStyleState {
  choice: MapStyleChoice;
  setChoice: (choice: MapStyleChoice) => void;
}

/**
 * Which map look the driver picked; "auto" follows the theme. New visitors
 * start on the detailed style ("liberty"). Version 1 moves a stored "auto",
 * which was the old default and mostly never chosen, to "liberty" once.
 */
export const useMapStyleStore = create<MapStyleState>()(
  persist(
    (set) => ({
      choice: "liberty",
      setChoice: (choice) => set({ choice }),
    }),
    {
      name: "bg-road-map-style",
      version: 1,
      migrate: (persisted, version) => {
        const state = (persisted ?? {}) as Partial<MapStyleState>;
        if (version < 1 && (!state.choice || state.choice === "auto")) {
          return { ...state, choice: "liberty" } as MapStyleState;
        }
        return state as MapStyleState;
      },
    }
  )
);
