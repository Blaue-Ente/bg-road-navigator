import { create } from "zustand";
import type { DangerNow } from "@/lib/hotspots/danger-zones";
import { ArrivalWatch, type Arrival } from "@/lib/trip/arrival";
import type { TripRecorder } from "@/lib/trip/recorder";
import { dropRecording, saveReport } from "@/lib/trip/save-report";
import { VoiceGuide } from "@/lib/voice/guide";

interface TripSessionState {
  active: boolean;
  /** Dangerous places already announced, and when. */
  told: Record<string, number>;
  banner: { id: number; text: string } | null;
  /** The dangerous stretch the driver is in or close to. */
  danger: DangerNow | null;
  /** Notices of this trip that were closed, or shown long enough. */
  closedNotices: string[];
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
  warn: (text: string) => void;
  setTold: (told: Record<string, number>) => void;
  setDanger: (danger: DangerNow | null) => void;
  closeNotice: (id: string) => void;
}

export const useTripSessionStore = create<TripSessionState>((set, get) => ({
  active: false,
  told: {},
  banner: null,
  danger: null,
  closedNotices: [],
  startedAtMs: 0,
  arrival: null,
  arrivalWatch: new ArrivalWatch(),
  voiceGuide: new VoiceGuide(),
  recorder: null,
  setRecorder: (recorder) => set({ recorder }),
  start: () =>
    set({
      active: true,
      told: {},
      banner: null,
      danger: null,
      closedNotices: [],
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
    set({ active: false, told: {}, banner: null, danger: null, closedNotices: [], arrival: null, recorder: null });
  },
  setArrival: (kind, atMs) => {
    if ((get().arrival?.kind ?? null) === kind) return;
    set({ arrival: kind ? { kind, atMs } : null });
  },
  dismiss: () => set({ banner: null }),
  warn: (text) => set((state) => ({ banner: { id: (state.banner?.id ?? 0) + 1, text } })),
  setTold: (told) => set({ told }),
  setDanger: (danger) => {
    const now = get().danger;
    // Only a change of stretch matters on screen, not every metre towards it.
    if (now?.zone === danger?.zone && now?.inside === danger?.inside) return;
    set({ danger });
  },
  closeNotice: (id) =>
    set((state) =>
      state.closedNotices.includes(id)
        ? state
        : { closedNotices: [...state.closedNotices, id] }
    ),
}));
