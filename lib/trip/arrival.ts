import { haversineKm } from "@/lib/geo/haversine";
import type { GeoPoint } from "@/types/route.types";

/** This close to the end of the road, or to the chosen place, is "there". */
const THERE_M = 60;
const THERE_MAX_M = 100;
const THERE_FIXES = 2;
/** Parked a little way off: the address is in a yard, the car park is behind it. */
const PARKED_NEAR_M = 400;
const PARKED_NEAR_MS = 90_000;
/** Parked somewhere in the town whose centre was the destination. */
const PARKED_TOWN_M = 3_000;
const PARKED_TOWN_MS = 5 * 60_000;
/** Moves smaller than this are GPS noise around a parked car. */
const STILL_M = 40;
/** Driving on from where the car was taken for parked. */
const DROVE_ON_M = 120;
/** The trip has to have been this far from its end before it can end. */
const AWAY_KM = 0.5;

/** "there": at the end point. "near": parked close to it, so probably arrived. */
export type Arrival = "there" | "near";

export interface ArrivalObservation {
  position: GeoPoint;
  /** Time of this position. */
  atMs: number;
  /** The clock; phones send no new positions while the car stands still. */
  nowMs: number;
  accuracyM?: number | null;
  remainingKm: number;
  /** Last point of the planned road. */
  roadEnd: GeoPoint;
  destination: GeoPoint;
  totalKm: number;
}

/**
 * Notices that the trip has reached its end. At the end point it is sure at
 * once; parked near it (a car park, the next street, another part of the
 * town) it waits a while, and takes it back when the car drives on.
 */
export class ArrivalWatch {
  private away = false;
  private leastRemainingKm = Infinity;
  private nearFixes = 0;
  private lastFixMs = -1;
  private still: { point: GeoPoint; since: number } | null = null;
  private arrived: { kind: Arrival; point: GeoPoint } | null = null;
  /** "Still driving" was tapped here: nothing until the car has moved on. */
  private dismissedAt: GeoPoint | null = null;

  observe(input: ArrivalObservation): Arrival | null {
    const { position, atMs } = input;
    const toEndM =
      Math.min(haversineKm(position, input.roadEnd), haversineKm(position, input.destination)) *
      1000;
    if (this.arrived) {
      if (this.arrived.kind === "near" && haversineKm(position, this.arrived.point) * 1000 > DROVE_ON_M) {
        this.arrived = null;
        this.still = null;
      } else {
        return this.arrived.kind;
      }
    }
    const accuracy = input.accuracyM ?? 0;
    if (accuracy > 150) return null;

    // A round trip starts at its own end; it can only end after having left.
    if (toEndM > Math.min(AWAY_KM, input.totalKm / 2) * 1000) this.away = true;
    if (!this.away) return null;
    this.leastRemainingKm = Math.min(this.leastRemainingKm, input.remainingKm);

    if (this.dismissedAt) {
      if (haversineKm(position, this.dismissedAt) * 1000 < DROVE_ON_M) return null;
      this.dismissedAt = null;
      this.still = null;
      this.nearFixes = 0;
    }

    const newFix = atMs !== this.lastFixMs;
    this.lastFixMs = atMs;
    if (!this.still || haversineKm(position, this.still.point) * 1000 > Math.max(STILL_M, accuracy)) {
      this.still = { point: position, since: atMs };
    }

    const there = Math.min(THERE_MAX_M, Math.max(THERE_M, accuracy * 1.5));
    if (toEndM <= there && this.leastRemainingKm <= 1) {
      if (newFix) this.nearFixes += 1;
      if (this.nearFixes >= THERE_FIXES) this.arrived = { kind: "there", point: position };
    } else {
      this.nearFixes = 0;
      const stillMs = Math.max(atMs, input.nowMs) - this.still.since;
      if (
        (toEndM <= PARKED_NEAR_M && this.leastRemainingKm <= 1 && stillMs >= PARKED_NEAR_MS) ||
        (toEndM <= PARKED_TOWN_M && this.leastRemainingKm <= 5 && stillMs >= PARKED_TOWN_MS)
      ) {
        this.arrived = { kind: "near", point: position };
      }
    }
    return this.arrived?.kind ?? null;
  }

  /** After a pause the time stood still does not mean the trip has ended. */
  rested(): void {
    this.still = null;
  }

  /** The driver says the trip goes on. */
  dismiss(position: GeoPoint | null): void {
    this.arrived = null;
    this.nearFixes = 0;
    this.still = null;
    this.dismissedAt = position;
  }
}
