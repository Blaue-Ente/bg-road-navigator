import type { PlanStop } from "@/lib/planner/types";
import type { TurnPoint } from "@/lib/trip/next-turn";
import type { RouteManeuver } from "@/types/route.types";

/**
 * What the voice says and when. Pure: it returns the names of the recorded
 * phrases (`scripts/voice/phrases.json`), `lib/voice/player.ts` plays them.
 */
export type VoiceClip =
  | "d2000" | "d1500" | "d1000" | "d800" | "d500" | "d400" | "d300" | "d200" | "d100"
  | "left" | "right" | "slight-left" | "slight-right" | "sharp-left" | "sharp-right"
  | "uturn" | "keep-left" | "keep-right" | "straight" | "exit-right" | "exit-left"
  | "ramp" | "merge" | "roundabout"
  | "exit-1" | "exit-2" | "exit-3" | "exit-4" | "exit-5" | "exit-6"
  | "then"
  | "stop-rest" | "stop-fuel" | "stop-charge" | "stop-night" | "destination"
  | "start" | "arrived" | "rerouting" | "rerouted" | "rest"
  | "danger" | "hazard" | "section";

export interface VoiceMessage {
  clips: VoiceClip[];
  /** Must be heard now: cuts off whatever is being said. */
  urgent: boolean;
}

const DISTANCES: ReadonlyArray<readonly [number, VoiceClip]> = [
  [2000, "d2000"],
  [1500, "d1500"],
  [1000, "d1000"],
  [800, "d800"],
  [500, "d500"],
  [400, "d400"],
  [300, "d300"],
  [200, "d200"],
  [100, "d100"],
];

/** The recorded distance closest to the real one; null when it is too near to say. */
export function distanceClip(metres: number): VoiceClip | null {
  if (metres < 70) return null;
  let best = DISTANCES[0]!;
  for (const row of DISTANCES) {
    // By ratio: 1,250 m is nearer to "one and a half" than to "one".
    if (Math.abs(Math.log(metres / row[0])) < Math.abs(Math.log(metres / best[0]))) best = row;
  }
  return best[1];
}

/** The spoken move for a maneuver; null when the driver need not be told. */
export function moveClip(maneuver: RouteManeuver): VoiceClip | null {
  const { type } = maneuver;
  const modifier = maneuver.modifier ?? "";
  const side = modifier.includes("left") ? "left" : modifier.includes("right") ? "right" : null;
  if (type === "arrive" || type === "exit roundabout" || type === "exit rotary") return null;
  if (type === "roundabout" || type === "rotary") {
    const exit = maneuver.exit ?? 0;
    return exit >= 1 && exit <= 6 ? (`exit-${exit}` as VoiceClip) : "roundabout";
  }
  if (modifier === "uturn") return "uturn";
  if (type === "merge") return "merge";
  if (type === "fork") return side ? `keep-${side}` : "straight";
  if (type === "off ramp") return side ? `exit-${side}` : "ramp";
  if (type === "on ramp" && !side) return "ramp";
  if (!side) return modifier === "straight" ? "straight" : null;
  if (modifier.startsWith("slight")) return `slight-${side}`;
  if (modifier.startsWith("sharp")) return `sharp-${side}`;
  return side;
}

interface Stages {
  /** Told ahead at these distances, furthest first. */
  ahead: number[];
  /** Said without a distance: do it now. */
  now: number;
}

/** How early a move is spoken: motorway, main road, town. */
export function stagesFor(speedMps: number): Stages {
  if (speedMps >= 22) return { ahead: [2000, 800], now: 230 };
  if (speedMps >= 14) return { ahead: [800, 300], now: 120 };
  return { ahead: [300], now: 55 };
}

/** The next move follows this soon after: say both together. */
const THEN_SECONDS = 9;
const STOP_AHEAD_FAST_M = 2000;
const STOP_AHEAD_M = 1000;

function stopClip(stop: PlanStop): VoiceClip {
  if (stop.kinds.includes("overnight")) return "stop-night";
  if (stop.kinds.includes("charge")) return "stop-charge";
  if (stop.kinds.includes("fuel")) return "stop-fuel";
  return "stop-rest";
}

export interface GuideInput {
  turns: TurnPoint[];
  stops: PlanStop[];
  alongKm: number;
  totalKm: number;
  /** Metres per second from the device, or the planned average. */
  speedMps: number;
  /** Clearly off the planned road: its turns mean nothing. */
  offRoute: boolean;
}

/**
 * Remembers what was said on this road. One message at most per position, the
 * nearest move first. A new road (`reset`) starts afresh and tells the first
 * move at once.
 */
export class VoiceGuide {
  /** Smallest stage already spoken, by turn. */
  private spoken = new Map<string, number>();
  private saidStops = new Set<string>();
  private saidEnd = false;
  private announceNext = false;

  reset(): void {
    this.spoken.clear();
    this.announceNext = true;
  }

  observe(input: GuideInput): VoiceMessage | null {
    if (input.offRoute) return null;
    return this.turn(input) ?? this.stop(input);
  }

  private turn(input: GuideInput): VoiceMessage | null {
    const { alongKm, speedMps } = input;
    const ahead = input.turns.filter(
      (turn) => turn.atKm > alongKm + 0.005 && moveClip(turn.maneuver) != null
    );
    const next = ahead[0];
    if (!next) {
      this.announceNext = false;
      return null;
    }
    const move = moveClip(next.maneuver)!;
    const key = turnKey(next);
    const distanceM = (next.atKm - alongKm) * 1000;
    const last = this.spoken.get(key) ?? Infinity;
    const { ahead: early, now } = stagesFor(speedMps);

    if (distanceM <= now) {
      this.announceNext = false;
      if (last <= 0) return null;
      this.spoken.set(key, 0);
      const clips: VoiceClip[] = [move];
      const after = ahead[1];
      if (after && (after.atKm - next.atKm) * 1000 <= Math.max(120, speedMps * THEN_SECONDS)) {
        clips.push("then", moveClip(after.maneuver)!);
        // Already told ahead; it still gets its own "now".
        this.spoken.set(turnKey(after), 1);
      }
      return { clips, urgent: true };
    }

    // Merging is said only when it happens; it needs no preparation.
    if (move === "merge") return null;
    const stage = early.filter((metres) => distanceM <= metres).at(-1);
    const due = stage != null && stage < last;
    const first = this.announceNext && last === Infinity && distanceM <= 2300;
    this.announceNext = false;
    if (!due && !first) return null;
    // Told a little before the first stage: that stage is then done too.
    const told = stage ?? (distanceM <= early[0]! * 1.3 ? early[0]! : early[0]! + 1);
    this.spoken.set(key, told);
    // So close to "now" that saying it twice in a row would only confuse.
    if (distanceM < now * 1.5) return null;
    // The car moves on while the phrase is spoken.
    const distance = distanceClip(distanceM - speedMps);
    return { clips: distance ? [distance, move] : [move], urgent: false };
  }

  private stop(input: GuideInput): VoiceMessage | null {
    const reach = input.speedMps >= 22 ? STOP_AHEAD_FAST_M : STOP_AHEAD_M;
    const near = input.stops
      .filter((stop) => !stop.optional && !stop.kinds.includes("sight"))
      .find((stop) => {
        const metres = (stop.distance_from_start_km - input.alongKm) * 1000;
        return metres > 150 && metres <= reach && !this.saidStops.has(stop.id);
      });
    if (near) {
      this.saidStops.add(near.id);
      const metres = (near.distance_from_start_km - input.alongKm) * 1000;
      return { clips: [distanceClip(metres)!, stopClip(near)], urgent: false };
    }
    const endM = (input.totalKm - input.alongKm) * 1000;
    if (!this.saidEnd && endM > 150 && endM <= reach) {
      this.saidEnd = true;
      return { clips: [distanceClip(endM)!, "destination"], urgent: false };
    }
    return null;
  }
}

function turnKey(turn: TurnPoint): string {
  return turn.atKm.toFixed(3);
}
