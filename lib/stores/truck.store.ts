import { create } from "zustand";
import { persist } from "zustand/middleware";
import {
  DEFAULT_TRUCK,
  TruckProfileSchema,
  type TruckProfile,
} from "@/lib/planner/truck";

/** Truck mode (beta): the driver's choice and lorry, kept on this device only. */
interface TruckState {
  /** Plan the next trips as a truck. */
  enabled: boolean;
  profile: TruckProfile;
  setEnabled: (enabled: boolean) => void;
  setProfile: (patch: Partial<TruckProfile>) => void;
  /** Reopening a saved trip: its lorry, or a car when it had none. */
  applySaved: (truck: TruckProfile | null) => void;
}

export const useTruckStore = create<TruckState>()(
  persist(
    (set) => ({
      enabled: false,
      profile: { ...DEFAULT_TRUCK },
      setEnabled: (enabled) => set({ enabled }),
      setProfile: (patch) =>
        set((state) => ({ profile: { ...state.profile, ...patch } })),
      applySaved: (truck) =>
        set(truck ? { enabled: true, profile: { ...truck } } : { enabled: false }),
    }),
    { name: "bg-road-truck" }
  )
);

/** The truck to send with a plan request, or null for a car. */
export function activeTruck(): TruckProfile | null {
  const state = useTruckStore.getState();
  if (!state.enabled) return null;
  // Storage written by an older version must not make every plan fail.
  const parsed = TruckProfileSchema.safeParse(state.profile);
  return parsed.success ? parsed.data : { ...DEFAULT_TRUCK };
}
