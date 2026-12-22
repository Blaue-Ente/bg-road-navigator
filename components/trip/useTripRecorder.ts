"use client";

import { useEffect } from "react";
import type { Locale } from "@/lib/i18n/locale";
import type { TripPlannerResult } from "@/lib/planner/types";
import { useBorderTimeStore } from "@/lib/stores/border-time.store";
import { useSettingsStore } from "@/lib/stores/settings.store";
import { useTripSessionStore } from "@/lib/stores/trip-session.store";
import type { TripProgress } from "@/lib/trip/progress";
import { TripRecorder, startRecording } from "@/lib/trip/recorder";
import { completeReport, keepRecording, rescueRecording, saveReport } from "@/lib/trip/save-report";

const KEEP_EVERY_MS = 30_000;

/**
 * Adds up the trip from its positions and saves its report on arrival. Ending
 * the trip saves it too (`stop` in the session store). Everything stays on
 * this device.
 */
export function useTripRecorder(input: {
  plan: TripPlannerResult;
  progress: TripProgress;
  position: { lng: number; lat: number; at?: number; accuracy?: number } | null;
  locale: Locale;
}): void {
  const { plan, progress, position, locale } = input;
  const on = useSettingsStore((state) => state.tripReports);
  const arrival = useTripSessionStore((state) => state.arrival);
  const border = useBorderTimeStore((state) => state.pending);

  useEffect(() => {
    if (!on || !position?.at) return;
    const session = useTripSessionStore.getState();
    // Parked at the end: what follows is no longer the trip.
    if (session.arrival?.kind === "there") return;
    let recorder = session.recorder;
    if (!recorder) {
      rescueRecording(Date.now(), true);
      recorder = new TripRecorder(startRecording(plan, session.startedAtMs));
      session.setRecorder(recorder);
    }
    recorder.follow(plan);
    recorder.observe({
      lng: position.lng,
      lat: position.lat,
      atMs: position.at,
      accuracyM: position.accuracy ?? null,
      alongKm: progress.alongKm,
      offRouteM: progress.offRouteKm == null ? null : progress.offRouteKm * 1000,
      road: `${plan.generated_at}|${plan.route.reroute_count ?? 0}`,
    });
    // Once per position; plan and progress belong to it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [position, on]);

  useEffect(() => {
    if (!border || border.origin === "estimate") return;
    useTripSessionStore.getState().recorder?.border({
      id: border.crossingId,
      minutes: border.minutes,
      startedAt: border.startedAt,
      endedAt: border.endedAt,
      reliable: border.reliable,
    });
  }, [border]);

  useEffect(() => {
    const recorder = useTripSessionStore.getState().recorder;
    if (!recorder || arrival?.kind !== "there") return;
    if (saveReport(recorder.data, arrival.atMs, true)) void completeReport(recorder.data.id, locale);
  }, [arrival, locale]);

  useEffect(() => {
    const keep = () => {
      const recorder = useTripSessionStore.getState().recorder;
      if (recorder) keepRecording(recorder);
    };
    const timer = window.setInterval(keep, KEEP_EVERY_MS);
    document.addEventListener("visibilitychange", keep);
    window.addEventListener("pagehide", keep);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", keep);
      window.removeEventListener("pagehide", keep);
      keep();
    };
  }, []);
}
