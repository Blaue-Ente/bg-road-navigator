"use client";

import { FuelFilterBar, EMPTY_FUEL_FILTER, type FuelFilterState } from "@/components/fuel/FuelFilterBar";
import { FuelSortBar } from "@/components/fuel/FuelSortBar";
import {
  countPriced,
  sortByDistance,
  sortByPrice,
  sortFuelChoices,
  sortFuelFor,
  withDistanceFrom,
} from "@/lib/fuel/sort";
import { useSettingsStore } from "@/lib/stores/settings.store";
import { useUserStore } from "@/lib/stores/user.store";
import { useVehicles } from "@/lib/hooks/useVehicles";
import { filterChargers, filterStationsByFuel } from "@/lib/fuel/filters";
import { useMessages } from "@/components/i18n/LocaleProvider";

import { useEffect, useMemo, useState, type ReactNode } from "react";
import { useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { useFuelStations } from "@/lib/hooks/useFuelStations";
import { useRouteStore } from "@/lib/stores/route.store";
import { useMapStore } from "@/lib/stores/map.store";
import { useGeolocation } from "@/lib/hooks/useGeolocation";
import { isInEurope } from "@/lib/geo/bounds";
import { FuelStationCard } from "@/components/fuel/FuelStationCard";
import { EVChargerCard } from "@/components/fuel/EVChargerCard";
import { PageHeader } from "@/components/ui/PageHeader";
import { WazeCard } from "@/components/ui/WazeCard";
import { PageSkeleton } from "@/components/ui/PageSkeleton";
import { sampleRouteCoordinates } from "@/lib/utils/route-fuel-sample";
import { formatTemplate } from "@/lib/i18n/format-template";
import Link from "next/link";
import { FuelEstimateCard } from "@/components/route/FuelEstimateCard";
import { fuelPageViewModel } from "@/lib/fuel/fuel-page-view";
import { locateStatusMessageCode } from "@/lib/hooks/useGeolocation";

/** The box searched around a point: about 30 km each way. */
function boxAround(lng: number, lat: number) {
  return {
    w: Math.round((lng - 0.35) * 100) / 100,
    s: Math.round((lat - 0.25) * 100) / 100,
    e: Math.round((lng + 0.35) * 100) / 100,
    n: Math.round((lat + 0.25) * 100) / 100,
  };
}

/**
 * Without the driver's position the list shows Sofia. The station search
 * only reaches about 10 km from the middle of the box, so a box over all of
 * Bulgaria listed the one station nearest the Balkan range.
 */
const SOFIA_BBOX = boxAround(23.3219, 42.6977);

function FuelPageShell({
  subtitle,
  children,
}: {
  subtitle: string;
  children: ReactNode;
}) {
  const m = useMessages();
  return (
    <div className="waze-page">
      <div className="mx-auto max-w-4xl">
        <PageHeader title={m.fuelPage.title} subtitle={subtitle} />
        {children}
      </div>
    </div>
  );
}

function FuelPageContent() {
  const m = useMessages();
  const searchParams = useSearchParams();
  const wantRoute = searchParams.get("route") === "1";
  const activeRoute = useRouteStore((s) => s.activeRoute);

  const routePolyline = useMemo(() => {
    if (!wantRoute || !activeRoute?.geometry?.coordinates?.length)
      return undefined;
    const samples = sampleRouteCoordinates(
      activeRoute.geometry.coordinates as [number, number][],
      100,
      10
    );
    return samples
      .map((p) => `${p.lng.toFixed(4)},${p.lat.toFixed(4)}`)
      .join(";");
  }, [wantRoute, activeRoute]);

  // Around the driver when the position is known, otherwise Sofia.
  const userLocation = useMapStore((s) => s.userLocation);
  const locateStatus = useMapStore((s) => s.locateStatus);
  const { getCurrentLocation } = useGeolocation();
  useEffect(() => {
    if (wantRoute || useMapStore.getState().userLocation) return;
    void getCurrentLocation({ coarse: true });
  }, [wantRoute, getCurrentLocation]);
  const driver =
    userLocation && isInEurope(userLocation.lng, userLocation.lat) ? userLocation : null;
  const nearUser = driver ? boxAround(driver.lng, driver.lat) : null;
  const bbox = routePolyline ? undefined : (nearUser ?? SOFIA_BBOX);
  const areaSubtitle = routePolyline
    ? m.fuelPage.subtitleRoute
    : nearUser
      ? m.fuelPage.subtitleNearYou
      : m.fuelPage.subtitleSofia;
  const locateCode = locateStatusMessageCode(locateStatus);
  const locateNote =
    locateCode && locateCode !== "locating" ? m.location.geo[locateCode] : null;
  const [filter, setFilter] = useState<FuelFilterState>(EMPTY_FUEL_FILTER);
  const sortBy = useSettingsStore((s) => s.fuelSortBy);
  const pickedFuel = useSettingsStore((s) => s.fuelSortFuel);
  const setSortBy = useSettingsStore((s) => s.setFuelSortBy);
  const setSortFuel = useSettingsStore((s) => s.setFuelSortFuel);
  const profileFuel = useUserStore((s) => s.profile?.fuel_type);
  const signedIn = useUserStore((s) => Boolean(s.session));
  const { activeVehicle } = useVehicles(signedIn);
  const { data, isLoading, isError, refetch, isFetching } = useFuelStations(
    bbox,
    {
      routePolyline,
    }
  );

  if (isLoading) {
    return <PageSkeleton label={m.fuelPage.loading} title={m.fuelPage.title} />;
  }

  if (isError || !data) {
    const view = fuelPageViewModel({ fetchStatus: "error", stationCount: 0 });
    return (
      <FuelPageShell subtitle={areaSubtitle}>
        <WazeCard className="space-y-3 p-4">
          <p className="text-sm text-[var(--waze-text-secondary)]">
            {m.fuelPage.unavailable}
          </p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => void refetch()}
              disabled={isFetching}
              className="waze-btn-secondary min-h-11 px-4 text-sm"
            >
              {isFetching ? m.fuelPage.retrying : m.fuelPage.retry}
            </button>
            {view.showPlanLink ? (
              <Link
                href="/route"
                className="waze-btn-primary inline-flex min-h-11 items-center px-4 text-sm"
              >
                {m.fuelPage.planRouteLink}
              </Link>
            ) : null}
          </div>
        </WazeCard>
      </FuelPageShell>
    );
  }

  const sortFuel = sortFuelFor({
    picked: pickedFuel,
    filtered: filter.fuels,
    vehicle: activeVehicle?.fuel_type ?? profileFuel,
  });
  const matching = withDistanceFrom(
    filterStationsByFuel(data.fuelStations, filter.fuels),
    driver
  );
  const shownStations =
    sortBy === "price" ? sortByPrice(matching, sortFuel) : sortByDistance(matching);
  const shownChargers = sortByDistance(
    withDistanceFrom(filterChargers(data.evStations, filter), driver)
  );
  const view = fuelPageViewModel({
    fetchStatus: "ok",
    stationCount: data.fuelStations.length,
    degraded: data.degraded,
  });
  const emptyMessage =
    view.emptyCopyKey === "unavailable"
      ? m.fuelPage.unavailable
      : view.emptyCopyKey === "noneHere"
        ? m.fuelPage.noneHere
        : null;

  return (
    <FuelPageShell subtitle={areaSubtitle}>
      {!routePolyline && !nearUser && (
        <WazeCard className="mb-4 flex flex-wrap items-center gap-3">
          <div className="min-w-0 flex-1 basis-56">
            <p className="text-sm text-[var(--waze-text-secondary)]">
              {m.fuelPage.askLocation}
            </p>
            {locateNote ? (
              <p role="status" className="mt-1 text-xs text-[var(--waze-text-muted)]">
                {locateNote}
              </p>
            ) : null}
          </div>
          <button
            type="button"
            onClick={() => void getCurrentLocation()}
            disabled={locateStatus === "locating"}
            className="waze-btn-secondary min-h-11 shrink-0 px-4 text-sm"
          >
            {m.fuelPage.nearMe}
          </button>
        </WazeCard>
      )}
      {wantRoute && !activeRoute && (
        <WazeCard className="mb-4">
          <p className="text-sm text-[var(--waze-text-secondary)]">
            {m.fuelPage.noActiveRoute}
          </p>
        </WazeCard>
      )}

      {data.degraded && data.fuelStations.length > 0 && (
        <WazeCard className="mb-4">
          <p className="text-sm text-[var(--waze-text-secondary)]">
            {m.fuelPage.degraded}
          </p>
        </WazeCard>
      )}

      {activeRoute && (
        <div className="mb-4">
          <FuelEstimateCard distanceKm={activeRoute.distance_km} />
        </div>
      )}

      <FuelFilterBar value={filter} onChange={setFilter} />

      <div className="grid grid-cols-1 gap-8">
        <section>
          <h2 className="mb-4 text-xs font-semibold uppercase tracking-wider text-[var(--waze-accent-text)]">
            {formatTemplate(m.fuelPage.sectionHeading, {
              label: m.fuelPage.stations,
              count:
                shownStations.length === data.fuelStations.length
                  ? String(data.fuelStations.length)
                  : formatTemplate(m.fuelFilter.shown, {
                      shown: String(shownStations.length),
                      total: String(data.fuelStations.length),
                    }),
            })}
          </h2>
          {shownStations.length > 1 ? (
            <FuelSortBar
              by={sortBy}
              fuel={sortFuel}
              fuels={sortFuelChoices(filter.fuels)}
              priced={countPriced(shownStations, sortFuel)}
              total={shownStations.length}
              fromDriver={driver != null}
              onBy={setSortBy}
              onFuel={setSortFuel}
            />
          ) : null}
          <div className="space-y-3">
            {data.fuelStations.length > 0 && shownStations.length === 0 ? (
              <p className="text-sm text-[var(--waze-text-secondary)]">{m.fuelFilter.noMatch}</p>
            ) : data.fuelStations.length === 0 ? (
              <div className="space-y-3">
                <p className="text-sm text-[var(--waze-text-secondary)]">
                  {emptyMessage ?? m.fuelPage.emptyStations}
                </p>
                <div className="flex flex-wrap gap-2">
                  {view.showRetry ? (
                    <button
                      type="button"
                      onClick={() => void refetch()}
                      disabled={isFetching}
                      className="waze-btn-secondary min-h-11 px-4 text-sm"
                    >
                      {isFetching ? m.fuelPage.retrying : m.fuelPage.retry}
                    </button>
                  ) : null}
                  {view.showPlanLink ? (
                    <Link
                      href="/route"
                      className="waze-btn-primary inline-flex min-h-11 items-center px-4 text-sm"
                    >
                      {m.fuelPage.planRouteLink}
                    </Link>
                  ) : null}
                </div>
                {view.showPlanLink ? (
                  <p className="text-xs text-[var(--waze-text-muted)]">
                    {m.fuelPage.planRouteHint}
                  </p>
                ) : null}
              </div>
            ) : (
              shownStations.map((station) => (
                <FuelStationCard key={station.id} station={station} />
              ))
            )}
          </div>
        </section>

        <section>
          <h2 className="mb-4 text-xs font-semibold uppercase tracking-wider text-[var(--waze-accent-text)]">
            {formatTemplate(m.fuelPage.sectionHeading, {
              label: m.fuelPage.ev,
              count:
                shownChargers.length === data.evStations.length
                  ? String(data.evStations.length)
                  : formatTemplate(m.fuelFilter.shown, {
                      shown: String(shownChargers.length),
                      total: String(data.evStations.length),
                    }),
            })}
          </h2>
          <div className="space-y-3">
            {data.evStations.length === 0 ? (
              <p className="text-sm text-[var(--waze-text-secondary)]">
                {m.fuelPage.emptyEv}
              </p>
            ) : shownChargers.length === 0 ? (
              <p className="text-sm text-[var(--waze-text-secondary)]">{m.fuelFilter.noMatch}</p>
            ) : (
              shownChargers.map((station) => (
                <EVChargerCard key={station.id} station={station} />
              ))
            )}
          </div>
        </section>
      </div>
    </FuelPageShell>
  );
}

export default function FuelPage() {
  const m = useMessages();
  return (
    <Suspense
      fallback={
        <PageSkeleton
          label={m.fuelPage.suspense}
          title={m.fuelPage.title}
          subtitle={m.seo.fuelDescription}
        />
      }
    >
      <FuelPageContent />
    </Suspense>
  );
}