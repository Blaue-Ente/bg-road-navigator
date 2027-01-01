"use client";

import { TripLoadingIcons } from "@/components/ui/TripLoadingIcons";
import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from "react";
import Link from "next/link";
import { useQueryClient } from "@tanstack/react-query";
import { useVehicles } from "@/lib/hooks/useVehicles";
import { ChevronDown, Star } from "lucide-react";
import { LocationSearchInput } from "@/components/route/LocationSearchInput";
import { TruckFields } from "@/components/truck/TruckFields";
import { activeTruck } from "@/lib/stores/truck.store";
import type { TruckProfile } from "@/lib/planner/truck";
import {
  BorderPreferenceFields,
  RouteStylePreferenceFields,
  SchedulePreferenceFields,
  TravelerPreferenceFields,
} from "@/components/route/PreferenceFields";
import { WazeCard } from "@/components/ui/WazeCard";
import { readApiError } from "@/lib/client/read-api-error";
import { buildFavoriteEnvelope } from "@/lib/planner/favorite-envelope";
import {
  fromDatetimeLocalValue,
  normalizePlannerPreferences,
} from "@/lib/planner/form-preferences";
import { MAX_VIA, type PlannerDraft } from "@/lib/planner/planner-draft";
import type { RoutePoint } from "@/types/route.types";
import type { TripPreferences } from "@/lib/planner/preferences";
import { timeZoneForCountry, timeZoneLabel } from "@/lib/geo/country-timezone";
import { formatTemplate } from "@/lib/i18n/format-template";
import {
  formatDepartInTimeZone,
  formatDepartLocaleDisplay,
  proposedDepartLocalValue,
} from "@/lib/planner/proposed-depart";
import { useRouteStore } from "@/lib/stores/route.store";
import { useUserStore, type Profile } from "@/lib/stores/user.store";
import type { MessageCatalog } from "@/lib/i18n/locales/bg";
import type { UserVehicle } from "@/lib/vehicles/types";
import { localeTag } from "@/lib/i18n/locale";
import { useLocale, useMessages } from "@/components/i18n/LocaleProvider";
import { committedPlace } from "@/lib/route/place-commit";
import { hasAdvancedPlannerOptions } from "@/lib/route/planner-advanced";
import { TripScopeSwitch } from "@/components/route/TripScopeSwitch";
import {
  domesticPreferences,
  shownPreferences,
  type TripScope,
  type TripScopeState,
} from "@/lib/route/trip-scope";

export interface PlanningSubmit {
  preferences: TripPreferences;
  departAt: string | null;
  /** The way back, when the driver gives a day; null for one way. */
  returnAt: string | null;
  fuelLevel: number;
  /** Garage car for this trip. Omitted: the server uses the default car. */
  vehicleId?: string;
  /** Truck mode (beta): the lorry, when chosen. */
  truck?: TruckProfile | null;
}

export function PlanningForm({
  draft,
  onChange,
  onReset,
  calculating,
  error,
  onSubmit,
  originQuery,
  destinationQuery,
  onOriginQueryChange,
  onDestinationQueryChange,
  onViaQueryChange,
  scope,
  onScopeChange,
}: {
  draft: PlannerDraft;
  onChange: (partial: Partial<PlannerDraft>) => void;
  onReset: () => void;
  calculating: boolean;
  error: string | null;
  onSubmit: (draft: PlanningSubmit) => void;
  originQuery: string;
  destinationQuery: string;
  onOriginQueryChange: (query: string) => void;
  onDestinationQueryChange: (query: string) => void;
  onViaQueryChange: (index: number, query: string) => void;
  scope: TripScopeState;
  onScopeChange: (scope: TripScope) => void;
}) {
  const m = useMessages();
  const locale = useLocale();
  const profile = useUserStore((state) => state.profile);
  const session = useUserStore((state) => state.session);
  const setProfile = useUserStore((state) => state.setProfile);
  const tripPlan = useRouteStore((state) => state.tripPlan);
  const queryClient = useQueryClient();
  const { vehicles, activeVehicle } = useVehicles(Boolean(session));
  const [pickedVehicleId, setPickedVehicleId] = useState<string | null>(null);
  const tripVehicle =
    vehicles.find((vehicle) => vehicle.id === pickedVehicleId) ?? activeVehicle;
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState<"settings" | "star" | "update" | null>(null);
  const { origin, destination, via } = draft;
  const prefs = draft.preferences;
  const domestic = scope.scope === "domestic";
  const { oneDay } = scope;
  const depart = draft.departLocal;
  const fuel = draft.fuelPercent;
  const proposedDepart = useMemo(() => proposedDepartLocalValue(), []);
  const morePanelId = useId();
  const [moreOpen, setMoreOpen] = useState(false);
  const autoExpandedMore = useRef(false);

  const advancedActive = useMemo(
    () =>
      (domestic && draft.returnLocal !== "") ||
      hasAdvancedPlannerOptions({
        via,
        fuelPercent: fuel,
        departLocal: depart,
        preferences: domestic ? shownPreferences(prefs, oneDay) : prefs,
        proposedDepart,
      }),
    [
      via,
      fuel,
      depart,
      prefs,
      proposedDepart,
      domestic,
      oneDay,
      draft.returnLocal,
    ]
  );

  useEffect(() => {
    if (!advancedActive || autoExpandedMore.current) return;
    autoExpandedMore.current = true;
    queueMicrotask(() => setMoreOpen(true));
  }, [advancedActive]);

  const changePrefs = (next: TripPreferences) => {
    onChange({ preferences: next });
  };

  const currentPrefs = () =>
    normalizePlannerPreferences(prefs, fromDatetimeLocalValue(depart));

  const saveSettings = async () => {
    setBusy("settings");
    setNote(null);
    if (!session) {
      setNote(m.planning.signInToSave);
      setBusy(null);
      return;
    }
    const trip_preferences = currentPrefs();
    try {
      const response = await fetch("/api/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ trip_preferences }),
      });
      if (response.status === 503 && profile) {
        setProfile({ ...profile, trip_preferences });
        setNote(m.planning.settingsSaved);
        return;
      }
      if (!response.ok) {
        setNote(await readApiError(response, m.planning.settingsFailed));
        return;
      }
      const payload = (await response.json()) as { profile: Profile };
      setProfile(payload.profile);
      setNote(m.planning.settingsSaved);
    } catch {
      setNote(m.planning.settingsFailed);
    } finally {
      setBusy(null);
    }
  };

  const favoritePayload = () => {
    if (!origin || !destination) return null;
    const preferences = currentPrefs();
    return {
      origin: {
        label: origin.label,
        lng: origin.coords.lng,
        lat: origin.coords.lat,
      },
      destination: {
        label: destination.label,
        lng: destination.coords.lng,
        lat: destination.coords.lat,
      },
      preferences,
      plan: buildFavoriteEnvelope(
        {
          via: via.map((point) => ({
            label: point.label,
            lng: point.coords.lng,
            lat: point.coords.lat,
          })),
          depart_at: preferences.depart_at,
          fuel_level: fuel / 100,
          truck: activeTruck(),
        },
        tripPlan
      ),
    };
  };

  const updateFavorite = async () => {
    const payload = favoritePayload();
    if (!payload || !draft.favoriteId) return;
    setBusy("update");
    setNote(null);
    try {
      const response = await fetch(
        `/api/favorites/routes/${draft.favoriteId}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        }
      );
      if (!response.ok) {
        setNote(await readApiError(response, m.favorites.updateFailed));
        return;
      }
      void queryClient.invalidateQueries({ queryKey: ["favorite-routes"] });
      setNote(m.favorites.updated);
    } catch {
      setNote(m.favorites.updateFailed);
    } finally {
      setBusy(null);
    }
  };

  const starRoute = async () => {
    if (!origin || !destination) return;
    setBusy("star");
    setNote(null);
    if (!session) {
      setNote(m.planning.signInToSave);
      setBusy(null);
      return;
    }
    const preferences = currentPrefs();
    try {
      const response = await fetch("/api/favorites/routes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: `${origin.label} → ${destination.label}`,
          origin: {
            label: origin.label,
            lng: origin.coords.lng,
            lat: origin.coords.lat,
          },
          destination: {
            label: destination.label,
            lng: destination.coords.lng,
            lat: destination.coords.lat,
          },
          preferences,
          plan: buildFavoriteEnvelope(
            {
              via: via.map((point) => ({
                label: point.label,
                lng: point.coords.lng,
                lat: point.coords.lat,
              })),
              depart_at: preferences.depart_at,
              fuel_level: fuel / 100,
              truck: activeTruck(),
            },
            tripPlan
          ),
        }),
      });
      if (!response.ok) {
        setNote(await readApiError(response, m.planning.starFailed));
        return;
      }
      setNote(m.planning.starred);
    } catch {
      setNote(m.planning.starFailed);
    } finally {
      setBusy(null);
    }
  };

  const committedOrigin = committedPlace(origin, originQuery);
  const committedDestination = committedPlace(destination, destinationQuery);
  const sameEnds = Boolean(
    committedOrigin &&
    committedDestination &&
    committedOrigin.id === committedDestination.id
  );

  const departValue = depart || proposedDepart;
  const deviceTimeZone = useMemo(
    () => Intl.DateTimeFormat().resolvedOptions().timeZone,
    []
  );
  const departDisplay = formatDepartLocaleDisplay(
    departValue,
    localeTag(locale)
  );
  const departYourLine =
    departDisplay &&
    formatTemplate(m.planning.departYourTime, {
      datetime: departDisplay,
      zone: timeZoneLabel(deviceTimeZone, locale),
    });
  const originForZone = committedOrigin;
  const originTimeZone = originForZone?.countryCode
    ? timeZoneForCountry(originForZone.countryCode)
    : null;
  const originDepartLine =
    originTimeZone && originTimeZone !== deviceTimeZone && originForZone
      ? formatTemplate(m.planning.departOriginTime, {
          place:
            originForZone.label.split(",")[0]?.trim() || originForZone.label,
          time:
            formatDepartInTimeZone(
              departValue,
              localeTag(locale),
              originTimeZone
            ) ??
            departDisplay ??
            "",
        })
      : null;

  const submitNow = () =>
    onSubmit({
      // Without both places known nothing is left out: the choice alone proves no country.
      preferences:
        domestic && scope.country
          ? domesticPreferences(currentPrefs(), oneDay)
          : currentPrefs(),
      departAt: fromDatetimeLocalValue(depart || proposedDepart),
      returnAt: draft.returnLocal
        ? fromDatetimeLocalValue(`${draft.returnLocal}T18:00`)
        : null,
      fuelLevel: fuel / 100,
      ...(tripVehicle ? { vehicleId: tripVehicle.id } : {}),
      truck: activeTruck(),
    });
  const calculateControls = (idSuffix: string) => (
    <>
      {error && (
        <p className="text-sm text-[var(--waze-danger)]" role="alert">
          {error}
        </p>
      )}
      <button
        type="button"
        onClick={submitNow}
        disabled={sameEnds}
        aria-busy={calculating}
        aria-describedby={sameEnds ? `same-ends-${idSuffix}` : undefined}
        className={`waze-btn-primary min-h-11 w-full py-3.5 text-sm ${
          calculating ? "" : "disabled:opacity-50"
        }`}
      >
        {calculating ? m.planning.calculating : m.planning.calculate}
      </button>
      {sameEnds && (
        <p
          id={`same-ends-${idSuffix}`}
          className="text-sm text-[var(--waze-danger)]"
        >
          {m.planning.sameEnds}
        </p>
      )}
      {calculating && (
        <p
          className="flex items-center gap-3 text-sm text-[var(--waze-text-secondary)]"
          role="status"
        >
          <TripLoadingIcons />
          {m.planning.calculatingStatus}
        </p>
      )}
    </>
  );

  const returnField = (
    <label
      className="block text-sm text-[var(--waze-text)]"
      htmlFor="return-at"
    >
      {m.planning.returnAt}
      <input
        id="return-at"
        type="date"
        lang={locale}
        min={(depart || proposedDepart).slice(0, 10)}
        value={draft.returnLocal}
        onChange={(event) => onChange({ returnLocal: event.target.value })}
        className="focus-ring mt-1 min-h-11 w-full rounded-xl border border-[var(--waze-border)] bg-[var(--waze-surface-elevated)] px-3 py-2 text-sm"
      />
      <span className="mt-1 block text-xs text-[var(--waze-text-muted)]">
        {domestic ? m.scope.returnHint : m.planning.returnHint}
      </span>
    </label>
  );

  return (
    <WazeCard className="space-y-4">
      {draft.favoriteId && (
        <p
          className="rounded-xl bg-[var(--waze-accent-muted)] px-3 py-2 text-sm text-[var(--waze-accent-text)]"
          role="status"
        >
          {formatTemplate(m.favorites.editing, {
            name: draft.favoriteName ?? "",
          })}
        </p>
      )}
      <TripScopeSwitch state={scope} onChange={onScopeChange} />
      <LocationSearchInput
        id="origin"
        label={m.planning.from}
        value={origin}
        placeholder={domestic ? m.scope.place : m.planning.fromPlaceholder}
        near={domestic ? destination : null}
        onSelect={(place) => onChange({ origin: place, corridorId: null })}
        onQueryChange={onOriginQueryChange}
        myLocation
      />
      <LocationSearchInput
        id="destination"
        label={m.planning.to}
        value={destination}
        placeholder={domestic ? m.scope.place : m.planning.toPlaceholder}
        near={domestic ? origin : null}
        onSelect={(place) => onChange({ destination: place, corridorId: null })}
        onQueryChange={onDestinationQueryChange}
      />
      <p className="text-xs leading-relaxed text-[var(--waze-text-muted)]">
        {m.planning.searchHint}
      </p>
      <TruckFields />

      <label
        className="block text-sm text-[var(--waze-text)]"
        htmlFor="depart-at"
      >
        {m.planning.depart}
        <input
          id="depart-at"
          type="datetime-local"
          lang={locale}
          value={depart || proposedDepart}
          onChange={(event) => onChange({ departLocal: event.target.value })}
          className="focus-ring mt-1 min-h-11 w-full rounded-xl border border-[var(--waze-border)] bg-[var(--waze-surface-elevated)] px-3 py-2 text-sm"
        />
      </label>
      {domestic ? null : returnField}
      {departYourLine && (!domestic || originDepartLine) ? (
        <p className="text-sm text-[var(--waze-text-secondary)]">
          {departYourLine}
        </p>
      ) : null}
      {originDepartLine ? (
        <p className="text-xs text-[var(--waze-text-muted)]">
          {originDepartLine}
        </p>
      ) : null}
      <p className="text-xs text-[var(--waze-text-muted)]">
        {m.planning.departProposed}
      </p>

      {calculateControls("top")}

      <div className="rounded-xl border border-[var(--waze-border)] bg-[var(--waze-surface-elevated)]">
        <button
          type="button"
          id={`${morePanelId}-toggle`}
          aria-expanded={moreOpen}
          aria-controls={morePanelId}
          onClick={() => setMoreOpen((value) => !value)}
          className="flex min-h-11 w-full items-center justify-between gap-2 px-4 py-3 text-left text-sm font-semibold text-[var(--waze-text)]"
        >
          <span className="inline-flex items-center gap-2">
            {m.planning.moreOptions}
            {advancedActive && !moreOpen && (
              <span
                className="inline-block h-2 w-2 shrink-0 rounded-full bg-[var(--waze-accent)]"
                aria-label={m.planning.moreOptionsActive}
              />
            )}
          </span>
          <ChevronDown
            className={`h-5 w-5 shrink-0 text-[var(--waze-text-muted)] transition-transform ${
              moreOpen ? "rotate-180" : ""
            }`}
            aria-hidden
          />
        </button>
        {moreOpen && (
          <div
            id={morePanelId}
            role="region"
            aria-labelledby={`${morePanelId}-toggle`}
            className="space-y-4 border-t border-[var(--waze-border)] px-4 py-4"
          >
            {domestic ? returnField : null}
            <TravelerPreferenceFields
              value={prefs}
              onChange={changePrefs}
              oneDay={oneDay}
            />

            <SchedulePreferenceFields
              value={prefs}
              onChange={changePrefs}
              oneDay={oneDay}
            />

            <section aria-labelledby="plan-car">
              <h2
                id="plan-car"
                className="text-sm font-medium text-[var(--waze-text)]"
              >
                {m.planning.car}
              </h2>
              {vehicles.length > 1 && (
                <label className="mt-2 block text-sm text-[var(--waze-text)]">
                  {m.planning.carChoose}
                  <select
                    value={tripVehicle?.id ?? ""}
                    onChange={(event) => setPickedVehicleId(event.target.value)}
                    className="focus-ring mt-1 min-h-11 w-full rounded-xl border border-[var(--waze-border)] bg-[var(--waze-surface)] px-3 py-2"
                  >
                    {vehicles.map((vehicle) => (
                      <option key={vehicle.id} value={vehicle.id}>
                        {vehicle.name}
                        {vehicle.is_active ? ` · ${m.planning.carDefault}` : ""}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              <p className="mt-1 text-sm text-[var(--waze-text-secondary)]">
                {tripVehicle
                  ? vehicleSummary(tripVehicle, m)
                  : carSummary(profile, m)}
              </p>
              {session && !tripVehicle && (
                <p className="mt-1 text-xs text-[var(--waze-text-muted)]">
                  {m.planning.carNoGarage}
                </p>
              )}
              {(tripVehicle || profile) && (
                <p className="mt-1 text-xs text-[var(--waze-accent-text)]">
                  {m.planning.carFromProfile}
                </p>
              )}
              <Link
                href="/profile"
                className="mt-2 inline-block text-sm text-[var(--waze-accent-text)] underline"
              >
                {m.planning.carEdit}
              </Link>
            </section>

            <label
              className="block text-sm text-[var(--waze-text)]"
              htmlFor="fuel-level"
            >
              {m.planning.fuelLevel}: {fuel}%
              <input
                id="fuel-level"
                type="range"
                min={10}
                max={100}
                step={5}
                value={fuel}
                onChange={(event) =>
                  onChange({ fuelPercent: Number(event.target.value) })
                }
                className="mt-2 w-full"
              />
            </label>

            <RouteStylePreferenceFields
              value={prefs}
              onChange={changePrefs}
              domestic={domestic}
            />

            <ViaStops
              via={via}
              onChange={(next) => onChange({ via: next })}
              onQueryChange={onViaQueryChange}
              near={domestic ? origin : null}
            />

            {domestic ? null : (
              <details className="rounded-xl border border-[var(--waze-border)] bg-[var(--waze-surface)]">
                <summary className="focus-ring flex min-h-11 cursor-pointer list-none items-center rounded-md px-3 text-sm font-medium text-[var(--waze-text)] [&::-webkit-details-marker]:hidden">
                  {m.prefs.preferredBorder}
                </summary>
                <div className="border-t border-[var(--waze-border)] px-3 py-3">
                  <BorderPreferenceFields
                    value={prefs}
                    onChange={changePrefs}
                  />
                </div>
              </details>
            )}

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => void saveSettings()}
                disabled={busy !== null}
                className="waze-btn-secondary min-h-11 px-4 py-2 text-sm disabled:opacity-50"
              >
                {busy === "settings"
                  ? m.planning.savingSettings
                  : m.planning.saveSettings}
              </button>
              {draft.favoriteId && (
                <button
                  type="button"
                  onClick={() => void updateFavorite()}
                  disabled={!origin || !destination || busy !== null}
                  className="waze-btn-primary inline-flex min-h-11 items-center gap-2 px-4 py-2 text-sm disabled:opacity-50"
                >
                  {m.favorites.updateRoute}
                </button>
              )}
              <button
                type="button"
                onClick={() => void starRoute()}
                disabled={!origin || !destination || busy !== null}
                className="waze-btn-secondary inline-flex min-h-11 items-center gap-2 px-4 py-2 text-sm disabled:opacity-50"
              >
                <Star className="h-4 w-4" aria-hidden />
                {draft.favoriteId
                  ? m.favorites.stopEditing
                  : m.planning.starRoute}
              </button>
            </div>
            {note && (
              <p
                className="text-sm text-[var(--waze-text-secondary)]"
                role="status"
              >
                {!session && note === m.planning.signInToSave ? (
                  <Link
                    href="/login"
                    className="text-[var(--waze-accent-text)] underline"
                  >
                    {note}
                  </Link>
                ) : (
                  note
                )}
              </p>
            )}

            <button
              type="button"
              onClick={onReset}
              disabled={calculating}
              className="waze-btn-secondary min-h-11 w-full py-3 text-sm disabled:opacity-50"
            >
              {m.planning.reset}
            </button>
          </div>
        )}
      </div>

      {calculateControls("bottom")}
    </WazeCard>
  );
}

function vehicleSummary(vehicle: UserVehicle, m: MessageCatalog): string {
  const unit =
    vehicle.fuel_type === "electric" ? m.garage.unitKwh : m.garage.unitLiters;
  const consumption =
    vehicle.consumption_per_100 != null
      ? formatTemplate(m.planning.carConsumption, {
          value: String(vehicle.consumption_per_100),
          unit,
        })
      : null;
  const size =
    vehicle.fuel_type === "electric"
      ? vehicle.ev_range_km
        ? `${vehicle.ev_range_km} ${m.planning.km}`
        : null
      : vehicle.tank_capacity_liters
        ? `${vehicle.tank_capacity_liters} ${m.planning.liters}`
        : null;
  return [vehicle.name, m.fuel[vehicle.fuel_type], size, consumption]
    .filter(Boolean)
    .join(" · ");
}

function carSummary(profile: Profile | null, m: MessageCatalog): string {
  if (!profile) return m.planning.carGuest;
  const name = profile.car?.trim() || m.vehicle[profile.vehicle_type];
  const fuel = m.fuel[profile.fuel_type];
  const size =
    profile.vehicle_type === "ev"
      ? profile.ev_range_km
        ? `${profile.ev_range_km} ${m.planning.km}`
        : null
      : profile.tank_capacity_liters
        ? `${profile.tank_capacity_liters} ${m.planning.liters}`
        : null;
  return [name, fuel, size].filter(Boolean).join(" · ");
}

/** Up to three stops the route must pass through, in order. */
function ViaStops({
  via,
  onChange,
  onQueryChange,
  near,
}: {
  via: RoutePoint[];
  onChange: (next: RoutePoint[]) => void;
  onQueryChange: (index: number, query: string) => void;
  /** Set for a domestic trip. */
  near: RoutePoint | null;
}) {
  const m = useMessages();
  // One empty row is always offered; more appear with "add".
  const [extraRows, setExtraRows] = useState(0);
  const rows = Math.min(MAX_VIA, Math.max(1, via.length + extraRows));
  return (
    <div className="space-y-2">
      {Array.from({ length: rows }, (_, index) => (
        <ViaRow
          key={`via-${index}-${via[index]?.id ?? "empty"}`}
          index={index}
          value={via[index] ?? null}
          onSelect={(place) => {
            const next = [...via];
            next[Math.min(index, next.length)] = place;
            onChange(next);
            setExtraRows((count) =>
              Math.max(0, count - (index >= via.length ? 1 : 0))
            );
          }}
          onClear={
            via[index] || rows > 1
              ? () => {
                  onChange(via.filter((_, item) => item !== index));
                  if (!via[index])
                    setExtraRows((count) => Math.max(0, count - 1));
                }
              : undefined
          }
          onQueryChange={onQueryChange}
          near={near}
        />
      ))}
      {rows < MAX_VIA && via.length >= rows && (
        <button
          type="button"
          onClick={() => setExtraRows((count) => count + 1)}
          className="waze-btn-secondary min-h-11 px-4 text-sm"
        >
          {m.planning.addVia}
        </button>
      )}
    </div>
  );
}

function ViaRow({
  index,
  value,
  onSelect,
  onClear,
  onQueryChange,
  near,
}: {
  index: number;
  value: RoutePoint | null;
  onSelect: (place: RoutePoint) => void;
  onClear?: () => void;
  onQueryChange: (index: number, query: string) => void;
  near: RoutePoint | null;
}) {
  const m = useMessages();
  const handleQuery = useCallback(
    (query: string) => onQueryChange(index, query),
    [index, onQueryChange]
  );
  return (
    <div>
      <LocationSearchInput
        id={`via-${index}`}
        label={`${m.planning.via} ${index + 1}`}
        value={value}
        placeholder={near ? m.scope.place : m.planning.viaPlaceholder}
        near={near}
        onSelect={onSelect}
        onQueryChange={handleQuery}
      />
      {onClear && (
        <button
          type="button"
          onClick={onClear}
          className="mt-1 text-sm text-[var(--waze-text-muted)] underline"
        >
          {m.planning.clearVia}
        </button>
      )}
    </div>
  );
}
