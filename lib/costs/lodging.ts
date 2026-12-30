import type { CostLine, PlanCosts } from "@/lib/costs/estimate";
import type { TripPlannerResult } from "@/lib/planner/types";
import { cleanStayBudget } from "@/lib/stays/budget";

/** Rooms counted for a party: one for two adults. */
export function roomsFor(adults: number): number {
  return Math.max(1, Math.ceil(adults / 2));
}

/**
 * The nights as one cost line. A budget (per night, for everybody) only ever
 * lowers the usual price: who allows more does not have to spend it.
 */
export function lodgingLine(input: {
  nights: number;
  rooms: number;
  usualRoomEur: number;
  budget: number | null;
}): CostLine {
  const { nights, rooms, usualRoomEur, budget } = input;
  const usual = rooms * usualRoomEur;
  const cap = (value: number) => Math.round(nights * Math.min(value, budget ?? Infinity));
  return {
    id: "lodging",
    eur: cap(usual),
    low: cap(usual * 0.75),
    high: cap(usual * 1.3),
    detail: {
      nights,
      rooms,
      eur_per_room: Math.round(usualRoomEur),
      // Named only when it is what the amount comes from.
      ...(budget != null && budget < usual ? { budget_eur: budget } : {}),
    },
  };
}

/** The totals of an estimate for its present lines. */
export function withTotals(costs: PlanCosts, lines: CostLine[]): PlanCosts {
  const sum = (pick: (line: CostLine) => number | null) =>
    Math.round(
      lines.reduce((total, line) => total + (line.eur == null ? 0 : (pick(line) ?? line.eur)), 0)
    );
  const total = sum((line) => line.eur);
  const people = Math.max(1, costs.travelers.adults + costs.travelers.children);
  return {
    ...costs,
    lines,
    total_eur: total,
    total_low: sum((line) => line.low),
    total_high: sum((line) => line.high),
    per_person_eur: Math.round(total / people),
  };
}

/** The plan with another budget per night; nothing else is planned anew. */
export function planWithStayBudget(
  plan: TripPlannerResult,
  value: number | null
): TripPlannerResult {
  const budget = cleanStayBudget(value);
  const preferences = { ...plan.preferences, stay_budget_eur: budget };
  if (!plan.costs) return { ...plan, preferences };
  const lines = plan.costs.lines.map((line) => {
    const { nights, rooms, eur_per_room: usualRoomEur } = line.detail;
    if (
      line.id !== "lodging" ||
      typeof nights !== "number" ||
      typeof rooms !== "number" ||
      typeof usualRoomEur !== "number"
    ) {
      return line;
    }
    return lodgingLine({ nights, rooms, usualRoomEur, budget });
  });
  return { ...plan, preferences, costs: withTotals(plan.costs, lines) };
}
