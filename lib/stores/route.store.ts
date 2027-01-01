import { create } from "zustand";
import type { PlanSight } from "@/lib/sights/types";
import { clearRouteTripSession, tripSessionStorage } from "@/lib/stores/route-trip-session";
import type { TripPreferences } from "@/lib/planner/preferences";
import type { PlaceFlagSummary, TripPlannerResult } from "@/lib/planner/types";
import type { GeoPoint, Route, RoutePoint } from "@/types/route.types";
import type { TruckProfile } from "@/lib/planner/truck";
import { planAfterPause, type TripPause } from "@/lib/trip/pause";
import { planWithoutStops } from "@/lib/trip/skip-stop";
import { planWithStayBudget } from "@/lib/costs/lodging";

export interface ReplanDraft {
  token: number;
  origin: RoutePoint;
  destination: RoutePoint;
  via: RoutePoint[];
  preferences: TripPreferences;
  departAt: string | null;
  fuelLevel: number;
  /** Truck mode (beta): the saved trip's lorry; none means it was a car. */
  truck?: TruckProfile | null;
  favoriteId?: string | null;
  favoriteName?: string | null;
}

export interface PlanningVia {
  label: string;
  lng: number;
  lat: number;
}

/** Places worth a stop on an "interesting" road, and the ones the driver took. */
export interface SightsState {
  /** Which plan they were found for: origin, destination, distance and via. */
  key: string;
  items: PlanSight[];
  chosen: string[];
}

interface RouteState {
  origin: GeoPoint | null;
  destination: GeoPoint | null;
  waypoints: GeoPoint[];
  activeRoute: Route | null;
  /** Populated from OSRM alternatives when available. */
  alternativeRoutes: Route[];
  tripPlan: TripPlannerResult | null;
  /** The plan before any stop was refused; null while none is. */
  skipBase: TripPlannerResult | null;
  /** Stops the driver refused, in the order they were refused. */
  skippedIds: string[];
  /** Goes up with every refused or restored stop (the push schedule follows it). */
  skipRevision: number;
  skipStop: (id: string) => void;
  /** The trip before the last added stop; gone with the next new road. */
  addUndo: { stopId: string; before: TripPlannerResult; extraKm: number } | null;
  /** A new road for the trip under way: the plan and the line on the map. */
  followRoad: (plan: TripPlannerResult) => void;
  /** The driver goes on after a pause; a long one counts as a rest. */
  endPause: (pause: TripPause, nowMs: number) => void;
  addStop: (plan: TripPlannerResult, stopId: string, extraKm: number) => void;
  restoreStop: (id: string) => void;
  /** Another budget per night: the hotel searches and the cost estimate follow it. */
  setStayBudget: (budget: number | null) => void;
  routeStatus: "idle" | "loading" | "success" | "error";
  routeError: string | null;
  planDetailOpen: boolean;
  /** The plan sheet is collapsed to a pill; opening it again expands it. */
  planMinimized: boolean;
  focusedStopId: string | null;
  planningVia: PlanningVia[];
  sights: SightsState | null;
  /** Fast-food stops the driver added to the route (ids of `plan.food_spots`). */
  foodChosen: string[];
  toggleFood: (id: string) => void;
  setSights: (sights: SightsState | null) => void;
  toggleSight: (id: string) => void;
  replanDraft: ReplanDraft | null;
  /** Stable route-choice card order (`border_id` or `source` keys). */
  choiceCardOrderKeys: string[] | null;
  setOrigin: (point: GeoPoint | null) => void;
  setDestination: (point: GeoPoint | null) => void;
  addWaypoint: (point: GeoPoint) => void;
  removeWaypoint: (index: number) => void;
  setActiveRoute: (route: Route | null) => void;
  setAlternativeRoutes: (routes: Route[]) => void;
  setTripPlan: (plan: TripPlannerResult | null) => void;
  setPlanDetailOpen: (open: boolean) => void;
  setPlanMinimized: (minimized: boolean) => void;
  setFocusedStopId: (id: string | null) => void;
  setPlanningVia: (via: PlanningVia[]) => void;
  setReplanDraft: (draft: ReplanDraft | null) => void;
  setChoiceCardOrderKeys: (keys: string[] | null) => void;
  addLocalFlag: (stopId: string, flag: PlaceFlagSummary) => void;
  clearRoute: () => void;
}

/** What the map line takes from a plan's road. */
function lineOf(active: Route | null, plan: TripPlannerResult): Route | null {
  if (!active) return null;
  return {
    ...active,
    distance_km: plan.route.distance_km,
    duration_min: plan.route.duration_min,
    geometry: plan.route.geometry,
    maneuvers: plan.route.maneuvers,
  };
}

export const useRouteStore = create<RouteState>((set, get) => ({
  origin: null,
  destination: null,
  waypoints: [],
  activeRoute: null,
  alternativeRoutes: [],
  tripPlan: null,
  skipBase: null,
  skippedIds: [],
  skipRevision: 0,
  addUndo: null,
  followRoad: (plan) => {
    get().setTripPlan(plan);
    // The old alternative started at the old origin; it no longer applies.
    set((state) => ({ activeRoute: lineOf(state.activeRoute, plan), alternativeRoutes: [] }));
  },
  endPause: (pause, nowMs) =>
    set((state) => ({
      tripPlan: state.tripPlan ? planAfterPause(state.tripPlan, pause, nowMs) : null,
      // A refused stop that is taken back rebuilds the plan from this one.
      skipBase: state.skipBase ? planAfterPause(state.skipBase, pause, nowMs) : null,
    })),
  addStop: (plan, stopId, extraKm) => {
    const before = get().tripPlan;
    get().followRoad(plan);
    if (before) set({ addUndo: { stopId, before, extraKm } });
  },
  skipStop: (id) => {
    // The stop added last goes together with the road made for it.
    const undo = get().addUndo;
    if (undo?.stopId === id) {
      get().followRoad(undo.before);
      return;
    }
    set((state) => {
      if (!state.tripPlan?.stops.some((stop) => stop.id === id)) return {};
      const base = state.skipBase ?? state.tripPlan;
      const skippedIds = [...state.skippedIds, id];
      return {
        skipBase: base,
        skippedIds,
        skipRevision: state.skipRevision + 1,
        tripPlan: planWithoutStops(base, skippedIds),
        focusedStopId: state.focusedStopId === id ? null : state.focusedStopId,
      };
    });
  },
  restoreStop: (id) =>
    set((state) => {
      if (!state.skipBase || !state.skippedIds.includes(id)) return {};
      const skippedIds = state.skippedIds.filter((item) => item !== id);
      return {
        skipBase: skippedIds.length ? state.skipBase : null,
        skippedIds,
        skipRevision: state.skipRevision + 1,
        tripPlan: planWithoutStops(state.skipBase, skippedIds),
      };
    }),
  setStayBudget: (budget) =>
    set((state) =>
      state.tripPlan
        ? {
            tripPlan: planWithStayBudget(state.tripPlan, budget),
            skipBase: state.skipBase ? planWithStayBudget(state.skipBase, budget) : null,
            addUndo: state.addUndo
              ? { ...state.addUndo, before: planWithStayBudget(state.addUndo.before, budget) }
              : null,
          }
        : {}
    ),
  routeStatus: "idle",
  routeError: null,
  planDetailOpen: false,
  planMinimized: false,
  focusedStopId: null,
  planningVia: [],
  sights: null,
  foodChosen: [],
  toggleFood: (id) =>
    set((state) => ({
      foodChosen: state.foodChosen.includes(id)
        ? state.foodChosen.filter((item) => item !== id)
        : [...state.foodChosen, id],
    })),
  setSights: (sights) => set({ sights }),
  toggleSight: (id) =>
    set((state) => {
      if (!state.sights) return {};
      const chosen = state.sights.chosen.includes(id)
        ? state.sights.chosen.filter((item) => item !== id)
        : [...state.sights.chosen, id];
      return { sights: { ...state.sights, chosen } };
    }),
  replanDraft: null,
  choiceCardOrderKeys: null,
  setOrigin: (point) => set({ origin: point, choiceCardOrderKeys: null }),
  setDestination: (point) =>
    set({ destination: point, choiceCardOrderKeys: null }),
  addWaypoint: (point) =>
    set((state) => ({
      waypoints: [...state.waypoints, point],
    })),
  removeWaypoint: (index) =>
    set((state) => ({
      waypoints: state.waypoints.filter((_, i) => i !== index),
    })),
  setActiveRoute: (route) =>
    set({ activeRoute: route, routeStatus: "success", routeError: null }),
  setAlternativeRoutes: (routes) => set({ alternativeRoutes: routes }),
  setTripPlan: (plan) =>
    set((state) => ({
      tripPlan: plan,
      // A new plan or a new road starts from its own stops.
      skipBase: null,
      skippedIds: [],
      addUndo: null,
      focusedStopId: null,
      // A new plan has new places; what was chosen for the old one no longer fits.
      ...(plan?.generated_at === state.tripPlan?.generated_at ? {} : { foodChosen: [] }),
      ...(plan ? {} : { planDetailOpen: false, sights: null }),
    })),
  // Asking for the plan always shows it in full, also when it was collapsed.
  setPlanDetailOpen: (open) => set({ planDetailOpen: open, planMinimized: false }),
  setPlanMinimized: (minimized) => set({ planMinimized: minimized }),
  setFocusedStopId: (id) =>
    set((state) => ({
      focusedStopId: id,
      planDetailOpen: id ? true : state.planDetailOpen,
      planMinimized: id ? false : state.planMinimized,
    })),
  setPlanningVia: (via) => set({ planningVia: via }),
  setReplanDraft: (draft) => set({ replanDraft: draft }),
  setChoiceCardOrderKeys: (keys) => set({ choiceCardOrderKeys: keys }),
  addLocalFlag: (stopId, flag) =>
    set((state) => {
      if (!state.tripPlan) return {};
      const flagged = (plan: TripPlannerResult): TripPlannerResult => ({
        ...plan,
        stops: plan.stops.map((stop) => {
          if (stop.id !== stopId) return stop;
          if (stop.flags.some((item) => item.flag === flag.flag)) return stop;
          return { ...stop, flags: [...stop.flags, flag] };
        }),
      });
      return {
        tripPlan: flagged(state.tripPlan),
        skipBase: state.skipBase ? flagged(state.skipBase) : null,
      };
    }),
  clearRoute: () => {
    const storage = tripSessionStorage();
    if (storage) clearRouteTripSession(storage);
    set({
      origin: null,
      destination: null,
      waypoints: [],
      activeRoute: null,
      alternativeRoutes: [],
      tripPlan: null,
      skipBase: null,
      skippedIds: [],
      addUndo: null,
      routeStatus: "idle",
      routeError: null,
      planDetailOpen: false,
      planMinimized: false,
      focusedStopId: null,
      planningVia: [],
      sights: null,
      foodChosen: [],
      choiceCardOrderKeys: null,
    });
  },
}));
