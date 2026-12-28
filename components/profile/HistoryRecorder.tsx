"use client";

import { useEffect, useRef } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { historyEntryFromPlan, historyPlanKey } from "@/lib/history/entry";
import { useKeptRoutesStore } from "@/lib/stores/kept-routes.store";
import { useRouteStore } from "@/lib/stores/route.store";
import { useSettingsStore } from "@/lib/stores/settings.store";
import { useUserStore } from "@/lib/stores/user.store";

/**
 * Records each plan once: on this device, so it can be opened again and saved
 * for offline, and for a signed-in driver in the route history too. A miss is
 * silent: the history is a convenience.
 */
export function HistoryRecorder() {
  const plan = useRouteStore((state) => state.tripPlan);
  const via = useRouteStore((state) => state.planningVia);
  const signedIn = useUserStore((state) => Boolean(state.session?.user));
  const recording = useSettingsStore((state) => state.historyRecording);
  const queryClient = useQueryClient();
  const sent = useRef(new Set<string>());
  const kept = useRef(new Set<string>());
  const record = useKeptRoutesStore((state) => state.record);

  useEffect(() => {
    // A road that began in the middle of a trip is not the plan the driver made.
    if (!plan || plan.offline || plan.route.reroute_count || !recording) return;
    const key = historyPlanKey(plan);
    if (kept.current.has(key)) return;
    kept.current.add(key);
    void record(plan, via);
  }, [plan, via, recording, record]);

  useEffect(() => {
    // A saved trip was recorded when it was planned; a road found offline is no plan.
    if (!plan || plan.offline || !signedIn || !recording) return;
    const key = historyPlanKey(plan);
    if (sent.current.has(key)) return;
    sent.current.add(key);
    const entry = historyEntryFromPlan({ plan, via, fuelLevel: 0.8 });
    void fetch("/api/history", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(entry),
    })
      .then((response) => {
        if (response.ok) void queryClient.invalidateQueries({ queryKey: ["route-history"] });
      })
      .catch(() => undefined);
  }, [plan, via, signedIn, recording, queryClient]);

  return null;
}
