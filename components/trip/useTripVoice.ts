"use client";

import { useEffect, useRef, useSyncExternalStore } from "react";
import type { RerouteStatus } from "@/components/trip/useAutoReroute";
import type { Locale } from "@/lib/i18n/locale";
import type { TripPlannerResult } from "@/lib/planner/types";
import { useSettingsStore } from "@/lib/stores/settings.store";
import { useTripSessionStore } from "@/lib/stores/trip-session.store";
import type { TurnPoint } from "@/lib/trip/next-turn";
import type { TripNotice } from "@/lib/trip/notices";
import type { TripProgress } from "@/lib/trip/progress";
import type { VoiceClip } from "@/lib/voice/guide";
import { voicePlayer, type VoiceStatus } from "@/lib/voice/player";

/** Further from the road than this its turns are not spoken. */
const OFF_ROAD_M = 80;

/**
 * Speaks during a trip: turns (only with the turn beta accepted), stops, a
 * new road, a due rest and the arrival. The rules are in `lib/voice/guide.ts`.
 */
export function useTripVoice(input: {
  plan: TripPlannerResult;
  progress: TripProgress;
  position: { at?: number; accuracy?: number } | null;
  speedMps: number;
  turns: TurnPoint[] | null;
  reroute: RerouteStatus;
  notices: TripNotice[];
  locale: Locale;
}): VoiceStatus {
  const { plan, progress, position, speedMps, turns, reroute, notices, locale } = input;
  const paused = useTripSessionStore((state) => state.pause != null);
  const on = useSettingsStore((state) => state.voiceGuidance) && !paused;
  const arrival = useTripSessionStore((state) => state.arrival?.kind ?? null);
  const status = useSyncExternalStore(
    voicePlayer.subscribe,
    voicePlayer.getStatus,
    () => "idle" as const
  );

  const say = (clips: VoiceClip[], urgent = false) => {
    if (on) void voicePlayer.say({ clips, urgent }, locale);
  };

  // After a call or a visit to another app the browser may hold the sound
  // back until the next tap: any tap will do.
  useEffect(() => {
    if (!on) return;
    const wake = () => voicePlayer.unlock(locale);
    window.addEventListener("pointerdown", wake, { passive: true });
    return () => window.removeEventListener("pointerdown", wake);
  }, [on, locale]);

  // A new road has other turns.
  const roadKey = `${plan.generated_at}|${plan.route.reroute_count ?? 0}`;
  const spokenRoad = useRef(roadKey);
  useEffect(() => {
    if (spokenRoad.current === roadKey) return;
    spokenRoad.current = roadKey;
    useTripSessionStore.getState().voiceGuide.reset();
  }, [roadKey]);

  useEffect(() => {
    if (reroute.kind === "rerouting") say(["rerouting"], true);
    else if (reroute.kind === "done") say(["rerouted"]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reroute]);

  // Only a sure arrival is announced; a car standing near the end may just wait.
  useEffect(() => {
    if (arrival === "there") say(["arrived"], true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [arrival]);

  const restId = notices.find((notice) => notice.kind === "rest")?.id ?? null;
  const saidRest = useRef<string | null>(null);
  useEffect(() => {
    if (!restId || saidRest.current === restId || arrival || paused) return;
    saidRest.current = restId;
    say(["rest"]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [restId, paused]);

  useEffect(() => {
    if (!on || !position || arrival || progress.offRouteKm == null) return;
    const message = useTripSessionStore.getState().voiceGuide.observe({
      turns: turns ?? [],
      stops: plan.stops,
      alongKm: progress.alongKm,
      totalKm: plan.route.distance_km,
      speedMps,
      offRoute:
        progress.offRouteKm * 1000 > Math.max(OFF_ROAD_M, (position.accuracy ?? 0) * 1.5),
    });
    if (message) void voicePlayer.say(message, locale);
    // One look per position, or when the turns are switched on.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [position, turns, on]);

  return status;
}
