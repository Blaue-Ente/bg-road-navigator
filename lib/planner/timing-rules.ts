/**
 * How long stops take and how long the night is. Cars use the defaults; a
 * truck plan (`lib/planner/truck.ts`) runs with the EU driving and rest times.
 * Client-safe: the server sets the rules for one plan through
 * `lib/planner/timing-context.ts` (AsyncLocalStorage), so concurrent plans on
 * one server never see each other's rules.
 */
export interface TimingRules {
  kind: "car" | "truck";
  restMin: number;
  fuelMin: number;
  combinedMin: number;
  /** Minutes of sleep aimed for at an overnight stop. */
  sleepAimMin: number;
  /** Sleep follows the 22:00-05:00 night window (cars) or is a fixed rest (trucks). */
  nightWindow: boolean;
}

export const CAR_TIMING: TimingRules = {
  kind: "car",
  restMin: 15,
  fuelMin: 15,
  combinedMin: 25,
  sleepAimMin: 8 * 60,
  nightWindow: true,
};

/** Regulation (EC) No 561/2006: 45-minute breaks and an 11-hour daily rest. */
export const TRUCK_TIMING: TimingRules = {
  kind: "truck",
  restMin: 45,
  fuelMin: 45,
  combinedMin: 45,
  sleepAimMin: 11 * 60,
  nightWindow: false,
};

let provider: () => TimingRules = () => CAR_TIMING;

export function timingRules(): TimingRules {
  return provider();
}

export function setTimingProvider(next: () => TimingRules): void {
  provider = next;
}
