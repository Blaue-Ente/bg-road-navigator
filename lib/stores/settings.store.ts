import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { FuelSortBy, SortFuel } from "@/lib/fuel/sort";
import type { TripView } from "@/lib/trip/camera";
import type { TripScope } from "@/lib/route/trip-scope";

/** Switches kept on this device only. */
interface SettingsState {
  /** Record each generated plan in the route history (signed-in drivers). */
  historyRecording: boolean;
  /** Measure border waits from positions during a trip (needs location allowed). */
  borderWatch: boolean;
  /** The home map shows only the map, the locate button and the show button. */
  mapOverlaysHidden: boolean;
  /** Order of the fuel station list. */
  fuelSortBy: FuelSortBy;
  /** Whose price orders it; null until the driver picks one. */
  fuelSortFuel: SortFuel | null;
  /** How the map looks at the driver in trip mode; null until they choose. */
  tripView: TripView | null;
  /** Buildings with their height on a tilted map. */
  buildings3d: boolean;
  /** Mountains and valleys on the map; loads more data. */
  relief3d: boolean;
  /** Spoken guidance during a trip. */
  voiceGuidance: boolean;
  /** Add up each trip from its positions and keep a report on this device. */
  tripReports: boolean;
  /** A tone when the driver stays over the limit; the text is always shown. */
  speedSound: boolean;
  /** The speed, the posted limit and average-speed control during a trip (beta). */
  speedAids: boolean;
  /** The route form's last kind of trip; the places decide once both are chosen. */
  tripScope: TripScope;
  setTripScope: (value: TripScope) => void;
  setSpeedAids: (value: boolean) => void;
  setSpeedSound: (value: boolean) => void;
  setTripReports: (value: boolean) => void;
  setVoiceGuidance: (value: boolean) => void;
  setTripView: (value: TripView) => void;
  setBuildings3d: (value: boolean) => void;
  setRelief3d: (value: boolean) => void;
  setHistoryRecording: (value: boolean) => void;
  setBorderWatch: (value: boolean) => void;
  setMapOverlaysHidden: (value: boolean) => void;
  setFuelSortBy: (value: FuelSortBy) => void;
  setFuelSortFuel: (value: SortFuel) => void;
}

export const useSettingsStore = create<SettingsState>()(
  persist(
    (set) => ({
      historyRecording: true,
      borderWatch: true,
      mapOverlaysHidden: false,
      fuelSortBy: "distance",
      fuelSortFuel: null,
      tripView: null,
      buildings3d: true,
      relief3d: false,
      voiceGuidance: true,
      tripReports: true,
      speedSound: false,
      speedAids: true,
      tripScope: "abroad",
      setTripScope: (tripScope) => set({ tripScope }),
      setSpeedAids: (speedAids) => set({ speedAids }),
      setSpeedSound: (speedSound) => set({ speedSound }),
      setTripReports: (tripReports) => set({ tripReports }),
      setVoiceGuidance: (voiceGuidance) => set({ voiceGuidance }),
      setTripView: (tripView) => set({ tripView }),
      setBuildings3d: (buildings3d) => set({ buildings3d }),
      setRelief3d: (relief3d) => set({ relief3d }),
      setFuelSortBy: (fuelSortBy) => set({ fuelSortBy }),
      setFuelSortFuel: (fuelSortFuel) => set({ fuelSortFuel }),
      setMapOverlaysHidden: (mapOverlaysHidden) => set({ mapOverlaysHidden }),
      setHistoryRecording: (historyRecording) => set({ historyRecording }),
      setBorderWatch: (borderWatch) => set({ borderWatch }),
    }),
    { name: "bg-road-settings" }
  )
);

/** Local storage keys this app writes, for "clear data on this device". */
export const LOCAL_DATA_KEYS = [
  "bg-road-user",
  "bg-road-map-style",
  "bg-road-checklist",
  "bg-road-planner-draft",
  "bg-road-trip-session",
  "bg-road-location",
  "bg-road-locale-offer",
  "bg-road-turn-beta",
  "bg-road-truck",
  "bg-road-settings",
  "bg-road-border-pins",
  "bg-road-trip-reports",
  "bg-road-trip-recording",
  "bg-road-offline",
  "bg-road-recent-places",
  "bg-road-trip-running",
  "bg-road-guide",
] as const;
