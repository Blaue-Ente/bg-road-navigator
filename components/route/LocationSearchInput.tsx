"use client";

import { useMessages } from "@/components/i18n/LocaleProvider";

import { Clock, MapPin, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import type { RoutePoint } from "@/types/route.types";
import { formatTemplate } from "@/lib/i18n/format-template";
import { searchCuratedCities } from "@/lib/constants/european-cities";
import { useMapStore } from "@/lib/stores/map.store";
import { matchingRecent, useRecentPlacesStore } from "@/lib/stores/recent-places.store";
import { CountryFlag } from "@/components/ui/CountryFlag";
import { LocateIcon } from "@/components/icons/NavIcons";

const RECENT_SHOWN = 6;
/** About the size of a country, for the search around the other end. */
const NEAR_ZOOM = 7;

interface LocationSearchInputProps {
  id: string;
  label: string;
  value: RoutePoint | null;
  onSelect: (place: RoutePoint) => void;
  onQueryChange: (query: string) => void;
  placeholder: string;
  /** Shows a button that fills the field with the device's position. */
  myLocation?: boolean;
  /** Asked when the server cannot be reached: places kept on the device. */
  offlineSearch?: (query: string) => Promise<RoutePoint[]>;
  /** The list opens below the field and pushes on, for a sheet that scrolls. */
  inline?: boolean;
  /** The other end of a domestic trip: search around it, its country first. */
  near?: RoutePoint | null;
}

interface PlacesResponse {
  places: RoutePoint[];
}

function readPosition(): Promise<GeolocationPosition> {
  return new Promise((resolve, reject) =>
    navigator.geolocation.getCurrentPosition(resolve, reject, {
      enableHighAccuracy: true,
      timeout: 15_000,
      maximumAge: 30_000,
    })
  );
}

function cityToPoint(
  city: ReturnType<typeof searchCuratedCities>[number]
): RoutePoint {
  return {
    id: city.id,
    label: city.label,
    subtitle: city.country,
    coords: city.coords,
    source: "curated",
    countryCode: city.countryCode,
  };
}

/** For a trip inside one country its own places lead; the order is kept otherwise. */
function inCountryFirst(places: RoutePoint[], country?: string | null): RoutePoint[] {
  if (!country) return places;
  const home = (place: RoutePoint) => place.countryCode?.toUpperCase() === country;
  return [...places.filter(home), ...places.filter((place) => !home(place))];
}

function mergePlaces(
  curated: RoutePoint[],
  remote: RoutePoint[],
  country?: string | null
): RoutePoint[] {
  const seenCoord = new Set<string>();
  const seenLabel = new Set<string>();
  const merged: RoutePoint[] = [];
  for (const place of [...curated, ...remote]) {
    const coordKey = `${place.coords.lat.toFixed(3)},${place.coords.lng.toFixed(3)}`;
    const labelKey = `${place.label.toLocaleLowerCase("bg")}|${place.countryCode ?? ""}`;
    if (seenCoord.has(coordKey) || seenLabel.has(labelKey)) continue;
    seenCoord.add(coordKey);
    seenLabel.add(labelKey);
    merged.push(place);
  }
  return inCountryFirst(merged, country).slice(0, 8);
}

export function LocationSearchInput({
  id,
  label,
  value,
  onSelect,
  onQueryChange,
  placeholder,
  myLocation = false,
  offlineSearch,
  inline = false,
  near = null,
}: LocationSearchInputProps) {
  const m = useMessages();
  const [locating, setLocating] = useState(false);
  const geoSupported =
    typeof navigator !== "undefined" && "geolocation" in navigator;
  const [query, setQuery] = useState(value?.label ?? "");
  const listId = `${id}-suggestions`;

  useEffect(() => {
    const next = value?.label ?? "";
    // Sync corridor/replan picks into the field without remounting the input.
    // eslint-disable-next-line react-hooks/set-state-in-effect -- external value drives the label
    setQuery(next);
    onQueryChange(next);
  }, [value?.id, value?.label, onQueryChange]);
  const [remoteResults, setRemoteResults] = useState<RoutePoint[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [openUpward, setOpenUpward] = useState(false);
  const requestVersion = useRef(0);
  const listRef = useRef<HTMLDivElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const blurCloseTimer = useRef<number | null>(null);

  const trimmedQuery = query.trim();
  const mapView = useMapStore((state) => state.view);
  const biasLat = near?.coords.lat ?? mapView.center[1];
  const biasLon = near?.coords.lng ?? mapView.center[0];
  const biasZoom = near ? NEAR_ZOOM : mapView.zoom;
  const nearCountry = near?.countryCode?.toUpperCase() ?? null;
  const showSuggestions =
    trimmedQuery.length >= 1 && trimmedQuery !== value?.label;

  const curated = useMemo(
    () =>
      showSuggestions ? searchCuratedCities(trimmedQuery).map(cityToPoint) : [],
    [showSuggestions, trimmedQuery]
  );

  const recent = useRecentPlacesStore((state) => state.places);
  const rememberPlace = useRecentPlacesStore((state) => state.add);
  const forgetPlace = useRecentPlacesStore((state) => state.remove);
  const forgetPlaces = useRecentPlacesStore((state) => state.clear);
  /** An empty field offers the last places; typing puts the fitting ones first. */
  const showRecent = trimmedQuery === "" && recent.length > 0;
  const results = useMemo(
    () =>
      showRecent
        ? inCountryFirst(recent, nearCountry).slice(0, RECENT_SHOWN)
        : showSuggestions
          ? mergePlaces(
              [...matchingRecent(recent, trimmedQuery, 2), ...curated],
              remoteResults,
              nearCountry
            )
          : [],
    [showRecent, showSuggestions, recent, trimmedQuery, curated, remoteResults, nearCountry]
  );
  const recentIds = useMemo(() => new Set(recent.map((place) => place.id)), [recent]);

  useEffect(() => {
    if (!showSuggestions) {
      return;
    }

    if (trimmedQuery.length < 3) {
      return;
    }

    const version = ++requestVersion.current;
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setIsSearching(true);

      try {
        const lang = document.documentElement.lang || "bg";
        const params = new URLSearchParams({
          q: trimmedQuery,
          lat: biasLat.toFixed(5),
          lon: biasLon.toFixed(5),
          zoom: String(Math.round(biasZoom)),
          lang,
        });
        const response = await fetch(`/api/places/search?${params}`, {
          signal: controller.signal,
        });
        if (!response.ok) throw new Error("Place search failed");

        const data = (await response.json()) as PlacesResponse;
        if (version !== requestVersion.current) return;

        setRemoteResults(data.places);
        setOpen(true);
        if (data.places.length === 0 && curated.length === 0) {
          setMessage(m.route.msg01e74cd654);
        }
      } catch (error) {
        if (error instanceof DOMException && error.name === "AbortError")
          return;
        const kept = offlineSearch ? await offlineSearch(trimmedQuery).catch(() => []) : [];
        if (version !== requestVersion.current) return;
        if (kept.length > 0) {
          setRemoteResults(kept);
          setOpen(true);
        } else if (curated.length === 0) {
          setRemoteResults([]);
          setMessage(m.route.msg32a9fa2a05);
        }
      } finally {
        if (version === requestVersion.current) setIsSearching(false);
      }
    }, 350);

    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [
    showSuggestions,
    trimmedQuery,
    curated.length,
    biasLat,
    biasLon,
    biasZoom,
    offlineSearch,
    m,
  ]);

  useEffect(() => {
    if (!open) return;
    const onScroll = () => setOpen(false);
    window.addEventListener("scroll", onScroll, true);
    return () => window.removeEventListener("scroll", onScroll, true);
  }, [open]);

  useEffect(() => {
    if (!open || !listRef.current) return;
    const rect = listRef.current.getBoundingClientRect();
    setOpenUpward(rect.bottom > window.innerHeight - 8);
  }, [open, results.length, message]);

  const choosePlace = (place: RoutePoint) => {
    rememberPlace(place);
    onSelect(place);
    setQuery(place.label);
    onQueryChange(place.label);
    setRemoteResults([]);
    setMessage(null);
    setOpen(false);
  };

  // The device's position as the start: the exact point goes to the planner,
  // the town name (when the geocoder finds one) only makes the label readable.
  const fillMyLocation = async () => {
    if (locating) return;
    setLocating(true);
    setMessage(null);
    setOpen(false);
    try {
      const fix = await readPosition();
      const lat = fix.coords.latitude;
      const lng = fix.coords.longitude;
      useMapStore.getState().setUserLocation({
        lng,
        lat,
        accuracy: fix.coords.accuracy,
        at: fix.timestamp || Date.now(),
      });
      let near: RoutePoint | null = null;
      try {
        const lang = document.documentElement.lang || "bg";
        const params = new URLSearchParams({
          lat: lat.toFixed(5),
          lng: lng.toFixed(5),
          lang,
        });
        const response = await fetch(`/api/places/reverse?${params}`);
        if (response.ok) {
          near = ((await response.json()) as { place: RoutePoint | null }).place;
        }
      } catch {
        // No name is fine: the point itself is what matters.
      }
      choosePlace({
        id: `gps-${lat.toFixed(5)},${lng.toFixed(5)}`,
        label: near?.label ?? m.planning.myLocation,
        subtitle: near?.subtitle,
        coords: { lng, lat },
        source: "user",
        countryCode: near?.countryCode,
      });
    } catch (error) {
      const denied =
        typeof error === "object" &&
        error != null &&
        (error as GeolocationPositionError).code === 1;
      setMessage(denied ? m.planning.locationDenied : m.planning.locationFailed);
      setOpen(true);
    } finally {
      setLocating(false);
    }
  };

  const scheduleClose = () => {
    if (blurCloseTimer.current) window.clearTimeout(blurCloseTimer.current);
    blurCloseTimer.current = window.setTimeout(() => setOpen(false), 150);
  };

  const cancelClose = () => {
    if (blurCloseTimer.current) window.clearTimeout(blurCloseTimer.current);
  };

  return (
    <div className="relative" ref={rootRef}>
      <label
        htmlFor={id}
        className="mb-1.5 block text-xs font-medium text-[var(--waze-text-secondary)]"
      >
        {label}
      </label>
      <div className="relative">
        {value?.countryCode && query === value.label && (
          <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2">
            <CountryFlag code={value.countryCode} />
          </span>
        )}
        <input
          id={id}
          value={query}
          onChange={(event) => {
            const next = event.target.value;
            setQuery(next);
            onQueryChange(next);
            setRemoteResults([]);
            setMessage(null);
            setOpen(next.trim().length >= 1 || recent.length > 0);
          }}
          onFocus={() => {
            cancelClose();
            if (results.length > 0 || message) setOpen(true);
          }}
          onBlur={() => scheduleClose()}
          placeholder={placeholder}
          autoComplete="off"
          role="combobox"
          aria-expanded={open && (showSuggestions || showRecent)}
          aria-controls={listId}
          aria-autocomplete="list"
          className={`focus-ring min-h-11 w-full rounded-xl border border-[var(--waze-border)] bg-[var(--waze-surface-elevated)] py-3 ${myLocation && geoSupported ? "pr-12" : "pr-10"} text-sm text-[var(--waze-text)] placeholder:text-[var(--waze-text-muted)] focus:border-[var(--waze-accent)] ${
            value?.countryCode && query === value.label ? "pl-10" : "px-3"
          }`}
        />
        {myLocation && geoSupported ? (
          <button
            type="button"
            onClick={() => void fillMyLocation()}
            disabled={locating}
            aria-label={m.planning.useMyLocation}
            title={m.planning.useMyLocation}
            className="absolute right-0.5 top-1/2 grid h-11 w-11 -translate-y-1/2 place-items-center rounded-xl text-[var(--waze-accent-text)] disabled:opacity-60"
          >
            <LocateIcon size={20} className={locating ? "animate-pulse" : ""} />
          </button>
        ) : null}
      </div>
      {!locating && value?.id.startsWith("gps-") && query === value.label ? (
        <p className="mt-1 flex items-center gap-1 text-xs text-[var(--waze-accent-text)]">
          <LocateIcon size={12} />
          {m.planning.myLocationSet}
        </p>
      ) : null}
      {locating && (
        <p className="mt-1 text-xs text-[var(--waze-accent-text)]" role="status">
          {m.planning.locating}
        </p>
      )}
      {isSearching && (
        <span className="absolute right-3 top-9 text-xs text-[var(--waze-accent-text)]">{m.emergencyPage.msg463a0f99c5}</span>
      )}

      {open && (results.length > 0 || Boolean(message)) && (
        <div
          id={listId}
          ref={listRef}
          role="listbox"
          className={`overflow-hidden rounded-xl border border-[var(--waze-border)] bg-[var(--waze-surface)] ${
            inline ? "mt-2" : `absolute inset-x-0 z-30 shadow-2xl ${openUpward ? "bottom-full mb-2" : "mt-2"}`
          }`}
        >
          {showRecent ? (
            <div className="flex items-center justify-between gap-2 border-b border-[var(--waze-border)] pl-3">
              <p className="text-xs font-semibold text-[var(--waze-text-secondary)]">{m.recent.title}</p>
              <button
                type="button"
                onMouseDown={(event) => event.preventDefault()}
                onClick={forgetPlaces}
                className="min-h-11 px-3 text-xs font-medium text-[var(--waze-accent-text)]"
              >
                {m.recent.clear}
              </button>
            </div>
          ) : null}
          {results.map((place) => (
            <div key={place.id} className="flex items-stretch border-b border-[var(--waze-border)] last:border-b-0">
            <button
              type="button"
              role="option"
              aria-selected={false}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => choosePlace(place)}
              className="flex min-h-11 min-w-0 flex-1 items-start gap-3 px-3 py-3 text-left text-sm hover:bg-[var(--waze-surface-elevated)]"
            >
              {place.countryCode ? (
                <CountryFlag code={place.countryCode} className="mt-0.5 h-4 w-[1.35rem]" />
              ) : recentIds.has(place.id) ? (
                <Clock className="mt-0.5 h-4 w-[1.35rem] shrink-0 text-[var(--waze-text-muted)]" aria-hidden />
              ) : (
                <MapPin className="mt-0.5 h-4 w-[1.35rem] shrink-0 text-[var(--waze-text-muted)]" aria-hidden />
              )}
              <span className="min-w-0 flex-1">
                <span className="block font-medium text-[var(--waze-text)]">
                  {place.label}
                </span>
                {place.subtitle && (
                  <span className="mt-0.5 block truncate text-xs text-[var(--waze-text-secondary)]">
                    {place.subtitle}
                  </span>
                )}
              </span>
            </button>
              {showRecent ? (
                <button
                  type="button"
                  aria-label={formatTemplate(m.recent.remove, { place: place.label })}
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => forgetPlace(place.id)}
                  className="grid w-11 shrink-0 place-items-center text-[var(--waze-text-muted)]"
                >
                  <X className="h-4 w-4" aria-hidden />
                </button>
              ) : null}
            </div>
          ))}
          {message && (
            <p className="px-3 py-3 text-sm text-[var(--waze-text-secondary)]">
              {message}
            </p>
          )}
        </div>
      )}
    </div>
  );
}