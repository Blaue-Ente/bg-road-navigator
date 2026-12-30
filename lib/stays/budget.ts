import type { RouteStackHotel } from "@/lib/api-clients/routestack";

/** What one night may cost for everybody together, in euro. */
export const STAY_BUDGET_MIN_EUR = 10;
export const STAY_BUDGET_MAX_EUR = 1000;
/** Fewer hotels are found when the budget is under this share of the usual price. */
const TIGHT_SHARE = 0.7;

/** A typed budget: null for "no limit", undefined while it is not a usable number. */
export function parseStayBudget(text: string): number | null | undefined {
  const digits = text.replace(/\D/g, "");
  if (digits === "") return null;
  const value = Number(digits);
  if (value < STAY_BUDGET_MIN_EUR) return undefined;
  return Math.min(STAY_BUDGET_MAX_EUR, value);
}

/** A budget from a form or a saved trip; anything unusable means no limit. */
export function cleanStayBudget(value: number | null | undefined): number | null {
  if (value == null || !Number.isFinite(value) || value < STAY_BUDGET_MIN_EUR) return null;
  return Math.min(STAY_BUDGET_MAX_EUR, Math.round(value));
}

export interface StayLinks {
  booking: string;
  airbnb: string;
}

/** The same searches with the price limit set, on the two platforms whose address takes one. */
export function withStayBudget<T extends StayLinks>(links: T, budget: number | null): T {
  if (budget == null) return links;
  const booking = new URL(links.booking);
  const filters = (booking.searchParams.get("nflt") ?? "")
    .split(";")
    .filter((item) => item && !item.startsWith("price="));
  filters.push(`price=EUR-min-${budget}-1`);
  booking.searchParams.set("nflt", filters.join(";"));
  booking.searchParams.set("selected_currency", "EUR");
  const airbnb = new URL(links.airbnb);
  airbnb.searchParams.set("price_max", String(budget));
  airbnb.searchParams.set("currency", "EUR");
  return { ...links, booking: booking.toString(), airbnb: airbnb.toString() };
}

function priceInEuro(hotel: RouteStackHotel): number | null {
  const currency = hotel.currency?.trim().toUpperCase();
  return hotel.price != null && (currency === "EUR" || currency === "€") ? hotel.price : null;
}

export interface HotelChoice {
  items: RouteStackHotel[];
  /** "over": nothing fits the budget, so the cheapest ones are shown instead. */
  fit: "all" | "within" | "over";
}

/** The hotels to show; the list comes sorted, best first. */
export function hotelsForBudget(
  hotels: RouteStackHotel[],
  budget: number | null,
  limit = 4
): HotelChoice {
  if (budget == null) return { items: hotels.slice(0, limit), fit: "all" };
  const priced = hotels.filter((hotel) => priceInEuro(hotel) != null);
  // Without one price in euro nothing can be said about the budget.
  if (priced.length === 0) return { items: hotels.slice(0, limit), fit: "all" };
  const within = priced.filter((hotel) => priceInEuro(hotel)! <= budget);
  if (within.length > 0) return { items: within.slice(0, limit), fit: "within" };
  return {
    items: [...priced].sort((a, b) => priceInEuro(a)! - priceInEuro(b)!).slice(0, limit),
    fit: "over",
  };
}

/** True when the budget is clearly under what a night usually costs there. */
export function budgetIsTight(budget: number | null, usualEur: number): boolean {
  return budget != null && budget < usualEur * TIGHT_SHARE;
}
