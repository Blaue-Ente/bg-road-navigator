import { countryCodeAtPoint } from "@/lib/geo/countries-along-route";
import { haversineKm } from "@/lib/geo/haversine";
import {
  DEFAULT_TRIP_PREFERENCES,
  type TripPreferences,
} from "@/lib/planner/preferences";
import type { RoutePoint } from "@/types/route.types";

/** A trip between countries, or one that stays inside a single country. */
export type TripScope = "abroad" | "domestic";

/** Ends closer than this (straight line) are a trip of one day: nothing about nights is asked. */
export const ONE_DAY_LINE_KM = 400;

type Place = Pick<RoutePoint, "coords" | "countryCode">;

function countryOf(place: Place): string | null {
  return (
    place.countryCode?.toUpperCase() ??
    countryCodeAtPoint(place.coords.lng, place.coords.lat)
  );
}

export interface TripScopeState {
  scope: TripScope;
  /** The one country of the trip; null while it is not known or there are several. */
  country: string | null;
  /** The driver asked for one country, but the places lie in different ones. */
  conflict: boolean;
  /** A domestic trip that fits in a day. */
  oneDay: boolean;
  /** The pair the driver's own choice belongs to. */
  key: string;
}

/**
 * The places decide as soon as both ends are known; before that the driver's
 * last choice. For a trip inside one country the driver may still ask for the
 * full form (`override`), until the places change.
 */
export function tripScope(input: {
  origin: Place | null;
  destination: Place | null;
  via: readonly Place[];
  choice: TripScope;
  override: { key: string; scope: TripScope } | null;
}): TripScopeState {
  const { origin, destination, via, choice, override } = input;
  if (!origin || !destination) {
    return {
      scope: choice,
      country: null,
      conflict: false,
      oneDay: false,
      key: "",
    };
  }
  const points = [origin, ...via, destination];
  const codes = points.map(countryOf);
  const key = codes.map((code) => code ?? "?").join("-");
  if (codes.includes(null)) {
    // Unknown is not "the same country": nothing may be left out then.
    return {
      scope: "abroad",
      country: null,
      conflict: false,
      oneDay: false,
      key,
    };
  }
  if (new Set(codes).size > 1) {
    const asked = override?.key === key ? override.scope : choice;
    return {
      scope: "abroad",
      country: null,
      conflict: asked === "domestic",
      oneDay: false,
      key,
    };
  }
  const scope = override?.key === key ? override.scope : "domestic";
  const lineKm = points
    .slice(1)
    .reduce(
      (sum, point, index) =>
        sum + haversineKm(points[index]!.coords, point.coords),
      0
    );
  return {
    scope,
    country: codes[0]!,
    conflict: false,
    oneDay: scope === "domestic" && lineKm < ONE_DAY_LINE_KM,
    key,
  };
}

/**
 * What a domestic trip sends. A field that is not shown must not act: a border
 * kept in the profile would otherwise lead Sofia to Burgas over Kalotina.
 */
export function domesticPreferences(
  prefs: TripPreferences,
  oneDay: boolean
): TripPreferences {
  return {
    ...prefs,
    preferred_border: null,
    avoid_borders: [],
    avoid_countries: [],
    ...(oneDay
      ? {
          overnight: false,
          night_mode: "sleep" as const,
          stay_budget_eur: null,
        }
      : {}),
  };
}

/** The same with every hidden field at its default, to tell whether a shown one was changed. */
export function shownPreferences(
  prefs: TripPreferences,
  oneDay: boolean
): TripPreferences {
  const d = DEFAULT_TRIP_PREFERENCES;
  return {
    ...domesticPreferences(prefs, oneDay),
    ...(oneDay
      ? {
          overnight: d.overnight,
          max_driving_hours: d.max_driving_hours,
          drivers: d.drivers,
        }
      : {}),
  };
}

const LEFT_OUT = [
  "preferred_border",
  "avoid_borders",
  "avoid_countries",
  "overnight",
  "night_mode",
  "stay_budget_eur",
] as const satisfies ReadonlyArray<keyof TripPreferences>;

/**
 * A saved domestic trip's preferences for the form. What was left out comes
 * from the driver's own, so changing the destination to another country does
 * not quietly plan without a night or without the borders they avoid.
 */
export function formPreferencesFromDomestic(
  saved: TripPreferences,
  base: TripPreferences,
  state: Pick<TripScopeState, "scope" | "oneDay">
): TripPreferences {
  if (state.scope !== "domestic") return saved;
  const sent = domesticPreferences(saved, state.oneDay);
  const same = (key: keyof TripPreferences) =>
    JSON.stringify(saved[key]) === JSON.stringify(sent[key]);
  const keys = LEFT_OUT.filter(
    (key) => (state.oneDay || !NIGHT.has(key)) && same(key)
  );
  return {
    ...saved,
    ...Object.fromEntries(keys.map((key) => [key, base[key]])),
  } as TripPreferences;
}

const NIGHT = new Set<string>(["overnight", "night_mode", "stay_budget_eur"]);
