"use client";

import { useEffect, useRef, useState } from "react";
import { fetchRoad } from "@/components/trip/fetch-road";
import type { Locale } from "@/lib/i18n/locale";
import type { TripPlannerResult } from "@/lib/planner/types";
import { useRouteStore } from "@/lib/stores/route.store";
import { hasOfflineMap } from "@/lib/offline/flag";
import { haversineKm } from "@/lib/geo/haversine";
import { angleBetween } from "@/lib/trip/camera";
import type { TripProgress } from "@/lib/trip/progress";
import { pointOnTrack, routeTrack } from "@/lib/trip/route-track";
import {
  RerouteWatch,
  rerouteTarget,
  spliceDetour,
  targetRefused,
  type DetourRoute,
} from "@/lib/trip/reroute";

export type RerouteStatus =
  | { kind: "idle" }
  | { kind: "rerouting" }
  | { kind: "done"; target: string; offline: boolean }
  | { kind: "failed" };

/** How long the "new route" and "failed" lines stay up. */
const MESSAGE_MS = 8_000;

interface Fix {
  lng: number;
  lat: number;
  accuracy?: number;
  speed?: number | null;
  heading?: number | null;
  at?: number;
}

/** Time to take a refused stop back before the road to the next one is asked for. */
const UNDO_GRACE_MS = 8_000;

/** The device's travel direction, once it moves fast enough for it to mean something. */
function travelHeading(fix: Fix): number | null {
  if (fix.heading == null || !Number.isFinite(fix.heading)) return null;
  return (fix.speed ?? 0) >= 3 ? ((fix.heading % 360) + 360) % 360 : null;
}

/** How far the driver is heading away from the planned road, in degrees. */
function headingOff(plan: TripPlannerResult, alongKm: number, fix: Fix): number | null {
  const heading = travelHeading(fix);
  if (heading == null) return null;
  const coords = plan.route.geometry.coordinates as unknown as Array<[number, number]>;
  if (coords.length < 2) return null;
  const road = pointOnTrack(routeTrack(coords, Math.max(1, plan.route.distance_km)), alongKm);
  return angleBetween(heading, road.bearing);
}

function nearestStopM(plan: TripPlannerResult, fix: Fix): number | null {
  const distances = plan.stops
    .filter((stop) => !stop.optional && !stop.kinds.includes("sight"))
    .map((stop) => haversineKm(stop.coords, fix) * 1000);
  return distances.length ? Math.min(...distances) : null;
}

/** Without a connection: a road found on the offline map, when one is saved. */
async function fetchOfflineDetour(from: Fix, plan: TripPlannerResult, alongKm: number, locale: Locale) {
  // The offline map knows no height or weight limits: no such road for a lorry.
  if (plan.truck || !hasOfflineMap()) return null;
  const { offlineRejoin } = await import("@/lib/offline/find-road");
  return offlineRejoin({ plan, position: from, alongKm, heading: travelHeading(from), locale });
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
  /** The trip has reached its end: no more new roads. */
  arrived: boolean;
}): RerouteStatus {
  const { plan, progress, position, locale, arrived } = input;
  const watch = useRef(new RerouteWatch());
  const refusedAt = useRef<number | null>(null);
  const [status, setStatus] = useState<RerouteStatus>({ kind: "idle" });

  useEffect(() => {
    if (arrived || !position || progress.offRouteKm == null) return;
    const atMs = position.at ?? Date.now();
    const decision = watch.current.observe({
      offRouteM: progress.offRouteKm * 1000,
      accuracyM: position.accuracy ?? null,
      atMs,
      remainingKm: progress.remainingKm,
      speedMps: position.speed ?? null,
      headingOffDeg: headingOff(plan, progress.alongKm, position),
      nearStopM: nearestStopM(plan, position),
    });
    // The road was made for a stop the driver has refused: ask for the next one.
    // Not at once: a new road ends the undo, and the tap may have been a mistake.
    if (!targetRefused(plan, progress.alongKm)) refusedAt.current = null;
    else refusedAt.current ??= atMs;
    const refused =
      decision !== "reroute" &&
      refusedAt.current != null &&
      atMs - refusedAt.current >= UNDO_GRACE_MS &&
      watch.current.force(atMs);
    if (decision !== "reroute" && !refused) return;

    const startPlan = plan;
    const alongKm = progress.alongKm;
    const target = rerouteTarget(startPlan, alongKm);
    setStatus({ kind: "rerouting" });
    void (async () => {
      let detour: DetourRoute | null = null;
      try {
        detour = await fetchRoad({
          points: [position, { ...target.point, label: target.label }],
          heading: travelHeading(position),
          locale,
          plan: startPlan,
        });
      } catch {
        detour = null;
      }
      let joinAt: Parameters<typeof spliceDetour>[0]["target"] = target;
      let offline = false;
      if (!detour) {
        const own = await fetchOfflineDetour(position, startPlan, alongKm, locale).catch(() => null);
        if (own) {
          detour = own.detour;
          joinAt = own.target;
          offline = true;
        }
      }
      const store = useRouteStore.getState();
      // The trip ended or another plan was opened meanwhile: drop the answer.
      if (store.tripPlan !== startPlan) {
        watch.current.drop();
        setStatus({ kind: "idle" });
        return;
      }
      if (!detour) {
        watch.current.settle(false, Date.now());
        setStatus({ kind: "failed" });
        return;
      }
      const next = spliceDetour({ plan: startPlan, alongKm, detour, target: joinAt });
      store.followRoad(next);
      watch.current.settle(true, Date.now());
      setStatus({ kind: "done", target: target.label, offline });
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
