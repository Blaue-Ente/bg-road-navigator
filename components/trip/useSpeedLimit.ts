"use client";

import { useEffect, useMemo, useState } from "react";
import { hasOfflineMap } from "@/lib/offline/flag";
import type { TripPlannerResult } from "@/lib/planner/types";
import { routeTrack } from "@/lib/trip/route-track";
import { chunkLine, chunksFor, limitAt, type LimitRange } from "@/lib/trip/speed-limits";

async function keptLimits(line: string): Promise<LimitRange[] | null> {
  if (!hasOfflineMap()) return null;
  try {
    const { listPacks } = await import("@/lib/offline/db");
    return (await listPacks()).find((pack) => pack.limits[line])?.limits[line] ?? null;
  } catch {
    return null;
  }
}

const RETRY_MS = 60_000;
const MAX_TRIES = 3;

interface Piece {
  startKm: number;
  ranges: LimitRange[] | null;
  tries: number;
  nextTryMs: number;
  busy: boolean;
}

/** Set once the server said it has no source for limits: do not ask again. */
let unavailable = false;

/**
 * The posted limit where the driver is, or null when the map does not know
 * it. The road's limits are fetched piece by piece while driving.
 */
export function useSpeedLimit(input: {
  plan: TripPlannerResult;
  alongKm: number;
  onRoad: boolean;
  /** Switched off in Settings: nothing is asked for either. */
  off: boolean;
}): number | null {
  const { plan, alongKm, onRoad, off } = input;
  const roadKm = Math.max(1, plan.route.distance_km);
  const line = plan.route.geometry.coordinates as unknown as Array<[number, number]>;
  // A new road has other limits.
  const pieces = useMemo(() => ({ line, byChunk: new Map<number, Piece>() }), [line]);
  const [, setLoaded] = useState(0);
  const step = Math.floor(alongKm);

  useEffect(() => {
    if (off || unavailable || line.length < 2) return;
    const track = routeTrack(line, roadKm);
    const now = Date.now();
    for (const chunk of chunksFor(step, roadKm)) {
      const known = pieces.byChunk.get(chunk);
      if (known && (known.busy || known.ranges || known.tries >= MAX_TRIES || now < known.nextTryMs)) {
        continue;
      }
      const part = chunkLine(track, chunk);
      if (!part) continue;
      const piece: Piece = known ?? { startKm: part.startKm, ranges: null, tries: 0, nextTryMs: 0, busy: false };
      piece.busy = true;
      piece.tries += 1;
      piece.nextTryMs = now + RETRY_MS;
      pieces.byChunk.set(chunk, piece);
      void fetch(`/api/speed-limits?line=${encodeURIComponent(part.line)}`)
        .then(async (response) => {
          if (!response.ok) return;
          const body = (await response.json()) as { available: boolean; ranges: LimitRange[] };
          if (!body.available) unavailable = true;
          piece.ranges = body.ranges;
          setLoaded((count) => count + 1);
        })
        .catch(async () => {
          // No connection: the limits kept with the offline package, if any.
          const kept = await keptLimits(part.line);
          if (!kept) return;
          piece.ranges = kept;
          setLoaded((count) => count + 1);
        })
        .finally(() => {
          piece.busy = false;
        });
    }
  }, [pieces, line, roadKm, step, off]);

  if (!onRoad || off) return null;
  for (const piece of pieces.byChunk.values()) {
    const limit = piece.ranges ? limitAt(piece.ranges, alongKm - piece.startKm) : null;
    if (limit != null) return limit;
  }
  return null;
}
