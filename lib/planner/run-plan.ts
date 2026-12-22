import { getEVStations } from "@/lib/api-clients/opencharge";
import { countryName } from "@/lib/geo/country-name";
import {
  countryCodeAtPoint,
  countriesAlongRoute,
} from "@/lib/geo/countries-along-route";
import { timeZoneForCountry } from "@/lib/geo/country-timezone";
import { haversineKm } from "@/lib/geo/haversine";
import { listPins } from "@/lib/db/community";
import { isDatabaseConfigured } from "@/lib/db";
import { listValidFuelReports } from "@/lib/db/fuel-reports";
import { listPlaceFlags } from "@/lib/db/place-flags";
import { readMergedAverageDetails } from "@/lib/fuel-prices/average-sources";
import { fuelAveragesForCountries } from "@/lib/fuel-prices/present";
import { hazardsAlongRoute } from "@/lib/hazards/along-route";
import { loadRoadHazards } from "@/lib/hazards/datex";
import { hazardReason, hazardWarnings } from "@/lib/hazards/present";
import { hotspotsAlongRoute } from "@/lib/hotspots/along-route";
import { loadHotspots } from "@/lib/hotspots/load";
import { hotspotReason, hotspotWarnings } from "@/lib/hotspots/present";
import { resolveStationPrice } from "@/lib/fuel-prices/resolve";
import {
  FUELO_COUNTRIES,
  FUELO_PLAN_RESERVE,
  fueloHasQuota,
  fueloStationPricesEnabled,
} from "@/lib/fuel-prices/fuelo-stations";
import type { KnownPrice } from "@/lib/fuel-prices/types";
import {
  nakordoniRowUsable,
  readNakordoniCache,
} from "@/lib/nakordoni/cache-store";
import { parseDayStats, parseForecast } from "@/lib/nakordoni/parse";
import { loadCorridorPlaces } from "@/lib/poi/load-corridor";
import type { CorridorPlace } from "@/lib/poi/types";
import { timeZoneForBorderCrossing } from "@/lib/planner/border-wait-view";
import { assembleTripPlan } from "@/lib/planner/assemble";
import { attachStops } from "@/lib/planner/attach-stops";
import {
  applyPreferredBorder,
  nearestHungarySerbiaCrossing,
  onPathBulgarianCrossing,
  preferenceBorderCandidate,
  selectCandidateBorders,
  selectHungarySerbiaBorders,
  rescoreBordersAfterWaitUpdate,
  scoreBorderOptions,
  tripMayCrossBulgaria,
  tripMayCrossHungarySerbia,
  tripMustForceHungarySerbiaBorderChoice,
  type BorderCandidate,
  type BorderScoreInput,
  type ScoredBorder,
} from "@/lib/planner/borders";
import {
  dwellMinutesBefore,
  mergeDrivingBreaks,
  totalDwellMinutes,
  resolveSleepShifts,
  SLEEP_AIM_MIN,
  sleepMinutesBefore,
  sleepShifts,
  type BreakKind,
  type FuelTimedStop,
  type SleepShift,
} from "@/lib/planner/breaks";
import { buildChecklist } from "@/lib/planner/checklist";
import { trafficDelayNearBorder } from "@/lib/planner/border-traffic";
import { communityAlongRoute } from "@/lib/planner/community";
import { buildDriverPlan } from "@/lib/planner/driver-plan";
import {
  NIGHT_STINT_MIN,
  isNightStart,
  localHourDecimal,
  windowedDayLimits,
} from "@/lib/planner/day-window";
import { BORDER_CROSSINGS, borderDisplayName } from "@/lib/constants/border-crossings";
import {
  isHuRomaniaPreferenceId,
  isHungarySerbiaPlannerId,
} from "@/lib/constants/border-official-links";
import { formatTemplate } from "@/lib/i18n/format-template";
import {
  hatarinfoReading,
  hungarySerbiaDirection,
  loadHatarinfo,
  type HatarinfoSnapshot,
} from "@/lib/borders/hatarinfo";
import { isCrossingLicensed } from "@/lib/nakordoni/markets";
import { aggregateFlags } from "@/lib/planner/flag-score";
import { fuelWindows } from "@/lib/planner/fuel-windows";
import {
  distanceToPolylineKm,
  lineLengthKm,
  pointAtDistance,
} from "@/lib/planner/line";
import {
  annotatePlaces,
  isTruckOnlyStation,
  type AnnotatedPlace,
} from "@/lib/planner/pick-place";
import {
  allowsBorder,
  petCrossingRisk,
  childAmenityTypes,
  costingFromPreferences,
  detourLimitKm,
  drivingDayLimits,
  effectiveBreakEveryMin,
  noRestUnderMin,
  healthDayLimitH,
  scenicTypes,
  swapActive,
  type TripPreferences,
} from "@/lib/planner/preferences";
import { weatherAlongRoute } from "@/lib/planner/route-weather";
import type { ResolvedVehicle } from "@/lib/planner/vehicle";
import { expectedWait, type CurrentQueue } from "@/lib/planner/wait";
import { whyThisRoute } from "@/lib/planner/why-route";
import { catalog, localeTag, type Locale } from "@/lib/i18n/locale";
import { buildRouteOptions } from "@/lib/planner/route-options";
import { routeThroughPoints } from "@/lib/planner/via-points";
import {
  avoidedOnRoute,
  crossingTouches,
  effectiveAvoid,
  routeAvoidingCountries,
} from "@/lib/planner/avoid-countries";
import {
  fetchDirectRoute,
  fetchRouteThrough,
  withScenic,
} from "@/lib/planner/via-route";
import type { RouteChoice } from "@/lib/planner/types";
import { getRouteTolls } from "@/lib/utils/route-tolls";
import type { CommunityPin } from "@/types/community.types";
import type { GeoPoint } from "@/types/route.types";
import type { ProvidedRoadRoute } from "@/lib/api-clients/road-route";
import {
  CAR_TIMING,
  timingRules,
  TRUCK_TIMING,
} from "@/lib/planner/timing-rules";
import { withTimingRules } from "@/lib/planner/timing-context";
import {
  drivingPerDay,
  EXTENDED_DAY_MIN,
  resolveTruck,
  TRUCK_RULES,
  truckPreferences,
  type TruckProfile,
} from "@/lib/planner/truck";
import { countryRanges } from "@/lib/costs/country-km";
import { formatClockDuration } from "@/lib/planner/itinerary";
import { unitsFrom } from "@/lib/i18n/units";
import { findTruckBans, legsFromPlan, type BanHit } from "@/lib/truck/ban-check";
import { TRUCK_BAN_NOTICE } from "@/lib/truck/driving-bans";
import { timeZoneForCountry as zoneForCountry } from "@/lib/geo/country-timezone";

const ON_PATH_KM = 12;
const MAX_VIA = 3;
/**
 * Price lookups per plan and stations tried near each fuel stop, by fuel mode.
 * "on_route" (the handiest station) prices the few nearest ones; "detour" (the
 * cheapest within the chosen detour) prices more so the cheapest can be found.
 * A Fuelo station costs one metered price call (cached an hour, shared by every
 * plan) plus a station lookup cached a week; Pro allows 2,000 calls a day.
 */
export const FUEL_LOOKUP_BUDGET = {
  on_route: { perStop: 4, total: 16, fuelo: 12 },
  detour: { perStop: 8, total: 32, fuelo: 24 },
} as const;
const FUEL_LOOKBACK_KM = 40;

export interface TripPlanRequest {
  origin: { label: string; coords: GeoPoint; countryCode?: string | null };
  destination: { label: string; coords: GeoPoint; countryCode?: string | null };
  departAt: Date;
  /** The day the driver comes back, when given. */
  returnAt?: Date | null;
  vehicle: ResolvedVehicle;
  fromProfile: boolean;
  preferences: TripPreferences;
  /** Optional user waypoints, at most three. Empty keeps origin → destination. */
  via?: Array<{ label: string; coords: GeoPoint }>;
  now?: Date;
  routeChoice?: RouteChoice | null;
  locale?: Locale;
  /** Truck mode (beta): the lorry's size and weight. */
  truck?: TruckProfile | null;
}

/**
 * Plans a trip. A truck plan runs with the EU driving and rest times (45-minute
 * breaks, 11-hour rests), which every stop and wake time below reads through
 * `timingRules()` for this plan only.
 */
export function runTripPlan(input: TripPlanRequest) {
  return withTimingRules(input.truck ? TRUCK_TIMING : CAR_TIMING, () =>
    runTripPlanWithRules(input)
  );
}

async function runTripPlanWithRules(input: TripPlanRequest) {
  const truck = input.truck ? resolveTruck(input.truck) : null;
  const locale = input.locale ?? "bg";
  const plannerCopy = catalog(locale).planner;
  const now = input.now ?? new Date();
  const departZone = timeZoneForCountry(
    input.origin.countryCode ??
      countryCodeAtPoint(input.origin.coords.lng, input.origin.coords.lat)
  );
  const startHour = localHourDecimal(input.departAt, departZone);
  const nightStart = startHour != null && isNightStart(startHour);
  // A night start with two or more drivers keeps going and swaps; the kids sleep in the car.
  const prefs: TripPreferences = truck
    ? truckPreferences(input.preferences)
    : nightStart && input.preferences.drivers >= 2 && input.preferences.night_mode === "sleep"
      ? { ...input.preferences, night_mode: "swap" }
      : input.preferences;
  const costing = {
    ...costingFromPreferences(prefs),
    ...(truck
      ? {
          truck: {
            weight_t: truck.weight_t,
            axle_load_t: truck.axle_load_t,
            height_m: truck.height_m,
            width_m: truck.width_m,
            length_m: truck.length_m,
            axles: truck.axles,
            hazmat: truck.hazmat,
          },
        }
      : {}),
  };
  const scenicPace = prefs.pace === "scenic";
  // A lorry drives its 9 hours whenever they fall; the 22:00 evening is a car's.
  const day = truck
    ? { ...drivingDayLimits(prefs), nightStart: false }
    : windowedDayLimits({
        departAt: input.departAt,
        timeZone: departZone,
        limits: drivingDayLimits(prefs),
      });

  const originCountry =
    input.origin.countryCode ??
    countryCodeAtPoint(input.origin.coords.lng, input.origin.coords.lat);
  const destinationCountry =
    input.destination.countryCode ??
    countryCodeAtPoint(
      input.destination.coords.lng,
      input.destination.coords.lat
    );
  const borderEnds = {
    origin: input.origin.coords,
    destination: input.destination.coords,
    originCountry,
    destinationCountry,
  };
  const mayCrossBg = tripMayCrossBulgaria(originCountry, destinationCountry);
  // The driver's own stops decide the road. Without a border they asked for,
  // no border is added as a through point (that made a trip via Arad drive to
  // Horgoš and back); the crossing the road really uses is attached later.
  const hasVia = (input.via ?? []).length > 0;
  const askedBorder =
    input.routeChoice?.kind === "border" || Boolean(prefs.preferred_border);
  const viaDecidesRoad = hasVia && !askedBorder;
  const avoidCountries = effectiveAvoid(
    prefs.avoid_countries,
    originCountry,
    destinationCountry
  );
  const allowedCrossing = (candidate: { id: string; countryPair: string }) =>
    allowsBorder(candidate.id, prefs) &&
    !crossingTouches(candidate.countryPair, avoidCountries) &&
    (!truck || crossingTakesTrucks(candidate.id));
  let bgCandidates = selectCandidateBorders(borderEnds).filter(allowedCrossing);
  if (!mayCrossBg || viaDecidesRoad) bgCandidates = [];
  const crossesHuRs = tripMayCrossHungarySerbia(borderEnds);
  const huRsIsRouteChoice =
    !viaDecidesRoad &&
    bgCandidates.length === 0 &&
    crossesHuRs &&
    tripMustForceHungarySerbiaBorderChoice(borderEnds);
  const baseCandidates = huRsIsRouteChoice
    ? selectHungarySerbiaBorders(borderEnds).filter(allowedCrossing)
    : bgCandidates;
  const candidateIds = new Set(baseCandidates.map((row) => row.id));
  const preferredExtra =
    prefs.preferred_border &&
    allowsBorder(prefs.preferred_border, prefs) &&
    !candidateIds.has(prefs.preferred_border)
      ? preferenceBorderCandidate(
          prefs.preferred_border,
          input.origin.coords,
          input.destination.coords
        )
      : null;
  const candidates =
    preferredExtra && !crossingTouches(preferredExtra.countryPair, avoidCountries)
      ? [...baseCandidates, preferredExtra]
      : baseCandidates;

  const viaCoords = (input.via ?? [])
    .slice(0, MAX_VIA)
    .map((point) => point.coords);
  const [fastestDirect, viaListRaw, pins, waits, traffic, hatarinfo] = await Promise.all([
    viaCoords.length === 0
      ? withScenic(
          scenicPace,
          (c) => fetchDirectRoute(input.origin.coords, input.destination.coords, c),
          costing
        )
      : withScenic(
          scenicPace,
          (c) =>
            fetchRouteThrough(
              routeThroughPoints(
                input.origin.coords,
                viaCoords,
                input.destination.coords
              ),
              c
            ),
          costing
        ),
    Promise.all(
      candidates.slice(0, MAX_VIA).map(async (candidate) => {
        const routed = await withScenic(
          scenicPace,
          (c) =>
            fetchRouteThrough(
              routeThroughPoints(
                input.origin.coords,
                viaCoords,
                input.destination.coords,
                candidate.coords
              ),
              c
            ),
          costing
        );
        return [candidate.id, routed] as const;
      })
    ),
    pinsNear(
      input,
      candidates.map((candidate) => candidate.coords)
    ),
    loadWaits(
      candidates
        .map((candidate) => candidate.ppid)
        .filter((ppid): ppid is string => Boolean(ppid)),
      now
    ),
    borderTraffic(candidates),
    crossesHuRs ? loadHatarinfo(now.getTime()) : Promise.resolve(null),
  ]);
  if (!fastestDirect || fastestDirect.geometry.coordinates.length < 2) return null;

  // "Do not drive through": steer the road round the avoided countries, and
  // drop any border road that still enters one.
  const avoidance =
    avoidCountries.length > 0
      ? await routeAvoidingCountries({
          direct: fastestDirect,
          origin: input.origin.coords,
          destination: input.destination.coords,
          avoid: avoidCountries,
          fetchThrough: (crossings) =>
            fetchRouteThrough(
              routeThroughPoints(
                input.origin.coords,
                [...viaCoords, ...crossings],
                input.destination.coords
              ),
              costing
            ),
        })
      : null;
  const direct = avoidance?.route ?? fastestDirect;
  const viaList = viaListRaw.filter(
    (entry) => avoidedOnRoute(entry[1], avoidCountries).length === 0
  );

  const viaRoutes = new Map(
    viaList.filter((entry): entry is [string, ProvidedRoadRoute] =>
      Boolean(entry[1])
    )
  );
  const directLine = direct.geometry.coordinates as Array<[number, number]>;
  const onPath = new Set(
    candidates
      .filter(
        (candidate) =>
          distanceToPolylineKm(directLine, candidate.coords).distanceKm <=
          ON_PATH_KM
      )
      .map((candidate) => candidate.id)
  );

  const scoreInputs: BorderScoreInput[] = [];
  for (const candidate of candidates) {
    const routed = onPath.has(candidate.id)
      ? direct
      : viaRoutes.get(candidate.id);
    if (!routed) continue;
    const line = routed.geometry.coordinates as Array<[number, number]>;
    const along = distanceToPolylineKm(line, candidate.coords);
    const driveMin = routed.duration_min;
    const fraction =
      routed.distance_km > 0
        ? Math.min(1, along.alongKm / Math.max(lineLengthKm(line), 1))
        : 0;
    const eta = new Date(
      input.departAt.getTime() + fraction * driveMin * 60_000
    );
    const cached = candidate.ppid ? waits.get(candidate.ppid) : undefined;
    const community = communityAlongRoute(line, pins, now.getTime(), locale);
    scoreInputs.push({
      borderId: candidate.id,
      nameBg: candidate.nameBg,
      nameEn: candidate.nameEn,
      coords: candidate.coords,
      ppid: candidate.ppid,
      driveMin,
      distanceKm: routed.distance_km,
      wait: expectedWait({
        eta,
        now,
        locale,
        timeZone: timeZoneForBorderCrossing(candidate.id),
        forecast: cached?.forecast ?? null,
        dayStats: cached?.dayStats ?? null,
        current: cached?.current ?? null,
        localTypical: isHuRomaniaPreferenceId(candidate.id)
          ? []
          : candidate.localTypicalMinutes,
        licensed:
          isHungarySerbiaPlannerId(candidate.id) ||
          isHuRomaniaPreferenceId(candidate.id)
            ? false
            : isCrossingLicensed(candidate.id),
        trafficDelayMin: traffic.get(candidate.id) ?? null,
        hatarinfo: hatarinfoFor(
          hatarinfo,
          candidate.id,
          input.origin.coords,
          input.destination.coords
        ),
      }),
      communityPenaltyMin: community.penaltyMin,
    });
  }

  const preferredBorder =
    input.routeChoice?.kind === "border"
      ? input.routeChoice.border_id
      : prefs.preferred_border;
  let borders: ScoredBorder[] = applyPreferredBorder(
    scoreBorderOptions(scoreInputs, locale),
    preferredBorder,
    locale
  );
  let chosen = borders.find((border) => border.chosen) ?? null;
  let chosenRoute: ProvidedRoadRoute = direct;
  if (
    input.routeChoice?.kind === "valhalla_alternate" &&
    direct.alternatives[0]
  ) {
    const alt = direct.alternatives[0];
    chosenRoute = {
      provider: direct.provider,
      distance_km: alt.distance_km,
      duration_min: alt.duration_min,
      geometry: alt.geometry,
      maneuvers: alt.maneuvers,
      alternatives: direct.alternatives,
    };
    const onAlt = borders
      .filter(
        (border) =>
          distanceToPolylineKm(
            chosenRoute.geometry.coordinates as Array<[number, number]>,
            border.coords
          ).distanceKm <= ON_PATH_KM
      )
      .sort((a, b) => a.totalMin - b.totalMin);
    if (onAlt[0]) {
      chosen = onAlt[0];
      borders = borders.map((border) => ({
        ...border,
        chosen: border.borderId === onAlt[0]!.borderId,
        reasonCode:
          border.borderId === onAlt[0]!.borderId
            ? ("preferred" as const)
            : border.reasonCode,
        reason:
          border.borderId === onAlt[0]!.borderId
            ? formatTemplate(plannerCopy.border.pickedAlternate, {
                name: borderDisplayName(locale, {
                  id: border.borderId,
                  name_bg: border.nameBg,
                  name_en: border.nameEn,
                }),
              })
            : border.reason,
      }));
    }
  } else if (
    chosen &&
    !onPath.has(chosen.borderId) &&
    viaRoutes.get(chosen.borderId)
  ) {
    chosenRoute = viaRoutes.get(chosen.borderId)!;
  }
  const chosenLine = chosenRoute.geometry.coordinates as Array<
    [number, number]
  >;
  if (!mayCrossBg || viaDecidesRoad) {
    const onPathBg = onPathBulgarianCrossing(chosenLine);
    if (
      onPathBg &&
      !borders.some((border) => border.borderId === onPathBg.id)
    ) {
      const attached = await onPathBulgarianBorderInfo({
        crossing: onPathBg,
        line: chosenLine,
        departAt: input.departAt,
        driveMin: chosenRoute.duration_min,
        distanceKm: chosenRoute.distance_km,
        now,
        locale,
        waits,
        traffic: traffic.get(onPathBg.id) ?? null,
      });
      if (attached) borders = [...borders, attached];
    }
  }
  if (!huRsIsRouteChoice && crossesHuRs) {
    const attached = await serbiaHungaryOnRoute({
      line: chosenLine,
      snapshot: hatarinfo,
      origin: input.origin.coords,
      destination: input.destination.coords,
      now,
      driveMin: chosenRoute.duration_min,
      distanceKm: chosenRoute.distance_km,
      locale,
    });
    if (
      attached &&
      !borders.some((border) => border.borderId === attached.borderId)
    ) {
      borders = [...borders, attached];
    }
  }
  const roadKm = chosenRoute.distance_km;
  const geometryKm = Math.max(1, lineLengthKm(chosenLine));
  const community = communityAlongRoute(chosenLine, pins, now.getTime(), locale);
  const borderAlong =
    chosen == null
      ? null
      : distanceToPolylineKm(chosenLine, chosen.coords).alongKm;
  const countries = countriesAlongRoute({
    geometry: chosenRoute.geometry,
    origin: { coords: input.origin.coords },
    destination: { coords: input.destination.coords },
  });
  const bulletinFuel =
    input.vehicle.fuel_type === "petrol" || input.vehicle.fuel_type === "diesel"
      ? input.vehicle.fuel_type
      : null;
  const borderRoadKm =
    borderAlong == null ? null : (borderAlong / geometryKm) * roadKm;
  const windows = fuelWindows(roadKm, input.vehicle);
  const fuelStops: FuelTimedStop[] = windows.map((window) => ({
    kind: input.vehicle.energy === "charge" ? "charge" : "fuel",
    distanceKm: window.windowEndKm,
    etaMin:
      (window.windowEndKm / Math.max(roadKm, 1)) * chosenRoute.duration_min,
  }));
  const merged = mergeDrivingBreaks({
    driveMin: chosenRoute.duration_min,
    distanceKm: roadKm,
    breakEveryMin: effectiveBreakEveryMin(prefs),
    mergeWithinMin: 30,
    overnightAfterMin: day.overnight
      ? day.overnightAfterMin
      : chosenRoute.duration_min + 1,
    overnightAtMin: day.overnightAtMin,
    fuelStops,
    noRestUnderMin: input.truck ? 0 : noRestUnderMin(prefs),
  });
  const preliminaryWait = chosen?.wait.minutes ?? 0;
  const sleepAnchor = sleepShifts({
    driveMin: chosenRoute.duration_min,
    overnight: day.overnight,
    overnightAfterMin: day.overnight
      ? day.overnightAfterMin
      : chosenRoute.duration_min + 1,
    overnightAtMin: day.overnightAtMin,
  });
  const breakStops = merged.map((stop) => ({
    etaMin: stop.etaMin,
    kinds: stop.kinds,
  }));
  const sleepResolved = resolveSleepShifts({
    departAt: input.departAt,
    shifts: sleepAnchor,
    extraWaitMin: (drivingMin) => {
      if (borderRoadKm == null) return 0;
      const roadAt =
        (drivingMin / Math.max(chosenRoute.duration_min, 1)) * roadKm;
      return roadAt >= borderRoadKm - 1 ? preliminaryWait : 0;
    },
    timeZoneAt: (drivingMin) => {
      const km =
        (drivingMin / Math.max(chosenRoute.duration_min, 1)) * roadKm;
      const point = pointAtDistance(chosenLine, km);
      const country = countryCodeAtPoint(point.lng, point.lat);
      return timeZoneForCountry(country);
    },
    breakStops,
    withChildren: prefs.with_children,
  });
  borders = refreshBorderWaits({
    borders,
    scoreInputs,
    chosenId: chosen?.borderId ?? null,
    departAt: input.departAt,
    borderRoadKm,
    driveMin: chosenRoute.duration_min,
    roadKm,
    sleepShifts: sleepResolved,
    breakStops,
    withChildren: prefs.with_children,
    now,
    hatarinfo,
    origin: input.origin.coords,
    destination: input.destination.coords,
    candidates,
    waits,
    traffic,
    locale,
  });
  borders = rescoreBordersAfterWaitUpdate(borders, locale);
  const chosenBorder = borders.find((border) => border.chosen) ?? null;
  const borderWaitForWeather = chosenBorder?.wait.minutes ?? 0;

  const [corridor, weather, averageDetails, chargers, hazardFeed] =
    await Promise.all([
      loadCorridorPlaces({
        line: chosenLine,
        extraTypes: [...scenicTypes(prefs), ...childAmenityTypes(prefs)],
      }),
      weatherAlongRoute({
        locale,
        line: chosenLine,
        departAt: input.departAt,
        durationMin: chosenRoute.duration_min,
        distanceKm: roadKm,
        borderAlongKm: borderRoadKm,
        borderWaitMin: borderWaitForWeather,
        sleepShifts: sleepResolved,
        breakStops,
        withChildren: prefs.with_children,
      }),
      bulletinFuel
        ? readMergedAverageDetails(countries, bulletinFuel)
        : Promise.resolve(
            new Map<
              string,
              { price: number; week: string; source: "ec-oil-bulletin" | "fuelo" }
            >()
          ),
      input.vehicle.energy === "charge"
        ? chargersAlong(chosenLine, geometryKm)
        : Promise.resolve([] as CorridorPlace[]),
      countries.includes("BG")
        ? loadRoadHazards(now.getTime())
        : Promise.resolve([]),
    ]);
  const roadHazards = hazardsAlongRoute(hazardFeed, chosenLine);
  const attentionSegments = hotspotsAlongRoute(loadHotspots(), chosenLine);

  const places = dedupeChargers([...corridor.places, ...chargers], chosenLine);
  const annotatedPlaces = annotatePlaces(chosenLine, roadKm, places);
  const fuelBudget = FUEL_LOOKUP_BUDGET[prefs.fuel_stop];
  const fuelStopCandidates = fuelStopStations(annotatedPlaces, merged, {
    perStop: fuelBudget.perStop,
    maxDetourKm: detourLimitKm(prefs),
  });
  const [flagRows, reportRows, officialPrices] = await Promise.all([
    safeFlags(places.map((place) => place.id)),
    safeReports(
      places.filter((place) => place.kind === "fuel").map((place) => place.id),
      bulletinFuel,
      now
    ),
    officialPricesFor(places, fuelStopCandidates, bulletinFuel, now, fuelBudget),
  ]);
  const flags = aggregateFlags(flagRows, now);
  const reports = newestReport(reportRows);

  const annotated = annotatedPlaces.map((place) =>
    applyPrice(place, officialPrices, reports, flags.get(place.id)?.weights)
  );
  const { attachments, sights, foodSpots } = attachStops({
    merged,
    places: annotated,
    preferences: prefs,
    vehicle: input.vehicle,
    driveMin: chosenRoute.duration_min,
    distanceKm: roadKm,
    countryAt: (lat, lng) => countryCodeAtPoint(lng, lat),
    averagePerLitre: (country) => averageDetails.get(country)?.price ?? null,
    locale,
  });

  const warnings: string[] = [];
  if (!corridor.ok) {
    warnings.push(plannerCopy.warnings.poiPartial);
  }
  if (
    chosenRoute.provider === "osrm" &&
    (prefs.avoid_motorways || prefs.avoid_tolls)
  ) {
    warnings.push(plannerCopy.warnings.osrmRouting);
  }
  if (prefs.pace === "scenic" && sights.length === 0) {
    warnings.push(plannerCopy.warnings.scenicEmpty);
  }
  for (const note of community.notes) {
    if (note.category === "bad_road" && note.from_km != null && note.to_km != null) {
      warnings.push(
        formatTemplate(plannerCopy.warnings.badRoadSegment, {
          from: String(note.from_km),
          to: String(note.to_km),
        })
      );
    }
  }
  for (const sleep of sleepResolved) {
    if (sleep.sleepMin > 0 && sleep.sleepMin < SLEEP_AIM_MIN) {
      warnings.push(
        formatTemplate(plannerCopy.warnings.sleepShort, {
          hours: String(Math.round((sleep.sleepMin / 60) * 10) / 10),
        })
      );
      break;
    }
  }
  const dayLimitMin = healthDayLimitH(prefs) * 60;
  const dayEdges = [0, ...sleepResolved.map((row) => row.afterDrivingMin), chosenRoute.duration_min];
  const longestDayMin = Math.max(
    ...dayEdges.slice(1).map((edge, index) => edge - dayEdges[index]!)
  );
  if (longestDayMin > dayLimitMin + 15) {
    warnings.push(
      formatTemplate(plannerCopy.warnings.longDay, {
        hours: String(Math.round((longestDayMin / 60) * 10) / 10),
        limit: String(healthDayLimitH(prefs)),
      })
    );
  }
  if (nightStart && chosenRoute.duration_min > 120) {
    warnings.push(
      prefs.drivers >= 2
        ? plannerCopy.warnings.nightSwap
        : plannerCopy.warnings.nightAlone
    );
  }
  const petWarning = (borderId: string | null) => {
    if (!petCrossingRisk(borderId, prefs)) return;
    const crossing = BORDER_CROSSINGS.find((row) => row.id === borderId);
    const text = formatTemplate(plannerCopy.warnings.petCrossing, {
      name: crossing ? borderDisplayName(locale, crossing) : String(borderId),
    });
    if (!warnings.includes(text)) warnings.push(text);
  };
  petWarning(chosen?.borderId ?? null);
  if (avoidance?.status === "failed") {
    warnings.push(
      formatTemplate(plannerCopy.warnings.avoidCountryFailed, {
        countries: avoidance.entered
          .map((code) => countryName(code, locale))
          .join(", "),
      })
    );
  }
  warnings.push(...hazardWarnings(roadHazards, locale));
  warnings.push(...hotspotWarnings(attentionSegments, locale));
  if (truck) {
    warnings.unshift(
      plannerCopy.warnings.truckRules,
      catalog(locale).truck.handoff
    );
    if (chosenRoute.provider !== "valhalla") {
      warnings.push(plannerCopy.warnings.truckUnchecked);
    }
  }

  const tolls = getRouteTolls({
    geometry: chosenRoute.geometry,
    origin: { coords: input.origin.coords },
    destination: { coords: input.destination.coords },
  });
  const breaksMinTotal = totalDwellMinutes(breakStops, prefs.with_children);
  const why = whyThisRoute({
    locale,
    borders: borders
      .filter(
        (border) =>
          border.reasonCode !== "serbia_hungary" &&
          border.reasonCode !== "on_path"
      )
      .map((border) => ({
        chosen: border.chosen,
        borderId: border.borderId,
        nameBg: border.nameBg,
        nameEn: border.nameEn,
        totalMin: border.totalMin,
        waitMinutes: border.wait.minutes,
        driveMin: border.driveMin,
        distanceKm: border.distanceKm,
      })),
    directDurationMin: direct.duration_min,
    directDistanceKm: direct.distance_km,
    chosenDurationMin: chosenRoute.duration_min,
    chosenDistanceKm: roadKm,
    incidents: community.notes.map((note) => ({
      title: note.title,
      penaltyMin: note.penalty_min,
    })),
    preferences: prefs,
    breaksMin: breaksMinTotal,
  });
  const hazard = hazardReason(roadHazards, locale);
  if (hazard) why.push(hazard);
  const attention = hotspotReason(attentionSegments, locale);
  if (attention) why.push(attention);

  const plan = assembleTripPlan({
    locale,
    now,
    departAt: input.departAt,
    vehicle: input.vehicle,
    fromProfile: input.fromProfile,
    origin: { label: input.origin.label, coords: input.origin.coords },
    destination: {
      label: input.destination.label,
      coords: input.destination.coords,
    },
    distanceKm: roadKm,
    durationMin: chosenRoute.duration_min,
    geometry: chosenRoute.geometry,
    maneuvers: chosenRoute.maneuvers,
    routingSource: chosenRoute.provider,
    scenic: chosenRoute.scenic ?? null,
    borders,
    borderAlongKm: borderRoadKm,
    sleepShifts: sleepResolved,
    merged,
    attachments,
    sights,
    foodSpots,
    returnAt: input.returnAt ?? null,
    community,
    warnings,
    preferences: prefs,
    checklist: buildChecklist({
      locale,
      countries,
      departAt: input.departAt,
      withPet: prefs.with_pet,
      withChildren: prefs.with_children,
      childrenAges: prefs.children_ages,
      tolls,
      // The daily rest is taken in the cab: nothing to book.
      hasOvernight:
        !truck && merged.some((stop) => stop.kinds.includes("overnight")),
      truck: truck ? { hazmat: truck.hazmat } : null,
    }),
    weather,
    fuelAverages: fuelAveragesForCountries({
      countries,
      fuel: input.vehicle.fuel_type,
      known: averageDetails,
      locale,
    }),
    countryAt: (lng, lat) => countryCodeAtPoint(lng, lat),
    averageFor: (country) => {
      const row = averageDetails.get(country);
      return row ? { price: row.price, week: row.week } : null;
    },
    roadHazards,
    attentionSegments,
    why,
  });

  const route_options = buildRouteOptions({
    origin: input.origin.coords,
    destination: input.destination.coords,
    originCountry,
    destinationCountry,
    direct,
    viaRoutes,
    onPath,
    borders,
    chosenRoute,
    chosenBorder,
    preferences: prefs,
    activeChoice: input.routeChoice,
    via: input.via,
    locale,
  });
  const altBorder = route_options.alternative?.border_id ?? null;
  if (altBorder && petCrossingRisk(altBorder, prefs)) {
    petWarning(altBorder);
    const last = warnings[warnings.length - 1];
    if (last && !plan.warnings.includes(last)) plan.warnings.push(last);
  }

  const driver_plan = swapActive(prefs)
    ? buildDriverPlan({
        drivers: prefs.drivers,
        stops: plan.stops,
        startLabel: plan.route.origin.label,
        startEta: plan.depart_at,
        endLabel: plan.route.destination.label,
        endEta:
          plan.route.arrive_at ??
          new Date(
            Date.parse(plan.depart_at) + plan.route.total_min * 60_000
          ).toISOString(),
        totalKm: plan.route.distance_km,
        totalDrivingMin: plan.route.duration_min,
        stintMin: nightStart ? NIGHT_STINT_MIN : undefined,
      })
    : null;

  if (!truck) return { ...plan, route_options, driver_plan };

  // Lorry bans: the planned driving in each country against its weekend,
  // holiday and night windows.
  const ranges = countryRanges(
    plan.route.geometry.coordinates as Array<[number, number]>,
    plan.route.distance_km,
    (lng, lat) => countryCodeAtPoint(lng, lat)
  );
  const truck_bans = findTruckBans({
    legs: legsFromPlan(plan),
    ranges,
    weightT: truck.weight_t,
    timeZoneFor: zoneForCountry,
  });
  plan.warnings.push(...truckBanWarnings(truck_bans, locale));
  const noticeCountries = [...new Set(ranges.map((range) => range.country))].filter(
    (code) => TRUCK_BAN_NOTICE[code] != null && truck.weight_t > TRUCK_BAN_NOTICE[code]!
  );
  if (noticeCountries.length > 0) {
    plan.warnings.push(
      formatTemplate(plannerCopy.warnings.truckBanNotice, {
        countries: noticeCountries.map((code) => countryLabel(code, locale)).join(", "),
      })
    );
  }
  // Daily driving: 9 h, 10 h at most twice a week.
  const days = drivingPerDay(plan.route.duration_min, plan.stops);
  const extended = days.filter(
    (min) => min > TRUCK_RULES.dailyDrivingMin && min <= EXTENDED_DAY_MIN
  ).length;
  days.forEach((min, index) => {
    if (min <= TRUCK_RULES.dailyDrivingMin) return;
    plan.warnings.push(
      formatTemplate(
        min > EXTENDED_DAY_MIN || extended > 2
          ? plannerCopy.warnings.truckDayOver
          : plannerCopy.warnings.truckDayExtended,
        {
          day: String(index + 1),
          hours: formatClockDuration(min, unitsFrom(catalog(locale))),
        }
      )
    );
  });
  if (plan.route.duration_min > TRUCK_RULES.weeklyDrivingMin) {
    plan.warnings.push(
      formatTemplate(plannerCopy.warnings.truckWeekly, {
        hours: String(Math.round(plan.route.duration_min / 60)),
      })
    );
  }
  const tripDays =
    (Date.parse(plan.route.arrive_at ?? plan.depart_at) - Date.parse(plan.depart_at)) /
    86_400_000;
  if (tripDays > TRUCK_RULES.daysBeforeWeeklyRest) {
    plan.warnings.push(plannerCopy.warnings.truckWeeklyRest);
  }
  return { ...plan, route_options, driver_plan, truck, truck_bans };
}

/** Border posts whose table says lorries cross there; unknown posts are allowed. */
function crossingTakesTrucks(id: string): boolean {
  const row = BORDER_CROSSINGS.find((crossing) => crossing.id === id);
  return !row?.vehicle_codes || row.vehicle_codes.includes("truck");
}

function countryLabel(code: string, locale: Locale): string {
  try {
    return new Intl.DisplayNames([localeTag(locale)], { type: "region" }).of(code) ?? code;
  } catch {
    return code;
  }
}

function truckBanWarnings(hits: BanHit[], locale: Locale): string[] {
  const copy = catalog(locale);
  const ruleLabel = {
    weekend: copy.truck.ruleWeekend,
    holiday: copy.truck.ruleHoliday,
    night: copy.truck.ruleNight,
    summer: copy.truck.ruleSummer,
  } as const;
  return hits.map((hit) => {
    const zone = zoneForCountry(hit.country);
    const format = new Intl.DateTimeFormat(localeTag(locale), {
      timeZone: zone,
      weekday: "short",
      day: "numeric",
      month: "short",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    });
    return formatTemplate(copy.planner.warnings.truckBan, {
      country: countryLabel(hit.country, locale),
      rule: ruleLabel[hit.type],
      from: format.format(new Date(hit.from)),
      to: format.format(new Date(hit.to)),
    });
  });
}

function applyPrice(
  place: AnnotatedPlace,
  official: Map<string, KnownPrice>,
  reports: Map<string, { amount: number; at: string }>,
  flagWeights: Record<string, number> | undefined
): AnnotatedPlace {
  const report = reports.get(place.id);
  if (report) {
    return {
      ...place,
      flagWeights,
      priceAmount: report.amount,
      priceBasis: "community",
      priceSource: "community",
      observedAt: report.at,
    };
  }
  const known = official.get(place.id);
  if (known) {
    return {
      ...place,
      flagWeights,
      priceAmount: known.amount,
      priceBasis: "official",
      priceSource: known.source,
      observedAt: known.observedAt,
    };
  }
  return { ...place, flagWeights };
}

/**
 * Stations worth a price lookup: the few nearest the route in the 40 km before
 * each fuel stop. The old "first eight along the whole route" left every stop
 * after the first hundred kilometres without a price.
 */
export function fuelStopStations(
  places: Array<{
    id: string;
    kind: string;
    lat: number;
    lng: number;
    alongKm: number;
    detourKm: number;
    name?: string;
    brand?: string | null;
  }>,
  merged: Array<{ kinds: string[]; distanceKm: number }>,
  options: { perStop?: number; maxDetourKm?: number } = {}
): string[] {
  const perStop = options.perStop ?? FUEL_LOOKUP_BUDGET.on_route.perStop;
  const maxDetourKm = options.maxDetourKm ?? Infinity;
  const ids: string[] = [];
  const seen = new Set<string>();
  for (const stop of merged) {
    if (!stop.kinds.includes("fuel")) continue;
    const near = places
      .filter(
        (place) =>
          place.kind === "fuel" &&
          place.alongKm >= stop.distanceKm - FUEL_LOOKBACK_KM &&
          place.alongKm <= stop.distanceKm &&
          // Stations the stop could never pick are not worth a metered call.
          place.detourKm <= maxDetourKm &&
          (timingRules().kind === "truck" ||
            !isTruckOnlyStation({ name: place.name ?? "", brand: place.brand }))
      )
      .sort((a, b) => a.detourKm - b.detourKm)
      .slice(0, perStop);
    for (const place of near) {
      if (seen.has(place.id)) continue;
      seen.add(place.id);
      ids.push(place.id);
    }
  }
  return ids;
}

async function officialPricesFor(
  places: CorridorPlace[],
  stopStationIds: string[],
  fuel: "petrol" | "diesel" | null,
  now: Date,
  budget: { total: number; fuelo: number } = FUEL_LOOKUP_BUDGET.on_route
): Promise<Map<string, KnownPrice>> {
  const found = new Map<string, KnownPrice>();
  if (!fuel) return found;
  const wanted = new Set(stopStationIds);
  const fuelPlaces = places.filter((place) => place.kind === "fuel");
  // Stations at planned stops first, then the old "first on the route" ones.
  const ordered = [
    ...fuelPlaces.filter((place) => wanted.has(place.id)),
    ...fuelPlaces.filter((place) => !wanted.has(place.id)),
  ];
  // AT and DE have free official lists. Elsewhere Fuelo Pro answers, but each
  // station costs a metered call, so only stations at planned stops are asked.
  // Below the day's reserve the plan uses country averages instead of Fuelo.
  const fuelo = fueloStationPricesEnabled() && fueloHasQuota(FUELO_PLAN_RESERVE);
  let fueloLeft = budget.fuelo;
  const candidates = ordered
    .filter((place) => {
      const country = countryCodeAtPoint(place.lng, place.lat);
      if (country === "AT" || country === "DE") return true;
      if (!fuelo || !wanted.has(place.id) || !country || !FUELO_COUNTRIES.has(country)) return false;
      if (fueloLeft <= 0) return false;
      fueloLeft -= 1;
      return true;
    })
    .slice(0, budget.total);
  // Small batches keep the free price APIs (Tankerkönig, E-Control) within their rate limits.
  const looked: Array<readonly [string, KnownPrice] | null> = [];
  for (let i = 0; i < candidates.length; i += 4) {
    const batch = await Promise.all(
      candidates.slice(i, i + 4).map(async (place) => {
        const country = countryCodeAtPoint(place.lng, place.lat);
        const result = await resolveStationPrice(
          { countryCode: country, fuel, lat: place.lat, lng: place.lng },
          { now }
        );
        return result.price ? ([place.id, result.price] as const) : null;
      })
    );
    looked.push(...batch);
  }
  for (const row of looked) {
    if (row) found.set(row[0], row[1]);
  }
  return found;
}

async function chargersAlong(
  line: Array<[number, number]>,
  geometryKm: number
): Promise<CorridorPlace[]> {
  const samples = [0.3, 0.7].map((fraction) =>
    pointAtDistance(line, geometryKm * fraction)
  );
  const batches = await Promise.all(
    samples.map(async (point) => {
      try {
        return await getEVStations(point.lng, point.lat, 20);
      } catch {
        return [];
      }
    })
  );
  const working = batches.flat().filter((station) => station.availability !== "unavailable");
  return working.map((station) => ({
    id: station.id.startsWith("ocm-") ? station.id : `ocm-${station.id}`,
    name: station.name,
    brand: station.operator || null,
    lat: station.coords.lat,
    lng: station.coords.lng,
    kind: "charging" as const,
    motorwayService: false,
    tags: {},
    alongM: null,
    distM: null,
    source: "openchargemap" as const,
  }));
}

function dedupeChargers(
  places: CorridorPlace[],
  line: Array<[number, number]>
): CorridorPlace[] {
  const kept: CorridorPlace[] = [];
  for (const place of places) {
    if (place.kind !== "charging" || place.source !== "openchargemap") {
      kept.push(place);
      continue;
    }
    const nearOsm = places.some(
      (other) =>
        other.source !== "openchargemap" &&
        other.kind === "charging" &&
        haversineKm(
          { lng: place.lng, lat: place.lat },
          { lng: other.lng, lat: other.lat }
        ) < 0.15
    );
    if (
      !nearOsm &&
      distanceToPolylineKm(line, { lng: place.lng, lat: place.lat })
        .distanceKm <= 8
    ) {
      kept.push(place);
    }
  }
  return kept;
}

function newestReport(
  rows: Array<{ station_id: string; price: number; reported_at: string }>
): Map<string, { amount: number; at: string }> {
  const map = new Map<string, { amount: number; at: string }>();
  for (const row of rows) {
    const current = map.get(row.station_id);
    if (!current || row.reported_at > current.at) {
      map.set(row.station_id, { amount: row.price, at: row.reported_at });
    }
  }
  return map;
}

async function safeFlags(placeIds: string[]) {
  if (!isDatabaseConfigured() || placeIds.length === 0) return [];
  try {
    return await listPlaceFlags(placeIds);
  } catch {
    return [];
  }
}

async function safeReports(
  stationIds: string[],
  fuel: "petrol" | "diesel" | null,
  now: Date
) {
  if (!isDatabaseConfigured() || !fuel || stationIds.length === 0) return [];
  try {
    return await listValidFuelReports(stationIds, fuel, now);
  } catch {
    return [];
  }
}

async function borderTraffic(
  candidates: Array<{ id: string; coords: GeoPoint }>
): Promise<Map<string, number | null>> {
  const apiKey = process.env.TOMTOM_API_KEY?.trim();
  const targets = candidates.filter(
    (candidate) =>
      !isCrossingLicensed(candidate.id) ||
      isHungarySerbiaPlannerId(candidate.id)
  );
  if (!apiKey || targets.length === 0) return new Map();
  const rows = await Promise.all(
    targets.map(async (candidate) => {
      const delay = await trafficDelayNearBorder({
        coords: candidate.coords,
        apiKey,
      });
      return [candidate.id, delay] as const;
    })
  );
  return new Map(rows);
}

async function pinsNear(
  input: TripPlanRequest,
  extra: GeoPoint[]
): Promise<CommunityPin[]> {
  if (!isDatabaseConfigured()) return [];
  const points = [input.origin.coords, input.destination.coords, ...extra];
  const lngs = points.map((point) => point.lng);
  const lats = points.map((point) => point.lat);
  try {
    return await listPins({
      west: Math.min(...lngs) - 0.4,
      east: Math.max(...lngs) + 0.4,
      south: Math.min(...lats) - 0.4,
      north: Math.max(...lats) + 0.4,
    });
  } catch {
    return [];
  }
}

interface CachedWait {
  forecast: ReturnType<typeof parseForecast> | null;
  dayStats: ReturnType<typeof parseDayStats>;
  current: CurrentQueue | null;
}

async function loadWaits(
  ppids: string[],
  now: Date
): Promise<Map<string, CachedWait>> {
  const map = new Map<string, CachedWait>();
  if (ppids.length === 0 || !isDatabaseConfigured()) return map;
  const keys = ppids.flatMap((ppid) => [
    `forecast:${ppid}:24`,
    `day-stats:${ppid}`,
    `live:${ppid}`,
    `border-live:${ppid}`,
  ]);
  let rows: Awaited<ReturnType<typeof readNakordoniCache>> = [];
  try {
    rows = await readNakordoniCache(keys);
  } catch {
    return map;
  }
  const fresh = new Map(
    rows
      .filter((row) => nakordoniRowUsable(row, now))
      .map((row) => [row.key, row.payload])
  );
  for (const ppid of ppids) {
    const live = asCurrent(fresh.get(`live:${ppid}`));
    const borderLive = asCurrent(fresh.get(`border-live:${ppid}`));
    map.set(ppid, {
      forecast: fresh.has(`forecast:${ppid}:24`)
        ? parseForecast(fresh.get(`forecast:${ppid}:24`))
        : null,
      dayStats: fresh.has(`day-stats:${ppid}`)
        ? parseDayStats(fresh.get(`day-stats:${ppid}`))
        : null,
      current: live ?? borderLive,
    });
  }
  return map;
}

function refreshBorderWaits(input: {
  borders: ScoredBorder[];
  scoreInputs: BorderScoreInput[];
  chosenId: string | null;
  departAt: Date;
  borderRoadKm: number | null;
  driveMin: number;
  roadKm: number;
  sleepShifts: SleepShift[];
  breakStops: Array<{ etaMin: number; kinds: BreakKind[] }>;
  withChildren: boolean;
  now: Date;
  hatarinfo: HatarinfoSnapshot | null;
  origin: GeoPoint;
  destination: GeoPoint;
  candidates: BorderCandidate[];
  waits: Awaited<ReturnType<typeof loadWaits>>;
  traffic: Map<string, number | null>;
  locale: Locale;
}): ScoredBorder[] {
  if (!input.chosenId || input.borderRoadKm == null) return input.borders;
  const candidate = input.candidates.find((row) => row.id === input.chosenId);
  if (!candidate) return input.borders;
  const borderDrivingMin =
    (input.borderRoadKm / Math.max(input.roadKm, 1)) * input.driveMin;
  const sleepBefore = sleepMinutesBefore(borderDrivingMin, input.sleepShifts);
  const dwellBefore = dwellMinutesBefore(
    borderDrivingMin,
    input.breakStops,
    input.withChildren
  );
  const eta = new Date(
    input.departAt.getTime() +
      (borderDrivingMin + sleepBefore + dwellBefore) * 60_000
  );
  const cached = candidate.ppid ? input.waits.get(candidate.ppid) : undefined;
  const wait = expectedWait({
    eta,
    now: input.now,
    locale: input.locale,
    timeZone: timeZoneForBorderCrossing(candidate.id),
    forecast: cached?.forecast ?? null,
    dayStats: cached?.dayStats ?? null,
    current: cached?.current ?? null,
    localTypical: isHuRomaniaPreferenceId(candidate.id)
      ? []
      : candidate.localTypicalMinutes,
    licensed:
      isHungarySerbiaPlannerId(candidate.id) ||
      isHuRomaniaPreferenceId(candidate.id)
        ? false
        : isCrossingLicensed(candidate.id),
    trafficDelayMin: input.traffic.get(candidate.id) ?? null,
    hatarinfo: hatarinfoFor(
      input.hatarinfo,
      candidate.id,
      input.origin,
      input.destination
    ),
  });
  return input.borders.map((border) =>
    border.borderId === input.chosenId
      ? {
          ...border,
          wait,
          totalMin: border.driveMin + wait.minutes + border.communityPenaltyMin,
        }
      : border
  );
}

function hatarinfoFor(
  snapshot: HatarinfoSnapshot | null,
  crossingId: string,
  origin: GeoPoint,
  destination: GeoPoint
) {
  const reading = hatarinfoReading(
    snapshot,
    crossingId,
    hungarySerbiaDirection(origin, destination)
  );
  if (!reading) return null;
  return {
    minutes: reading.minutes,
    band: reading.band,
    observedAt: reading.observedAt,
  };
}

async function onPathBulgarianBorderInfo(input: {
  crossing: BorderCandidate;
  line: Array<[number, number]>;
  departAt: Date;
  driveMin: number;
  distanceKm: number;
  now: Date;
  locale: Locale;
  waits: Map<string, CachedWait>;
  traffic: number | null;
}): Promise<ScoredBorder | null> {
  const along = distanceToPolylineKm(input.line, input.crossing.coords);
  const fraction =
    input.distanceKm > 0
      ? Math.min(1, along.alongKm / Math.max(lineLengthKm(input.line), 1))
      : 0;
  const eta = new Date(
    input.departAt.getTime() + fraction * input.driveMin * 60_000
  );
  const cached = input.crossing.ppid
    ? input.waits.get(input.crossing.ppid)
    : undefined;
  const wait = expectedWait({
    eta,
    now: input.now,
    locale: input.locale,
    forecast: cached?.forecast ?? null,
    dayStats: cached?.dayStats ?? null,
    current: cached?.current ?? null,
    localTypical: input.crossing.localTypicalMinutes,
    licensed: isCrossingLicensed(input.crossing.id),
    trafficDelayMin: input.traffic,
    hatarinfo: null,
  });
  const borderCopy = catalog(input.locale).planner.border;
  return {
    borderId: input.crossing.id,
    nameBg: input.crossing.nameBg,
    nameEn: input.crossing.nameEn,
    coords: input.crossing.coords,
    ppid: input.crossing.ppid,
    driveMin: input.driveMin,
    distanceKm: input.distanceKm,
    wait,
    communityPenaltyMin: 0,
    totalMin: input.driveMin + wait.minutes,
    chosen: false,
    reasonCode: "on_path",
    reason: formatTemplate(borderCopy.onPathBg, {
      name: borderDisplayName(input.locale, {
        id: input.crossing.id,
        name_bg: input.crossing.nameBg,
        name_en: input.crossing.nameEn,
      }),
    }),
  };
}

async function serbiaHungaryOnRoute(input: {
  line: Array<[number, number]>;
  snapshot: HatarinfoSnapshot | null;
  origin: GeoPoint;
  destination: GeoPoint;
  now: Date;
  driveMin: number;
  distanceKm: number;
  locale: Locale;
}): Promise<ScoredBorder | null> {
  const near = nearestHungarySerbiaCrossing(input.line);
  if (!near) return null;
  const delay = await trafficDelayNearBorder({
    coords: near.coords,
    apiKey: process.env.TOMTOM_API_KEY,
  });
  const wait = expectedWait({
    eta: input.now,
    now: input.now,
    locale: input.locale,
    forecast: null,
    dayStats: null,
    current: null,
    localTypical: near.localTypicalMinutes,
    licensed: false,
    trafficDelayMin: delay,
    hatarinfo: hatarinfoFor(
      input.snapshot,
      near.id,
      input.origin,
      input.destination
    ),
  });
  const borderCopy = catalog(input.locale).planner.border;
  return {
    borderId: near.id,
    nameBg: near.nameBg,
    nameEn: near.nameEn,
    coords: near.coords,
    ppid: near.ppid,
    driveMin: input.driveMin,
    distanceKm: input.distanceKm,
    wait,
    communityPenaltyMin: 0,
    totalMin: input.driveMin + wait.minutes,
    chosen: false,
    reasonCode: "serbia_hungary",
    reason: formatTemplate(borderCopy.onRouteHuRs, {
      name: borderDisplayName(input.locale, {
        id: near.id,
        name_bg: near.nameBg,
        name_en: near.nameEn,
      }),
    }),
  };
}

function asCurrent(payload: unknown): CurrentQueue | null {
  if (!payload || typeof payload !== "object") return null;
  const row = payload as CurrentQueue;
  if (row.waitMin == null && row.queueNow == null) return null;
  return {
    waitMin: row.waitMin ?? null,
    queueNow: row.queueNow ?? null,
    quality: row.quality ?? null,
    observedAt: row.observedAt ?? null,
    ageMin: row.ageMin ?? null,
  };
}
