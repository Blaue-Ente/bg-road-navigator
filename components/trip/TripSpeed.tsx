"use client";

import { useEffect, useState } from "react";
import { TriangleAlert } from "lucide-react";
import { useMessages } from "@/components/i18n/LocaleProvider";
import { useSpeedLimit } from "@/components/trip/useSpeedLimit";
import { haversineKm } from "@/lib/geo/haversine";
import { formatTemplate } from "@/lib/i18n/format-template";
import type { TripPlannerResult } from "@/lib/planner/types";
import { useSettingsStore } from "@/lib/stores/settings.store";
import { useTripSessionStore } from "@/lib/stores/trip-session.store";
import { OverLimitWatch } from "@/lib/trip/over-limit";
import { beep } from "@/lib/voice/beep";
import {
  isOverLimit,
  shownLimit,
  SPEED_STALE_MS,
  speedKmh,
  type SpeedFix,
} from "@/lib/trip/speed-limits";

/**
 * The speed now, the posted limit when the map knows it, and "dangerous
 * stretch" while the driver is in one. Red numbers: over the limit.
 */
export function TripSpeed({
  plan,
  alongKm,
  onRoad,
  position,
}: {
  plan: TripPlannerResult;
  alongKm: number;
  onRoad: boolean;
  position: SpeedFix | null;
}) {
  const m = useMessages();
  const shown = useSettingsStore((state) => state.speedAids);
  const danger = useTripSessionStore((state) => state.danger);
  const limit = shownLimit(useSpeedLimit({ plan, alongKm, onRoad, off: !shown }), plan.truck != null);
  const [fixes, setFixes] = useState<{ now: SpeedFix | null; before: SpeedFix | null }>({
    now: position,
    before: null,
  });
  if (fixes.now !== position) setFixes({ now: position, before: fixes.now });
  const [staleAt, setStaleAt] = useState<number | null>(null);
  const at = position?.at ?? null;
  useEffect(() => {
    if (at == null) return;
    const timer = window.setTimeout(() => setStaleAt(at), SPEED_STALE_MS);
    return () => window.clearTimeout(timer);
  }, [at]);

  const speed =
    at == null || staleAt === at
      ? null
      : speedKmh(position, fixes.now === position ? fixes.before : fixes.now, haversineKm);
  const over = isOverLimit(speed, limit);
  const speedSound = useSettingsStore((state) => state.speedSound);
  const setOverLimit = useTripSessionStore((state) => state.setOverLimit);
  const [watch] = useState(() => new OverLimitWatch());
  useEffect(() => {
    const seen = watch.observe({ speed, limit, atMs: at ?? 0 });
    setOverLimit(seen.over ? limit : null);
    if (seen.sound && speedSound) beep();
  }, [watch, speed, limit, at, speedSound, setOverLimit]);
  useEffect(() => () => setOverLimit(null), [setOverLimit]);
  const inDanger = danger?.inside === true;

  return (
    <div className="flex min-w-0 items-center gap-2">
      {shown ? <div
        data-trip-speed
        role="img"
        aria-label={
          speed == null
            ? m.trip.speedUnknown
            : formatTemplate(m.trip.speedNow, { speed: String(speed), unit: m.units.kmSlashH })
        }
        className={`grid h-16 w-16 shrink-0 place-content-center rounded-full border-4 text-center shadow-lg ${
          over
            ? "border-[#b91c1c] bg-[#b91c1c] text-white"
            : `bg-[var(--waze-surface)] text-[var(--waze-text)] ${
                inDanger ? "border-[#ea580c]" : "border-[var(--waze-border)]"
              }`
        }`}
      >
        <span className="text-2xl font-bold leading-none">{speed ?? "–"}</span>
        <span className="mt-0.5 text-xs leading-none">{m.units.kmSlashH}</span>
      </div> : null}
      {limit != null ? (
        <div
          data-speed-limit={limit}
          role="img"
          aria-label={formatTemplate(m.trip.speedLimit, {
            speed: String(limit),
            unit: m.units.kmSlashH,
          })}
          className="relative grid h-14 w-14 shrink-0 place-items-center rounded-full border-[6px] border-[#c8102e] bg-white text-xl font-bold leading-none text-black shadow-lg"
        >
          {limit}
          <span className="absolute -bottom-3 rounded-full bg-[#1f2937] px-1.5 py-0.5 text-xs font-semibold leading-none text-white">
            {m.trip.beta}
          </span>
        </div>
      ) : null}
      {inDanger ? (
        <p
          data-danger-chip
          className="flex min-w-0 items-center gap-1.5 rounded-2xl bg-[#c2410c] px-3 py-2 text-sm font-bold leading-tight text-white shadow-lg"
        >
          <TriangleAlert className="h-5 w-5 shrink-0" aria-hidden />
          <span className="min-w-0">
            {danger.zone.kind === "hazard" ? m.trip.dangerHazard : m.trip.dangerZone}
          </span>
        </p>
      ) : null}
    </div>
  );
}
