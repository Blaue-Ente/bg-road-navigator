import { create } from "zustand";
import { ArrivalWatch, type Arrival } from "@/lib/trip/arrival";
import type { TripRecorder } from "@/lib/trip/recorder";
import { dropRecording, saveReport } from "@/lib/trip/save-report";
import { VoiceGuide } from "@/lib/voice/guide";

interface TripSessionState {
  active: boolean;
  seen: string[];
  banner: string | null;
  startedAtMs: number;
  /** The trip has reached its end (or probably has), and since when. */
  arrival: { kind: Arrival; atMs: number } | null;
  /**
   * Kept here and not in the driving view: that one goes away while the plan
   * or another page is open, and must not forget what was seen and said.
   */
  arrivalWatch: ArrivalWatch;
  voiceGuide: VoiceGuide;
  /** Adds up the trip for its report; null until the first position. */
  recorder: TripRecorder | null;
  setRecorder: (recorder: TripRecorder) => void;
  start: () => void;
  /** Ends the trip and saves its report, when anything was driven. */
  stop: () => void;
  setArrival: (kind: Arrival | null, atMs: number) => void;
  dismiss: () => void;
  remember: (seen: string[], banner: string) => void;
}

export const useTripSessionStore = create<TripSessionState>((set, get) => ({
  active: false,
  seen: [],
  banner: null,
  startedAtMs: 0,
  arrival: null,
  arrivalWatch: new ArrivalWatch(),
  voiceGuide: new VoiceGuide(),
  recorder: null,
  setRecorder: (recorder) => set({ recorder }),
  start: () =>
    set({
      active: true,
      seen: [],
      banner: null,
      startedAtMs: Date.now(),
      arrival: null,
      arrivalWatch: new ArrivalWatch(),
      voiceGuide: new VoiceGuide(),
      recorder: null,
    }),
  stop: () => {
    const { recorder, arrival } = get();
    if (recorder) {
      saveReport(recorder.data, arrival?.atMs ?? recorder.data.lastFixMs, arrival != null);
      dropRecording();
    }
    set({ active: false, seen: [], banner: null, arrival: null, recorder: null });
  },
  setArrival: (kind, atMs) => {
    if ((get().arrival?.kind ?? null) === kind) return;
    set({ arrival: kind ? { kind, atMs } : null });
  },
  dismiss: () => set({ banner: null }),
  remember: (seen, banner) => set({ seen, banner }),
}));
