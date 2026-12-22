import type { PlanStop } from "@/lib/planner/types";
import type { TurnPoint } from "@/lib/trip/next-turn";

export type DeckCard =
  | {
      kind: "turn";
      id: string;
      turn: TurnPoint;
      distanceM: number;
      etaMs: number;
      /** Close enough that this is the move to make now. */
      urgent: boolean;
    }
  | {
      kind: "stop";
      id: string;
      stop: PlanStop;
      distanceM: number;
      etaMs: number;
    }
  | {
      kind: "destination";
      id: string;
      label: string;
      distanceM: number;
      etaMs: number;
    };

/** How early a turn comes to the front, by speed: motorway, main road, town. */
export function announceDistanceM(speedMps: number | null): number {
  const speed = speedMps ?? 0;
  if (speed >= 22) return 2000;
  if (speed >= 14) return 800;
  return 300;
}

/** Inside this distance a turn is the move to make now. */
export function urgentDistanceM(speedMps: number | null): number {
  const speed = speedMps ?? 0;
  if (speed >= 22) return 500;
  if (speed >= 14) return 250;
  return 120;
}

const MAX_TURNS = 3;
const MAX_STOPS = 2;

/**
 * The cards to show while driving, most urgent first. A turn comes to the
 * front only once it is near enough for the speed (about 2 km on a
 * motorway, 300 m in town); before that the next stop leads and the coming
 * turns wait behind it.
 */
export function buildDeck(input: {
  turns: TurnPoint[] | null;
  stops: PlanStop[];
  alongKm: number;
  totalKm: number;
  destinationLabel: string;
  nowMs: number;
  /** Planned average speed, for the stop and destination times. */
  plannedKmh: number;
  /** When a road kilometre is reached, by the pace of the road and the stops before it. */
  etaAt?: (km: number) => number;
  /** Current speed from the device, for the turn times; null when unknown. */
  speedMps: number | null;
}): DeckCard[] {
  const { alongKm, nowMs } = input;
  const plannedMps = Math.max(5, (input.plannedKmh * 1000) / 3600);
  const reached = (km: number, distanceM: number) =>
    input.etaAt?.(km) ?? nowMs + (distanceM / plannedMps) * 1000;
  const turnMps =
    input.speedMps != null && input.speedMps > 5 ? input.speedMps : plannedMps;

  const turns: DeckCard[] = (input.turns ?? [])
    .filter((turn) => turn.atKm > alongKm + 0.02 && turn.maneuver.type !== "arrive")
    .slice(0, MAX_TURNS)
    .map((turn) => {
      const distanceM = Math.round((turn.atKm - alongKm) * 1000);
      return {
        kind: "turn" as const,
        id: `turn-${turn.atKm.toFixed(3)}`,
        turn,
        distanceM,
        etaMs: nowMs + (distanceM / turnMps) * 1000,
        urgent: distanceM <= urgentDistanceM(input.speedMps),
      };
    });

  const stops: DeckCard[] = input.stops
    .filter((stop) => !stop.optional && !stop.kinds.includes("sight"))
    .filter((stop) => stop.distance_from_start_km > alongKm + 0.4)
    .sort((a, b) => a.distance_from_start_km - b.distance_from_start_km)
    .slice(0, MAX_STOPS)
    .map((stop) => {
      const distanceM = Math.round((stop.distance_from_start_km - alongKm) * 1000);
      return {
        kind: "stop" as const,
        id: `stop-${stop.id}`,
        stop,
        distanceM,
        etaMs: reached(stop.distance_from_start_km, distanceM),
      };
    });

  const destinationM = Math.max(0, Math.round((input.totalKm - alongKm) * 1000));
  const destination: DeckCard = {
    kind: "destination",
    id: "destination",
    label: input.destinationLabel,
    distanceM: destinationM,
    etaMs: reached(input.totalKm, destinationM),
  };

  const lead = stops[0] ?? destination;
  const rest = [...turns, ...stops.slice(1), ...(stops.length ? [destination] : [])];
  const announce = announceDistanceM(input.speedMps);
  const firstTurn = turns[0];
  if (firstTurn && firstTurn.distanceM <= announce && firstTurn.distanceM < lead.distanceM) {
    return [
      firstTurn,
      lead,
      ...rest
        .filter((card) => card !== firstTurn)
        .sort((a, b) => a.distanceM - b.distanceM),
    ];
  }
  return [lead, ...rest.sort((a, b) => a.distanceM - b.distanceM)];
}
