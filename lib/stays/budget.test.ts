import { describe, expect, it } from "vitest";
import type { RouteStackHotel } from "@/lib/api-clients/routestack";
import { planWithStayBudget } from "@/lib/costs/lodging";
import type { TripPlannerResult } from "@/lib/planner/types";
import { TripPreferencePatchSchema } from "@/lib/planner/preferences";
import {
  budgetIsTight,
  cleanStayBudget,
  hotelsForBudget,
  parseStayBudget,
  withStayBudget,
} from "@/lib/stays/budget";
import { airbnbSearchUrl, bookingSearchUrl } from "@/lib/utils/stay-links";

const hotel = (id: string, price: number | null, currency: string | null = "EUR") =>
  ({ id, name: id, price, currency }) as RouteStackHotel;

describe("typed budget", () => {
  it("reads a number, an empty box and a number still being typed", () => {
    expect(parseStayBudget("80")).toBe(80);
    expect(parseStayBudget("")).toBeNull();
    expect(parseStayBudget("8")).toBeUndefined();
    expect(parseStayBudget("9999")).toBe(1000);
  });

  it("drops an unusable saved value", () => {
    expect(cleanStayBudget(undefined)).toBeNull();
    expect(cleanStayBudget(3)).toBeNull();
    expect(cleanStayBudget(79.6)).toBe(80);
  });

  it("is accepted by the plan request, also as no limit", () => {
    expect(TripPreferencePatchSchema.safeParse({ stay_budget_eur: 80 }).success).toBe(true);
    expect(TripPreferencePatchSchema.safeParse({ stay_budget_eur: null }).success).toBe(true);
    expect(TripPreferencePatchSchema.safeParse({ stay_budget_eur: 2 }).success).toBe(false);
  });
});

describe("hotels for a budget", () => {
  const list = [hotel("a", 140), hotel("b", 75), hotel("c", null), hotel("d", 60)];

  it("shows the best ones without a budget", () => {
    expect(hotelsForBudget(list, null, 2)).toEqual({ items: list.slice(0, 2), fit: "all" });
  });

  it("keeps the ones that fit, best first, and never one without a price", () => {
    const { items, fit } = hotelsForBudget(list, 80);
    expect(fit).toBe("within");
    expect(items.map((item) => item.id)).toEqual(["b", "d"]);
  });

  it("falls back to the cheapest and says so", () => {
    const { items, fit } = hotelsForBudget(list, 40, 2);
    expect(fit).toBe("over");
    expect(items.map((item) => item.id)).toEqual(["d", "b"]);
  });

  it("does not compare another currency with euro", () => {
    expect(hotelsForBudget([hotel("x", 50, "USD")], 80).fit).toBe("all");
  });
});

describe("search links", () => {
  const query = {
    place: "Arad, Romania",
    lat: 46.18,
    lng: 21.31,
    checkin: "2027-01-19",
    checkout: "2027-01-20",
    adults: 2,
    children: 0,
    pets: true,
  };
  const links = { booking: bookingSearchUrl(query, "123"), airbnb: airbnbSearchUrl(query) };

  it("adds the limit and keeps the pet filter and the partner id", () => {
    const out = withStayBudget(links, 80);
    const booking = new URL(out.booking).searchParams;
    expect(booking.get("nflt")).toBe("hotelfacility=4;price=EUR-min-80-1");
    expect(booking.get("aid")).toBe("123");
    expect(new URL(out.airbnb).searchParams.get("price_max")).toBe("80");
    // A second budget replaces the first.
    expect(new URL(withStayBudget(out, 60).booking).searchParams.get("nflt")).toBe(
      "hotelfacility=4;price=EUR-min-60-1"
    );
  });

  it("leaves them alone without a budget", () => {
    expect(withStayBudget(links, null)).toBe(links);
  });
});

describe("cost estimate", () => {
  const plan = {
    preferences: { adults: 2 },
    costs: {
      travelers: { adults: 2, children: 0 },
      lines: [
        { id: "fuel", eur: 100, low: 90, high: 110, detail: {} },
        { id: "lodging", eur: 220, low: 165, high: 286, detail: { nights: 2, rooms: 1, eur_per_room: 110 } },
      ],
    },
  } as unknown as TripPlannerResult;

  it("follows a lower budget and comes back without it", () => {
    const low = planWithStayBudget(plan, 60);
    expect(low.costs!.lines[1]).toMatchObject({ eur: 120, low: 120, high: 120, detail: { budget_eur: 60 } });
    expect(low.costs!.total_eur).toBe(220);
    expect(low.preferences.stay_budget_eur).toBe(60);
    const back = planWithStayBudget(low, null);
    expect(back.costs!.lines[1]).toEqual(plan.costs!.lines[1]);
    expect(back.costs!.total_eur).toBe(320);
  });

  it("does not raise the estimate for a higher budget", () => {
    const high = planWithStayBudget(plan, 120).costs!.lines[1]!;
    expect(high).toMatchObject({ eur: 220, high: 240 });
    expect(high.detail).not.toHaveProperty("budget_eur");
  });

  it("knows a tight budget", () => {
    expect(budgetIsTight(60, 110)).toBe(true);
    expect(budgetIsTight(90, 110)).toBe(false);
    expect(budgetIsTight(null, 110)).toBe(false);
  });
});
