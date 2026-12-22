import { haversineKm } from "@/lib/geo/haversine";
import type { StopKind, TripPlannerResult } from "@/lib/planner/types";
import type { SectionResult } from "@/lib/trip/section-control";

/**
 * What really happened on a trip, added up from the positions while trip mode
 * is open. It stays on the driver's device. Positions stop when the page is
 * closed or the phone sleeps; such holes are filled from the planned road and
 * counted in `gapMs`, so the report can say so.
 */

/** A shorter standstill is a traffic light, not a stop. */
export const STOP_MIN_MS = 5 * 60_000;
/** Moving about within this distance is still the same stop. */
const STAY_KM = 0.25;
/** Two stops this close in time and place are one (a queue that creeps on). */
const MERGE_MS = 10 * 60_000;
const MERGE_KM = 1.5;
/** A "stop" that moved further than this was a queue. */
const QUEUE_KM = 0.4;
/** Positions this far apart in time leave a hole. */
const GAP_MS = 90_000;
/** Same place before and after a hole: the car stood there. */
const GAP_SAME_PLACE_KM = 0.3;
/** Distances are added in steps of at least this, so GPS noise adds nothing. */
const STEP_KM = 0.025;
const MAX_ACCURACY_M = 100;
/** Faster than this between two positions is a GPS jump. */
const JUMP_MPS = 70;
/** Slower than walking pace over a step: standing. */
const MOVING_MPS = 1;
const SAMPLE_KM = 3;
const MAX_SAMPLES = 600;
/** Starting further than this into the plan makes a comparison with it unfair. */
const START_SLACK_KM = 3;
const ON_ROAD_M = 150;

export interface PlannedStop {
  id: string;
  name: string;
  kinds: StopKind[];
  lng: number;
  lat: number;
}

export interface RecordedStop {
  fromMs: number;
  toMs: number;
  lng: number;
  lat: number;
  /** Kilometres driven until then. */
  km: number;
  movedKm: number;
}

export interface RecordedBorder {
  id: string;
  minutes: number;
  startedAt: number;
  endedAt: number;
  reliable: boolean;
}

export interface TripRecording {
  id: string;
  startedAtMs: number;
  origin: string;
  destination: string;
  planKey: string;
  planned: {
    km: number;
    driveMin: number;
    totalMin: number;
    stops: PlannedStop[];
    /** Rough cost of this way; null when the plan's costs include a way back. */
    costEur: number | null;
    per100: number;
    energy: "fuel" | "charge";
  };
  /** False when the trip began on the way or got another plan. */
  comparable: boolean;
  km: number;
  movingMs: number;
  gapMs: number;
  gapKm: number;
  reroutes: number;
  stops: RecordedStop[];
  borders: RecordedBorder[];
  /** Average speeds between control cameras; missing in older recordings. */
  sections?: SectionResult[];
  /** Points every few kilometres, only to tell the countries apart. */
  samples: Array<[lng: number, lat: number, km: number]>;
  sampleKm: number;
  /** Where distance was last added. */
  last: { lng: number; lat: number; atMs: number; alongKm: number; road: string; onRoad: boolean } | null;
  lastFixMs: number;
  stay: { lng: number; lat: number; km: number; fromMs: number; toMs: number } | null;
}

export interface RecorderFix {
  lng: number;
  lat: number;
  atMs: number;
  accuracyM: number | null;
  /** Kilometre on the planned road, how far from it, and which road it is. */
  alongKm: number;
  offRouteM: number | null;
  road: string;
}

const isReal = (stop: TripPlannerResult["stops"][number]) =>
  !stop.optional && !stop.kinds.includes("sight");

function plannedPart(plan: TripPlannerResult): TripRecording["planned"] {
  const route = plan.route;
  const wall = (Date.parse(route.arrive_at ?? "") - Date.parse(plan.depart_at)) / 60_000;
  return {
    km: route.distance_km,
    driveMin: route.duration_min,
    totalMin: Number.isFinite(wall) && wall > 0 ? Math.round(wall) : route.total_min,
    stops: plan.stops.filter(isReal).map((stop) => ({
      id: stop.id,
      name: stop.place_name ?? stop.title,
      kinds: stop.kinds,
      lng: stop.coords.lng,
      lat: stop.coords.lat,
    })),
    costEur: plan.return_at ? null : (plan.costs?.total_eur ?? null),
    per100: plan.vehicle.consumption_per_100,
    energy: plan.vehicle.energy,
  };
}

export function startRecording(plan: TripPlannerResult, startedAtMs: number): TripRecording {
  return {
    id: `trip-${startedAtMs}`,
    startedAtMs,
    origin: plan.route.origin.label,
    destination: plan.route.destination.label,
    planKey: plan.generated_at,
    planned: plannedPart(plan),
    comparable: true,
    km: 0,
    movingMs: 0,
    gapMs: 0,
    gapKm: 0,
    reroutes: 0,
    stops: [],
    borders: [],
    sections: [],
    samples: [],
    sampleKm: SAMPLE_KM,
    last: null,
    lastFixMs: startedAtMs,
    stay: null,
  };
}

export class TripRecorder {
  constructor(readonly data: TripRecording) {}

  /** A new road counts as one; another plan changes the destination. */
  follow(plan: TripPlannerResult): void {
    const data = this.data;
    if (plan.generated_at !== data.planKey) {
      data.planKey = plan.generated_at;
      data.comparable = false;
      data.destination = plan.route.destination.label;
      const next = plannedPart(plan);
      const known = new Set(next.stops.map((stop) => stop.id));
      data.planned = {
        ...next,
        stops: [...data.planned.stops.filter((stop) => !known.has(stop.id)), ...next.stops],
      };
    }
    data.reroutes = Math.max(data.reroutes, plan.route.reroute_count ?? 0);
  }

  border(border: RecordedBorder): void {
    if (border.startedAt < this.data.startedAtMs) return;
    if (this.data.borders.some((row) => row.startedAt === border.startedAt)) return;
    this.data.borders.push(border);
  }

  section(result: SectionResult): void {
    (this.data.sections ??= []).push(result);
  }

  observe(fix: RecorderFix): void {
    const data = this.data;
    if ((fix.accuracyM ?? 0) > MAX_ACCURACY_M) return;
    const onRoad = fix.offRouteM != null && fix.offRouteM <= ON_ROAD_M;
    const here = { lng: fix.lng, lat: fix.lat, atMs: fix.atMs, alongKm: fix.alongKm, road: fix.road, onRoad };
    const last = data.last;
    if (!last) {
      if (fix.alongKm > START_SLACK_KM || !onRoadOrNearStart(fix)) data.comparable = false;
      data.last = here;
      data.lastFixMs = fix.atMs;
      data.stay = { lng: fix.lng, lat: fix.lat, km: 0, fromMs: fix.atMs, toMs: fix.atMs };
      data.samples.push([fix.lng, fix.lat, 0]);
      return;
    }
    if (fix.atMs <= data.lastFixMs) return;

    const silent = fix.atMs - data.lastFixMs;
    const straight = haversineKm(last, fix);
    if (silent > GAP_MS) {
      if (straight >= GAP_SAME_PLACE_KM) {
        const km = this.roadKm(here, straight);
        const plannedKmh = Math.max(20, data.planned.km / Math.max(1 / 60, data.planned.driveMin / 60));
        data.km += km;
        data.gapKm += km;
        data.gapMs += silent;
        data.movingMs += Math.min(silent, (km / plannedKmh) * 3_600_000);
        this.moveTo(here);
        return;
      }
    } else {
      const step = Math.max(STEP_KM, Math.min(fix.accuracyM ?? 0, 60) / 1000);
      const elapsed = fix.atMs - last.atMs;
      if ((straight * 1000) / (elapsed / 1000) > JUMP_MPS) return;
      if (straight >= step) {
        data.km += straight;
        if ((straight * 1000) / (elapsed / 1000) >= MOVING_MPS) data.movingMs += elapsed;
        this.moveTo(here);
        return;
      }
    }
    data.lastFixMs = fix.atMs;
    if (data.stay) data.stay.toMs = fix.atMs;
  }

  /** Kilometres over a hole: by the planned road when both ends are on it. */
  private roadKm(here: NonNullable<TripRecording["last"]>, straight: number): number {
    const last = this.data.last!;
    if (last.onRoad && here.onRoad && last.road === here.road) {
      const along = here.alongKm - last.alongKm;
      if (along >= straight * 0.95 && along <= straight * 4 + 5) return along;
    }
    return straight;
  }

  private moveTo(here: NonNullable<TripRecording["last"]>): void {
    const data = this.data;
    const stay = data.stay;
    if (stay && haversineKm(stay, here) <= STAY_KM) {
      stay.toMs = here.atMs;
    } else {
      this.closeStay();
      data.stay = { lng: here.lng, lat: here.lat, km: data.km, fromMs: here.atMs, toMs: here.atMs };
    }
    data.last = here;
    data.lastFixMs = here.atMs;
    const sampled = data.samples.at(-1)?.[2] ?? 0;
    if (data.km - sampled >= data.sampleKm) {
      data.samples.push([here.lng, here.lat, data.km]);
      if (data.samples.length > MAX_SAMPLES) {
        data.samples = data.samples.filter((_, index) => index % 2 === 0);
        data.sampleKm *= 2;
      }
    }
  }

  private closeStay(): void {
    const stay = this.data.stay;
    if (!stay || stay.toMs - stay.fromMs < STOP_MIN_MS) return;
    const previous = this.data.stops.at(-1);
    if (
      previous &&
      stay.fromMs - previous.toMs <= MERGE_MS &&
      stay.km - previous.km <= MERGE_KM + previous.movedKm
    ) {
      previous.movedKm = stay.km - previous.km;
      previous.toMs = stay.toMs;
      return;
    }
    this.data.stops.push({
      fromMs: stay.fromMs,
      toMs: stay.toMs,
      lng: stay.lng,
      lat: stay.lat,
      km: stay.km,
      movedKm: 0,
    });
  }
}

/** Within a kilometre of the road the position says where on it the driver is. */
function onRoadOrNearStart(fix: RecorderFix): boolean {
  return fix.offRouteM == null || fix.offRouteM <= START_SLACK_KM * 1000;
}

export const isQueue = (stop: RecordedStop): boolean => stop.movedKm > QUEUE_KM;
