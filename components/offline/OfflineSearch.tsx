"use client";

import { useEffect, useRef, useState } from "react";
import { Loader2, Navigation } from "lucide-react";
import { useLocale, useMessages } from "@/components/i18n/LocaleProvider";
import { haversineKm } from "@/lib/geo/haversine";
import { formatTemplate } from "@/lib/i18n/format-template";
import { cityName, loadCities, neighboursOfCity, type CityNode } from "@/lib/offline/cities";
import { useRecentPlacesStore } from "@/lib/stores/recent-places.store";
import { getPlaces, getPlan, putPlan, type OfflinePack } from "@/lib/offline/db";
import { findHouse, offlineRoad } from "@/lib/offline/find-road";
import { DRIVE_ID, openOfflineTrip } from "@/lib/offline/open-trip";
import { drivePlan } from "@/lib/offline/pack-plan";
import { houseNumberOf, PlaceIndex, type OfflinePlace, type PlaceKind } from "@/lib/offline/places";

const QUICK: PlaceKind[] = [
  "fuel",
  "food",
  "hotel",
  "parking",
  "shop",
  "pharmacy",
  "hospital",
  "bank",
  "sight",
  "charge",
  "police",
  "wc",
];

interface Point {
  lng: number;
  lat: number;
}

function readPosition(): Promise<Point | null> {
  return new Promise((resolve) => {
    if (!("geolocation" in navigator)) return resolve(null);
    navigator.geolocation.getCurrentPosition(
      (fix) => resolve({ lng: fix.coords.longitude, lat: fix.coords.latitude }),
      () => resolve(null),
      { enableHighAccuracy: true, timeout: 20_000, maximumAge: 30_000 }
    );
  });
}

type Target = Point & { id: string; name: string; kind?: PlaceKind };

/** Recent places are offered within this distance of where one searches. */
const RECENT_KM = 40;

/** Finds a place or address in one saved package and a road to it, all on the device. */
export function OfflineSearch({ pack }: { pack: OfflinePack }) {
  const m = useMessages();
  const locale = useLocale();
  const [index, setIndex] = useState<PlaceIndex | null>(null);
  const [end, setEnd] = useState<Point | null>(pack.center ?? null);
  const [next, setNext] = useState<Array<{ node: CityNode; km: number }>>([]);
  const recent = useRecentPlacesStore((state) => state.places);
  const remember = useRecentPlacesStore((state) => state.add);
  const [here, setHere] = useState<Point | null>(null);
  const [byMe, setByMe] = useState(false);
  const [query, setQuery] = useState("");
  const [kind, setKind] = useState<PlaceKind | null>(null);
  const [results, setResults] = useState<OfflinePlace[] | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [driving, setDriving] = useState<string | null>(null);
  const run = useRef(0);

  useEffect(() => {
    let off = false;
    void Promise.all([getPlaces(pack.id), getPlan(pack.id)])
      .then(([rows, record]) => {
        if (off) return;
        setIndex(new PlaceIndex(rows));
        const to = record?.plan.route.destination;
        if (to) setEnd({ lng: to.lng, lat: to.lat });
      })
      .catch(() => undefined);
    return () => {
      off = true;
    };
  }, [pack.id]);

  useEffect(() => {
    if (pack.kind !== "city") return;
    let off = false;
    void loadCities()
      .then((data) => {
        if (!off) setNext(neighboursOfCity(data, pack.id));
      })
      .catch(() => undefined);
    return () => {
      off = true;
    };
  }, [pack.id, pack.kind]);

  const near = byMe && here ? here : end;

  useEffect(() => {
    if (!index || !near) return;
    const turn = ++run.current;
    const timer = window.setTimeout(async () => {
      setNote(null);
      if (query.trim().length < 2) {
        setResults(kind ? index.nearest(kind, near) : null);
        return;
      }
      const found = index.search(query, near);
      const number = houseNumberOf(query);
      const street = number ? found.find((place) => place.kind === "street") : undefined;
      if (number && street) {
        const house = await findHouse(index.piecesOf(street), street.name, number);
        if (turn !== run.current) return;
        if (house) {
          found.unshift({ ...street, ...house, id: `house-${street.id}`, name: `${street.name} ${number}` });
        } else {
          setNote(formatTemplate(m.offline.streetOnly, { number }));
        }
      }
      setResults(found);
    }, 200);
    return () => window.clearTimeout(timer);
  }, [index, near, query, kind, m]);

  const searchNearMe = async () => {
    setError(null);
    const point = here ?? (await readPosition());
    if (!point) {
      setError(m.offline.noLocation);
      return;
    }
    setHere(point);
    setByMe(true);
  };

  const drive = async (place: Target) => {
    setError(null);
    setDriving(place.id);
    try {
      const from = await readPosition();
      if (!from) {
        setError(m.offline.noLocation);
        return;
      }
      const road = await offlineRoad(from, place, locale);
      if (!road) {
        setError(m.offline.noRoad);
        return;
      }
      const label = place.name || (place.kind ? m.offline.kinds[place.kind] : "");
      remember({
        id: `offline-${place.lng},${place.lat}`,
        label,
        coords: { lng: place.lng, lat: place.lat },
        source: "user",
      });
      const plan = drivePlan({
        from: { ...from, label: m.offline.myPosition },
        to: { lng: place.lng, lat: place.lat, label },
        road,
        locale,
        warning: m.offline.signs,
        now: new Date(),
      });
      await putPlan(DRIVE_ID, { plan, via: [] });
      openOfflineTrip(DRIVE_ID);
    } catch {
      setError(m.offline.noRoad);
    } finally {
      setDriving(null);
    }
  };

  const chip = (on: boolean) =>
    `min-h-11 rounded-full border px-3.5 text-sm font-medium ${
      on
        ? "border-[var(--waze-accent)] bg-[var(--waze-accent)] text-white"
        : "border-[var(--waze-border)] bg-[var(--waze-surface-elevated)] text-[var(--waze-text)]"
    }`;

  const idle = kind == null && query.trim().length < 2;
  const lately = near ? recent.filter((place) => haversineKm(near, place.coords) < RECENT_KM).slice(0, 4) : [];
  const kmText = (km: number) => `${km < 10 ? km.toFixed(1) : Math.round(km)} ${m.units.km}`;
  const row = (place: Target, detail: string) => (
    <li key={place.id} className="flex items-center gap-3 py-2.5">
      <span className="min-w-0 flex-1">
        <span className="block break-words text-sm font-medium text-[var(--waze-text)]">
          {place.name || (place.kind ? m.offline.kinds[place.kind] : "")}
        </span>
        <span className="block text-xs tabular-nums text-[var(--waze-text-secondary)]">{detail}</span>
      </span>
      <button
        type="button"
        disabled={driving != null}
        onClick={() => void drive(place)}
        className="waze-btn-primary inline-flex min-h-11 shrink-0 items-center gap-1.5 px-3 text-sm disabled:opacity-60"
      >
        {driving === place.id ? (
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
        ) : (
          <Navigation className="h-4 w-4" aria-hidden />
        )}
        {driving === place.id ? m.offline.finding : m.offline.drive}
      </button>
    </li>
  );

  return (
    <div data-offline-search>
      <label htmlFor="offline-query" className="block text-base font-semibold text-[var(--waze-text)]">
        {m.offline.searchTitle}
      </label>
      <input
        id="offline-query"
        type="search"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        placeholder={m.offline.searchHint}
        autoComplete="off"
        className="focus-ring mt-2 min-h-11 w-full rounded-xl border border-[var(--waze-border)] bg-[var(--waze-surface-elevated)] px-3 text-base text-[var(--waze-text)] placeholder:text-[var(--waze-text-muted)]"
      />
      <div className="mt-3 grid grid-cols-2 gap-2">
        <button type="button" aria-pressed={!byMe} onClick={() => setByMe(false)} className={`${chip(!byMe)} truncate`}>
          {formatTemplate(m.offline.nearEnd, { to: pack.to })}
        </button>
        <button type="button" aria-pressed={byMe} onClick={() => void searchNearMe()} className={chip(byMe)}>
          {m.offline.nearMe}
        </button>
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        {QUICK.map((row) => (
          <button
            key={row}
            type="button"
            aria-pressed={kind === row}
            onClick={() => {
              setKind(kind === row ? null : row);
              setQuery("");
            }}
            className={chip(kind === row)}
          >
            {m.offline.kinds[row]}
          </button>
        ))}
      </div>
      {note ? <p className="mt-3 text-sm text-[var(--waze-text-secondary)]">{note}</p> : null}
      {error ? (
        <p className="mt-3 text-sm text-[var(--waze-danger)]" role="alert">
          {error}
        </p>
      ) : null}
      {results?.length === 0 ? (
        <p className="mt-3 text-sm text-[var(--waze-text-secondary)]">{m.offline.noResults}</p>
      ) : null}
      <ul className="mt-2 divide-y divide-[var(--waze-border)]">
        {results?.map((place) =>
          row(place, `${m.offline.kinds[place.kind]}${place.km != null ? ` · ${kmText(place.km)}` : ""}`)
        )}
      </ul>
      {idle && lately.length ? (
        <>
          <h3 className="mt-4 text-sm font-semibold text-[var(--waze-text)]">{m.recent.title}</h3>
          <ul className="mt-1 divide-y divide-[var(--waze-border)]">
            {lately.map((place) => row({ id: `recent-${place.id}`, name: place.label, ...place.coords }, kmText(haversineKm(near!, place.coords))))}
          </ul>
        </>
      ) : null}
      {idle && next.length ? (
        <>
          <h3 className="mt-4 text-sm font-semibold text-[var(--waze-text)]">{m.offlineCities.next}</h3>
          <p className="mt-1 text-sm text-[var(--waze-text-secondary)]">{m.offlineCities.nextHint}</p>
          <ul className="mt-1 divide-y divide-[var(--waze-border)]" data-next-towns>
            {next.map(({ node, km }) =>
              row({ id: `town-${node.id}`, name: cityName(node, locale), lng: node.lng, lat: node.lat }, kmText(km))
            )}
          </ul>
        </>
      ) : null}
    </div>
  );
}
