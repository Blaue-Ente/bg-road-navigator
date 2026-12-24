import { describe, expect, it } from "vitest";
import { buildValhallaRouteBody } from "@/lib/api-clients/valhalla";
import { countryRanges } from "@/lib/costs/country-km";
import { estimatePlanCosts } from "@/lib/costs/estimate";
import { dwellMinForKinds, wakeAt } from "@/lib/planner/breaks";
import {
  DEFAULT_TRIP_PREFERENCES,
  TripPreferencePatchSchema,
} from "@/lib/planner/preferences";
import {
  buildFavoriteEnvelope,
  readFavoriteEnvelope,
} from "@/lib/planner/favorite-envelope";
import { buildChecklist } from "@/lib/planner/checklist";
import { withTimingRules } from "@/lib/planner/timing-context";
import { TRUCK_TIMING } from "@/lib/planner/timing-rules";
import {
  formPreferencesFromTruck,
  resolveTruck,
  truckPreferences,
} from "@/lib/planner/truck";
import { findTruckBans, legsFromPlan, zonedInstant } from "@/lib/truck/ban-check";
import { isPublicHoliday, orthodoxEaster, westernEaster } from "@/lib/truck/driving-bans";

const iso = (date: Date) => date.toISOString().slice(0, 10);

describe("truck timing", () => {
  it("uses 45-minute breaks and an 11-hour rest only inside a truck plan", async () => {
    expect(dwellMinForKinds(["rest"], false)).toBe(15);
    const arrival = new Date("2026-12-21T20:00:00Z");
    await withTimingRules(TRUCK_TIMING, async () => {
      // Still the truck's rules after an await.
      await Promise.resolve();
      expect(dwellMinForKinds(["rest"], false)).toBe(45);
      expect(dwellMinForKinds(["fuel", "rest"], false)).toBe(45);
      expect(wakeAt(arrival, "Europe/Sofia").toISOString()).toBe("2026-12-22T07:00:00.000Z");
    });
    expect(dwellMinForKinds(["rest"], false)).toBe(15);
  });

  it("replaces car choices with the regulation's", () => {
    const prefs = truckPreferences({
      ...DEFAULT_TRIP_PREFERENCES,
      drivers: 2,
      with_children: true,
      pace: "scenic",
      max_driving_hours: 12,
    });
    expect(prefs).toMatchObject({
      break_every_min: 270,
      break_exact: true,
      max_driving_hours: 9,
      drivers: 1,
      with_children: false,
      pace: "fast",
    });
  });

  it("fills the lorry's missing sizes", () => {
    expect(resolveTruck({ weight_t: 18, height_m: 3.6 })).toMatchObject({
      weight_t: 18,
      height_m: 3.6,
      axles: 5,
      hazmat: false,
    });
  });
});

describe("truck routing", () => {
  it("asks Valhalla for the truck costing with the lorry's size", () => {
    const body = buildValhallaRouteBody(
      [
        { lng: 23.3, lat: 42.7 },
        { lng: 24.7, lat: 42.1 },
      ],
      {
        useTolls: false,
        truck: {
          weight_t: 40,
          axle_load_t: 11.5,
          height_m: 4,
          width_m: 2.55,
          length_m: 16.5,
          axles: 5,
          hazmat: true,
        },
      }
    );
    expect(body.costing).toBe("truck");
    expect(body.costing_options).toEqual({
      truck: {
        use_tolls: 0,
        weight: 40,
        axle_load: 11.5,
        height: 4,
        width: 2.55,
        length: 16.5,
        axle_count: 5,
        hazmat: true,
        top_speed: 140,
      },
    });
  });

  it("keeps cars on the auto costing", () => {
    const body = buildValhallaRouteBody(
      [
        { lng: 23.3, lat: 42.7 },
        { lng: 24.7, lat: 42.1 },
      ],
      { useTolls: false }
    );
    expect(body.costing).toBe("auto");
    expect(body.costing_options).toEqual({ auto: { use_tolls: 0 } });
  });
});

describe("holidays", () => {
  it("computes Western and Orthodox Easter", () => {
    expect(iso(westernEaster(2026))).toBe("2026-04-05");
    expect(iso(westernEaster(2027))).toBe("2027-03-28");
    expect(iso(orthodoxEaster(2026))).toBe("2026-04-12");
    expect(iso(orthodoxEaster(2027))).toBe("2027-05-02");
  });

  it("knows fixed and movable holidays", () => {
    expect(isPublicHoliday("DE", 2026, 4, 6)).toBe(true); // Easter Monday
    expect(isPublicHoliday("DE", 2026, 10, 3)).toBe(true);
    expect(isPublicHoliday("AT", 2026, 6, 4)).toBe(true); // Corpus Christi
    expect(isPublicHoliday("DE", 2026, 4, 7)).toBe(false);
    expect(isPublicHoliday("BG", 2026, 1, 1)).toBe(false); // no table: bans are a notice
  });
});

describe("findTruckBans", () => {
  const zones: Record<string, string> = {
    DE: "Europe/Berlin",
    AT: "Europe/Vienna",
    CZ: "Europe/Prague",
    RS: "Europe/Belgrade",
  };
  const timeZoneFor = (code: string) => zones[code] ?? "UTC";
  const at = (local: string, zone: string) => {
    const [date, time] = local.split("T");
    const [y, mo, d] = date!.split("-").map(Number);
    const [hh, mm] = time!.split(":").map(Number);
    return zonedInstant({ year: y!, month: mo!, day: d! }, hh! * 60 + mm!, zone);
  };

  it("finds Sunday driving in Germany", () => {
    // Sunday 2026-12-20, 10:00-12:00 Berlin time.
    const hits = findTruckBans({
      legs: [{ fromKm: 0, toKm: 160, startMs: at("2026-12-20T10:00", "Europe/Berlin"), endMs: at("2026-12-20T12:00", "Europe/Berlin") }],
      ranges: [{ country: "DE", fromKm: 0, toKm: 160 }],
      weightT: 40,
      timeZoneFor,
    });
    expect(hits).toHaveLength(1);
    expect(hits[0]).toMatchObject({ country: "DE", type: "weekend" });
    expect(hits[0]!.from).toBe(new Date(at("2026-12-20T10:00", "Europe/Berlin")).toISOString());
  });

  it("leaves weekdays, light lorries and countries without a table alone", () => {
    const monday = {
      fromKm: 0,
      toKm: 160,
      startMs: at("2026-12-21T10:00", "Europe/Berlin"),
      endMs: at("2026-12-21T12:00", "Europe/Berlin"),
    };
    expect(findTruckBans({ legs: [monday], ranges: [{ country: "DE", fromKm: 0, toKm: 160 }], weightT: 40, timeZoneFor })).toEqual([]);
    const sunday = { ...monday, startMs: at("2026-12-20T10:00", "Europe/Berlin"), endMs: at("2026-12-20T12:00", "Europe/Berlin") };
    expect(findTruckBans({ legs: [sunday], ranges: [{ country: "DE", fromKm: 0, toKm: 160 }], weightT: 7, timeZoneFor })).toEqual([]);
    expect(findTruckBans({ legs: [sunday], ranges: [{ country: "RS", fromKm: 0, toKm: 160 }], weightT: 40, timeZoneFor })).toEqual([]);
  });

  it("cuts the overlap to the ban's own hours", () => {
    // Czechia bans 13:00-22:00 on Sundays: driving 12:00-14:00 meets one hour of it.
    const hits = findTruckBans({
      legs: [{ fromKm: 0, toKm: 160, startMs: at("2026-12-20T12:00", "Europe/Prague"), endMs: at("2026-12-20T14:00", "Europe/Prague") }],
      ranges: [{ country: "CZ", fromKm: 0, toKm: 160 }],
      weightT: 40,
      timeZoneFor,
    });
    expect(hits).toHaveLength(1);
    expect(hits[0]!.from).toBe(new Date(at("2026-12-20T13:00", "Europe/Prague")).toISOString());
    expect(hits[0]!.to).toBe(new Date(at("2026-12-20T14:00", "Europe/Prague")).toISOString());
  });

  it("finds Austria's night ban, also across midnight", () => {
    const hits = findTruckBans({
      legs: [{ fromKm: 0, toKm: 100, startMs: at("2026-12-22T21:00", "Europe/Vienna"), endMs: at("2026-12-23T01:00", "Europe/Vienna") }],
      ranges: [{ country: "AT", fromKm: 0, toKm: 100 }],
      weightT: 40,
      timeZoneFor,
    });
    expect(hits.map((hit) => hit.type)).toEqual(["night"]);
    expect(hits[0]!.from).toBe(new Date(at("2026-12-22T22:00", "Europe/Vienna")).toISOString());
    expect(hits[0]!.to).toBe(new Date(at("2026-12-23T01:00", "Europe/Vienna")).toISOString());
  });

  it("splits a leg by country and only counts the time spent driving there", () => {
    // Saturday 2026-12-19: 3 h in Serbia (no ban), then into Austria after 15:00.
    const hits = findTruckBans({
      legs: [{ fromKm: 0, toKm: 400, startMs: at("2026-12-19T12:00", "Europe/Vienna"), endMs: at("2026-12-19T16:00", "Europe/Vienna") }],
      ranges: [
        { country: "RS", fromKm: 0, toKm: 300 },
        { country: "AT", fromKm: 300, toKm: 400 },
      ],
      weightT: 40,
      timeZoneFor,
    });
    expect(hits).toHaveLength(1);
    expect(hits[0]).toMatchObject({ country: "AT", type: "weekend" });
    expect(hits[0]!.from).toBe(new Date(at("2026-12-19T15:00", "Europe/Vienna")).toISOString());
  });

  it("builds moving legs from a plan's stops, without the hours at a stop", () => {
    const legs = legsFromPlan({
      depart_at: "2026-12-21T06:00:00.000Z",
      route: { distance_km: 900, total_min: 0, arrive_at: "2026-12-22T10:00:00.000Z" },
      stops: [
        { distance_from_start_km: 360, eta: "2026-12-21T10:30:00.000Z", dwell_min: 45 },
        { distance_from_start_km: 700, eta: "2026-12-21T15:30:00.000Z", sleep_min: 660 },
        { distance_from_start_km: 500, eta: "2026-12-21T13:00:00.000Z", optional: true },
      ],
    });
    expect(legs.map((leg) => [leg.fromKm, leg.toKm, new Date(leg.startMs).toISOString()])).toEqual([
      [0, 360, "2026-12-21T06:00:00.000Z"],
      [360, 700, "2026-12-21T11:15:00.000Z"],
      [700, 900, "2026-12-22T02:30:00.000Z"],
    ]);
  });
});

describe("truck costs", () => {
  const base = {
    distanceKm: 1000,
    driveMin: 900,
    countryKm: { DE: 500, BG: 300, RO: 200 },
    stops: [{ kinds: ["overnight"], country: "DE" }],
    vehicle: { energy: "fuel" as const, consumption_per_100: 30 },
    averagePerL: {},
    adults: 1,
    childrenAges: [],
    departAt: new Date("2026-12-21T06:00:00Z"),
    returnAt: null,
    borderId: null,
  };

  it("charges lorry tolls instead of car vignettes and no hotel", () => {
    const costs = estimatePlanCosts({ ...base, truck: true });
    const ids = costs.lines.map((line) => `${line.id}:${line.country ?? ""}`);
    expect(ids).not.toContain("vignette:BG");
    expect(ids.some((id) => id.startsWith("lodging"))).toBe(false);
    const de = costs.lines.find((line) => line.id === "tolls" && line.country === "DE")!;
    expect(de.eur).toBeCloseTo(500 * 0.85 * 0.35, 0);
    const ro = costs.lines.find((line) => line.id === "tolls" && line.country === "RO")!;
    expect(ro.eur).toBeNull();
    expect(costs.incomplete).toBe(true);
  });

  it("keeps the car estimate as it was", () => {
    const costs = estimatePlanCosts(base);
    expect(costs.lines.some((line) => line.id === "vignette" && line.country === "BG")).toBe(true);
    expect(costs.lines.some((line) => line.id === "lodging")).toBe(true);
  });
});

describe("countryRanges", () => {
  it("gives ordered stretches in road kilometres", () => {
    const line = Array.from({ length: 101 }, (_, i) => [i * 0.01, 0] as [number, number]);
    const ranges = countryRanges(line, 200, (lng) => (lng < 0.4 ? "RS" : "BG"), 2);
    expect(ranges.map((range) => range.country)).toEqual(["RS", "BG"]);
    expect(ranges[0]!.fromKm).toBe(0);
    expect(ranges[1]!.toKm).toBe(200);
    expect(ranges[0]!.toKm).toBeCloseTo(80, -1);
  });
});

describe("saved and replanned truck trips", () => {
  const own = { ...DEFAULT_TRIP_PREFERENCES, drivers: 2, break_every_min: 120, avoid_tolls: true };

  it("sends a plan's own preferences back without being refused", () => {
    // Picking the alternative road and the history both post plan.preferences.
    const parsed = TripPreferencePatchSchema.safeParse(truckPreferences(own));
    expect(parsed.success).toBe(true);
  });

  it("gives the form the driver's own car choices back", () => {
    const form = formPreferencesFromTruck(truckPreferences(own), own);
    expect(form).toEqual(own);
  });

  it("keeps the lorry in a favourite, and none for a car", () => {
    const inputs = { via: [], depart_at: null, fuel_level: 0.8 };
    const truck = resolveTruck({ weight_t: 18, height_m: 3.6 });
    expect(readFavoriteEnvelope(buildFavoriteEnvelope({ ...inputs, truck }, null)).inputs?.truck).toEqual(truck);
    expect(readFavoriteEnvelope(buildFavoriteEnvelope(inputs, null)).inputs?.truck).toBeUndefined();
  });

  it("lists lorry charges and papers, not car vignettes", () => {
    const base = {
      countries: ["BG", "RO", "HU"],
      departAt: new Date("2026-12-21T06:00:00Z"),
      withPet: false,
      withChildren: false,
      childrenAges: [],
      tolls: [],
    };
    const list = buildChecklist({ ...base, truck: { hazmat: true } });
    expect(list.vignettes).toEqual([]);
    expect(list.toll_sections.map((item) => item.country_code)).toEqual(["BG", "RO", "HU"]);
    expect(list.documents.find((item) => item.id === "truck-papers")?.detail).toContain("ADR");
    expect(buildChecklist(base).documents.some((item) => item.id === "truck-papers")).toBe(false);
  });
});
