"use client";

import { useEffect, useRef, useState } from "react";
import type { Locale } from "@/lib/i18n/locale";
import type { TripPlannerResult } from "@/lib/planner/types";
import { useRouteStore } from "@/lib/stores/route.store";
import type { TripProgress } from "@/lib/trip/progress";
import {
  RerouteWatch,
  rerouteTarget,
  spliceDetour,
  type DetourRoute,
} from "@/lib/trip/reroute";
import type { Route } from "@/types/route.types";

export type RerouteStatus =
  | { kind: "idle" }
  | { kind: "rerouting" }
  | { kind: "done"; target: string }
  | { kind: "failed" };

/** How long the "new route" and "failed" lines stay up. */
const MESSAGE_MS = 8_000;

interface Fix {
  lng: number;
  lat: number;
  accuracy?: number;
  at?: number;
}

async function fetchDetour(
  from: Fix,
  to: { point: { lng: number; lat: number }; label: string },
  locale: Locale,
  plan: TripPlannerResult
): Promise<DetourRoute | null> {
  const truck = plan.truck;
  const response = await fetch("/api/route", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      locale,
      ...(truck ? { truck } : {}),
      points: [
        { id: "here", label: "GPS", coords: { lng: from.lng, lat: from.lat }, source: "user" },
        {
          id: "target",
          label: (to.label || "target").slice(0, 160),
          coords: to.point,
          source: "user",
        },
      ],
    }),
  });
  if (!response.ok) return null;
  const route = (await response.json()) as Route;
  // A straight-line estimate is no road to follow.
  if (route.routing_source === "estimate" || (route.geometry?.coordinates?.length ?? 0) < 2) {
    return null;
  }
  // The fallback router knows only cars. A lorry is not sent down such a road
  // without a word, unless its plan came from there and already says so.
  if (truck && route.routing_source !== "valhalla" && plan.route.routing_source === "valhalla") {
    return null;
  }
  return {
    geometry: route.geometry,
    distance_km: route.distance_km,
    duration_min: route.duration_min,
    maneuvers: route.maneuvers,
  };
}

/**
 * Asks for a new road once the driver has clearly left the planned one: from
 * the current position to the next planned stop (or the destination), joined
 * to the rest of the plan. One routing call, no new plan, so no quota is spent
 * on fuel prices, borders or hotels.
 */
export function useAutoReroute(input: {
  plan: TripPlannerResult;
  progress: TripProgress;
  position: Fix | null;
  locale: Locale;
}): RerouteStatus {
  const { plan, progress, position, locale } = input;
  const watch = useRef(new RerouteWatch());
  const [status, setStatus] = useState<RerouteStatus>({ kind: "idle" });

  useEffect(() => {
    if (!position || progress.offRouteKm == null) return;
    const atMs = position.at ?? Date.now();
    const decision = watch.current.observe({
      offRouteM: progress.offRouteKm * 1000,
      accuracyM: position.accuracy ?? null,
      atMs,
      remainingKm: progress.remainingKm,
    });
    if (decision !== "reroute") return;

    const startPlan = plan;
    const alongKm = progress.alongKm;
    const target = rerouteTarget(startPlan, alongKm);
    setStatus({ kind: "rerouting" });
    void (async () => {
      let detour: DetourRoute | null = null;
      try {
        detour = await fetchDetour(position, target, locale, startPlan);
      } catch {
        detour = null;
      }
      const store = useRouteStore.getState();
      // The trip ended or another plan was opened meanwhile: drop the answer.
      if (!detour || store.tripPlan !== startPlan) {
        watch.current.settle(false, Date.now());
        setStatus(detour ? { kind: "idle" } : { kind: "failed" });
        return;
      }
      const next = spliceDetour({ plan: startPlan, alongKm, detour, target });
      store.setTripPlan(next);
      const active = store.activeRoute;
      if (active) {
        store.setActiveRoute({
          ...active,
          distance_km: next.route.distance_km,
          duration_min: next.route.duration_min,
          geometry: next.route.geometry,
          maneuvers: next.route.maneuvers,
        } satisfies Route);
      }
      // The old alternative started at the old origin; it no longer applies.
      store.setAlternativeRoutes([]);
      watch.current.settle(true, Date.now());
      setStatus({ kind: "done", target: target.label });
    })();
    // Only a new fix triggers a check; plan and progress are read with it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [position]);

  useEffect(() => {
    if (status.kind !== "done" && status.kind !== "failed") return;
    const timer = window.setTimeout(() => setStatus({ kind: "idle" }), MESSAGE_MS);
    return () => window.clearTimeout(timer);
  }, [status]);

  return status;
}
