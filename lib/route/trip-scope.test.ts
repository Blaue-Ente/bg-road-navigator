import { describe, expect, it } from "vitest";
import { hasAdvancedPlannerOptions } from "@/lib/route/planner-advanced";
import { resolveTripPreferences } from "@/lib/planner/preferences";
import {
  domesticPreferences,
  formPreferencesFromDomestic,
  shownPreferences,
  tripScope,
} from "@/lib/route/trip-scope";

const at = (lng: number, lat: number, countryCode?: string) => ({ coords: { lng, lat }, countryCode });
const sofia = at(23.32, 42.7, "BG");
const burgas = at(27.47, 42.5, "BG");
const plovdiv = at(24.75, 42.14);
const nis = at(21.9, 43.32, "RS");
const base = { via: [], choice: "abroad" as const, override: null };

describe("tripScope", () => {
  it("follows the choice until both places are known", () => {
    expect(tripScope({ ...base, origin: sofia, destination: null }).scope).toBe("abroad");
    const state = tripScope({ ...base, origin: null, destination: null, choice: "domestic" });
    expect(state).toMatchObject({ scope: "domestic", country: null, conflict: false });
  });

  it("is domestic by itself when both places are in one country, also without codes", () => {
    const state = tripScope({ ...base, origin: sofia, destination: plovdiv });
    expect(state).toMatchObject({ scope: "domestic", country: "BG", oneDay: true });
    expect(tripScope({ ...base, origin: sofia, destination: burgas }).oneDay).toBe(true);
  });

  it("keeps the night for a long way inside one country", () => {
    const state = tripScope({
      ...base,
      origin: at(28.98, 41.01, "TR"),
      destination: at(43.38, 38.5, "TR"),
    });
    expect(state).toMatchObject({ scope: "domestic", oneDay: false });
  });

  it("counts a stop abroad, and says so when the driver chose one country", () => {
    const withStop = { ...base, origin: sofia, destination: burgas, via: [nis] };
    expect(tripScope(withStop)).toMatchObject({ scope: "abroad", conflict: false });
    expect(tripScope({ ...withStop, choice: "domestic" })).toMatchObject({
      scope: "abroad",
      conflict: true,
    });
  });

  it("leaves nothing out for a place with no known country", () => {
    const sea = at(-30, 40);
    expect(tripScope({ ...base, origin: sea, destination: sea, choice: "domestic" })).toMatchObject({
      scope: "abroad",
      country: null,
    });
  });

  it("gives the full form on request, until the places change", () => {
    const first = tripScope({ ...base, origin: sofia, destination: burgas });
    const override = { key: first.key, scope: "abroad" as const };
    expect(tripScope({ ...base, origin: sofia, destination: burgas, override }).scope).toBe("abroad");
    const inSerbia = { ...base, origin: nis, destination: at(20.46, 44.81, "RS"), override };
    expect(tripScope(inSerbia).scope).toBe("domestic");
  });
});

const own = resolveTripPreferences({
  preferred_border: "kalotina",
  avoid_borders: ["vidin"],
  avoid_countries: ["RS"],
  overnight: true,
  stay_budget_eur: 60,
  drivers: 2,
  night_mode: "swap",
  avoid_tolls: true,
});

describe("domestic preferences", () => {
  it("sends nothing the form does not show, and keeps the rest", () => {
    expect(domesticPreferences(own, true)).toMatchObject({
      preferred_border: null,
      avoid_borders: [],
      avoid_countries: [],
      overnight: false,
      night_mode: "sleep",
      stay_budget_eur: null,
      avoid_tolls: true,
      drivers: 2,
    });
    expect(domesticPreferences(own, false)).toMatchObject({
      preferred_border: null,
      overnight: true,
      night_mode: "swap",
      stay_budget_eur: 60,
    });
    expect(own.preferred_border).toBe("kalotina");
  });

  it("does not mark more options as used for a hidden field", () => {
    const used = (avoid_tolls: boolean) =>
      hasAdvancedPlannerOptions({
        via: [],
        fuelPercent: 80,
        departLocal: "",
        preferences: shownPreferences({ ...own, avoid_tolls }, true),
      });
    expect(used(false)).toBe(false);
    expect(used(true)).toBe(true);
  });

  it("gives a reopened trip the driver's own choices back", () => {
    const saved = domesticPreferences(own, true);
    const again = formPreferencesFromDomestic(saved, own, { scope: "domestic", oneDay: true });
    expect(again).toEqual(own);
    expect(formPreferencesFromDomestic(saved, own, { scope: "abroad", oneDay: false })).toBe(saved);
  });

  it("keeps the night choices of a long domestic trip as they were saved", () => {
    const saved = { ...domesticPreferences(own, false), overnight: false };
    const again = formPreferencesFromDomestic(saved, own, { scope: "domestic", oneDay: false });
    expect(again.overnight).toBe(false);
    expect(again.preferred_border).toBe("kalotina");
  });
});
