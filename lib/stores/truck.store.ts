import { create } from "zustand";
import { persist } from "zustand/middleware";
import { DEFAULT_TRUCK, type TruckProfile } from "@/lib/planner/truck";

/**
 * Truck mode is a test: it shows only on a device where someone opened a page
 * with `?beta=truck` (and goes away with `?beta=off` or the switch in
 * Settings). Kept on this device only.
 */
interface TruckState {
  beta: boolean;
  /** Plan the next trips as a truck. */
  enabled: boolean;
  profile: TruckProfile;
  setBeta: (beta: boolean) => void;
  setEnabled: (enabled: boolean) => void;
  setProfile: (patch: Partial<TruckProfile>) => void;
}

export const useTruckStore = create<TruckState>()(
  persist(
    (set) => ({
      beta: false,
      enabled: false,
      profile: { ...DEFAULT_TRUCK },
      setBeta: (beta) => set(beta ? { beta } : { beta, enabled: false }),
      setEnabled: (enabled) => set({ enabled }),
      setProfile: (patch) =>
        set((state) => ({ profile: { ...state.profile, ...patch } })),
    }),
    { name: "bg-road-truck" }
  )
);

/** The truck to send with a plan request, or null for a car. */
export function activeTruck(): TruckProfile | null {
  const state = useTruckStore.getState();
  return state.beta && state.enabled ? state.profile : null;
}
