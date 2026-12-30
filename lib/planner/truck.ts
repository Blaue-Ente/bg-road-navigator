import { z } from "zod";
import type { TripPreferences } from "@/lib/planner/preferences";

/**
 * Truck mode (beta): the vehicle's size and weight, sent with a plan. The
 * road is then asked for with Valhalla's truck costing, the day follows the
 * EU driving and rest times (Regulation (EC) No 561/2006) and the plan warns
 * about weekend and holiday driving bans.
 */
export const TruckProfileSchema = z.object({
  /** Gross vehicle weight in tonnes (with the trailer). */
  weight_t: z.number().finite().min(3.5).max(60),
  /** Heaviest axle in tonnes. */
  axle_load_t: z.number().finite().min(1).max(20).optional(),
  height_m: z.number().finite().min(2).max(5),
  width_m: z.number().finite().min(1.5).max(3.5).optional(),
  length_m: z.number().finite().min(4).max(30).optional(),
  axles: z.number().int().min(2).max(10).optional(),
  hazmat: z.boolean().optional(),
  /** Litres per 100 km; a 40 t articulated lorry uses about 30. */
  consumption_per_100: z.number().finite().min(10).max(80).optional(),
  tank_l: z.number().finite().min(100).max(1500).optional(),
});

export type TruckProfile = z.infer<typeof TruckProfileSchema>;

export const DEFAULT_TRUCK: Required<TruckProfile> = {
  weight_t: 40,
  axle_load_t: 11.5,
  height_m: 4,
  width_m: 2.55,
  length_m: 16.5,
  axles: 5,
  hazmat: false,
  consumption_per_100: 30,
  tank_l: 600,
};

export function resolveTruck(input: TruckProfile): Required<TruckProfile> {
  return {
    ...DEFAULT_TRUCK,
    ...Object.fromEntries(
      Object.entries(input).filter(([, value]) => value !== undefined)
    ),
  } as Required<TruckProfile>;
}

/** EU driving and rest times for one driver (Regulation (EC) No 561/2006). */
export const TRUCK_RULES = {
  /** A 45-minute break after at most 4 h 30 of driving (Art. 7). */
  breakAfterMin: 270,
  breakMin: 45,
  /** Daily driving at most 9 h, 10 h at most twice a week (Art. 6(1)). */
  dailyDrivingMin: 9 * 60,
  /** Daily rest 11 h, reducible to 9 h at most three times between weekly rests (Art. 8). */
  dailyRestMin: 11 * 60,
  /** Weekly driving at most 56 h, 90 h in two weeks (Art. 6(2), 6(3)). */
  weeklyDrivingMin: 56 * 60,
  /** A weekly rest (45 h, or 24 h reduced) after at most six 24-hour periods (Art. 8(6)). */
  daysBeforeWeeklyRest: 6,
} as const;

/** Lorries are held to about 80-90 km/h; the car router's times are slowed to this average. */
export const TRUCK_SPEED_KMH = 80;

/**
 * The driver's own choices that do not fit a truck are replaced: breaks and
 * the driving day follow the regulation, one driver, no scenic road.
 */
export function truckPreferences(prefs: TripPreferences): TripPreferences {
  return {
    ...prefs,
    break_every_min: TRUCK_RULES.breakAfterMin,
    break_exact: true,
    max_driving_hours: TRUCK_RULES.dailyDrivingMin / 60,
    overnight: true,
    with_children: false,
    children_ages: [],
    car_comfort: "roomy",
    drivers: 1,
    night_mode: "sleep",
    pace: "fast",
    with_pet: false,
    stay_budget_eur: null,
  };
}

/** The longer day the regulation allows at most twice a week (Art. 6(1)). */
export const EXTENDED_DAY_MIN = 10 * 60;

/**
 * Driving minutes of each day of a plan: the days are split at the overnight
 * stops (each stop's `driving_min` counts from the departure).
 */
export function drivingPerDay(
  totalDrivingMin: number,
  stops: Array<{ kinds: string[]; driving_min: number; optional?: boolean }>
): number[] {
  const cuts = stops
    .filter((stop) => !stop.optional && stop.kinds.includes("overnight"))
    .map((stop) => stop.driving_min)
    .sort((a, b) => a - b);
  const days: number[] = [];
  let from = 0;
  for (const cut of [...cuts, totalDrivingMin]) {
    days.push(Math.max(0, Math.round(cut - from)));
    from = cut;
  }
  return days;
}

/** Preferences a truck plan replaces; the rest (tolls, ferries, borders…) stay. */
const REPLACED = [
  "break_every_min",
  "break_exact",
  "max_driving_hours",
  "overnight",
  "with_children",
  "children_ages",
  "car_comfort",
  "drivers",
  "night_mode",
  "pace",
  "with_pet",
  "stay_budget_eur",
] as const satisfies ReadonlyArray<keyof TripPreferences>;

/**
 * A saved truck trip's preferences for the form: the choices the truck rules
 * replaced come from `base` (the driver's own), so switching the truck off
 * does not leave the car with 4 h 30 between breaks.
 */
export function formPreferencesFromTruck(
  saved: TripPreferences,
  base: TripPreferences
): TripPreferences {
  return {
    ...saved,
    ...Object.fromEntries(REPLACED.map((key) => [key, base[key]])),
  } as TripPreferences;
}
