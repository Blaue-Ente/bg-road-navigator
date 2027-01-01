import { create } from "zustand";
import type { DangerNow } from "@/lib/hotspots/danger-zones";
import { ArrivalWatch, type Arrival } from "@/lib/trip/arrival";
import type { TripRecorder } from "@/lib/trip/recorder";
import { dropRecording, saveReport } from "@/lib/trip/save-report";
import type { TripPause } from "@/lib/trip/pause";
import { SectionMeter, type SectionNow, type SectionResult } from "@/lib/trip/section-control";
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
  sectionMeter: SectionMeter;
  /** The average-speed control the driver is in, and the one just finished. */
  section: SectionNow | null;
  sectionResult: SectionResult | null;
  /** The limit the driver has been over for some seconds. */
  overLimit: number | null;
  setOverLimit: (limit: number | null) => void;
  /** Adds up the trip for its report; null until the first position. */
  recorder: TripRecorder | null;
  setRecorder: (recorder: TripRecorder) => void;
  start: () => void;
  /** Goes on with a trip whose page was closed or reloaded. */
  resume: (
    startedAtMs: number,
    recorder: TripRecorder | null,
    paused?: { pause?: TripPause | null; pausedMs?: number }
  ) => void;
  /** Set while the driver has a break: no position, voice or notices. */
  pause: TripPause | null;
  /** Milliseconds of the pauses already over. */
  pausedMs: number;
  startPause: (pause: TripPause) => void;
  endPause: (nowMs: number) => void;
  /** Ends the trip and saves its report, when anything was driven. */
  stop: () => void;
  setArrival: (kind: Arrival | null, atMs: number) => void;
  dismiss: () => void;
  warn: (text: string) => void;
  setTold: (told: Record<string, number>) => void;
  setDanger: (danger: DangerNow | null) => void;
  closeNotice: (id: string) => void;
  setSection: (now: SectionNow | null, done: SectionResult | null) => void;
  clearSectionResult: () => void;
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
  sectionMeter: new SectionMeter(),
  section: null,
  sectionResult: null,
  overLimit: null,
  setOverLimit: (overLimit) => {
    if (get().overLimit !== overLimit) set({ overLimit });
  },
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
      sectionMeter: new SectionMeter(),
      section: null,
      sectionResult: null,
      overLimit: null,
      recorder: null,
      pause: null,
      pausedMs: 0,
    }),
  resume: (startedAtMs, recorder, paused) => {
    get().start();
    set({
      startedAtMs,
      recorder,
      pause: paused?.pause ?? null,
      pausedMs: paused?.pausedMs ?? 0,
    });
  },
  pause: null,
  pausedMs: 0,
  startPause: (pause) => {
    if (!get().active || get().pause || get().arrival) return;
    set({ pause, banner: null, danger: null, overLimit: null });
  },
  endPause: (nowMs) => {
    const { pause, pausedMs, arrivalWatch } = get();
    if (!pause) return;
    arrivalWatch.rested();
    set({ pause: null, pausedMs: pausedMs + Math.max(0, nowMs - pause.sinceMs) });
  },
  stop: () => {
    const { recorder, arrival } = get();
    if (recorder) {
      saveReport(recorder.data, arrival?.atMs ?? recorder.data.lastFixMs, arrival != null);
      dropRecording();
    }
    set({ active: false, told: {}, banner: null, danger: null, closedNotices: [], arrival: null, recorder: null, section: null, sectionResult: null, overLimit: null, pause: null, pausedMs: 0 });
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
  setSection: (section, done) => {
    // The report lists only sections measured from camera to camera.
    if (done && !done.partial) get().recorder?.section(done);
    if (!done && !section && !get().section) return;
    set(done ? { section, sectionResult: done } : { section });
  },
  clearSectionResult: () => set({ sectionResult: null }),
  closeNotice: (id) =>
    set((state) =>
      state.closedNotices.includes(id)
        ? state
        : { closedNotices: [...state.closedNotices, id] }
    ),
}));
