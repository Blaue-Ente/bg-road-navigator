import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { SavedRates } from "@/lib/guide/money";

export const GUIDE_KEY = "bg-road-guide";

interface GuideState {
  /** The country last looked at. */
  country: string | null;
  /** The newest rates this device has seen, for when there is no connection. */
  rates: SavedRates | null;
  /** What an exchange office gave, by currency. */
  ownRates: Record<string, number>;
  setCountry: (country: string) => void;
  setRates: (rates: SavedRates) => void;
  setOwnRate: (currency: string, rate: number | null) => void;
}

/** The country guide's choices, on this device only. */
export const useGuideStore = create<GuideState>()(
  persist(
    (set) => ({
      country: null,
      rates: null,
      ownRates: {},
      setCountry: (country) => set({ country }),
      setRates: (rates) => set({ rates }),
      setOwnRate: (currency, rate) =>
        set((state) => {
          const ownRates = { ...state.ownRates };
          if (rate) ownRates[currency] = rate;
          else delete ownRates[currency];
          return { ownRates };
        }),
    }),
    { name: GUIDE_KEY }
  )
);
