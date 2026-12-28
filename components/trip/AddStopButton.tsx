"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { Loader2, MapPinPlus, X } from "lucide-react";
import { useLocale, useMessages } from "@/components/i18n/LocaleProvider";
import { LocationSearchInput } from "@/components/route/LocationSearchInput";
import { addStopToTrip } from "@/components/trip/add-stop";
import { formatTemplate } from "@/lib/i18n/format-template";
import { hasOfflineMap } from "@/lib/offline/flag";
import type { PlaceKind } from "@/lib/offline/places";
import type { TripPlannerResult } from "@/lib/planner/types";
import { nearestAhead } from "@/lib/trip/add-stop";
import type { RoutePoint } from "@/types/route.types";

type Places = Awaited<ReturnType<typeof import("@/lib/offline/nearby").placesAround>>;

const QUICK = ["fuel", "food", "parking", "wc", "shop", "pharmacy"] as const satisfies readonly PlaceKind[];
/** A place this far off the road is not "on the way". */
const OFF_KM = 2.5;
const SHOWN = 6;

/** In a trip: search for a place and drive over it, then on with the plan. */
export function AddStopButton({
  plan,
  alongKm,
  position,
}: {
  plan: TripPlannerResult;
  alongKm: number;
  position: { lng: number; lat: number } | null;
}) {
  const m = useMessages();
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        data-tap="add-stop"
        aria-label={m.addStop.title}
        title={m.addStop.title}
        onClick={() => setOpen(true)}
        className="pointer-events-auto grid h-14 w-14 shrink-0 place-items-center rounded-full border border-[var(--waze-border)] bg-[var(--waze-surface)] text-[var(--waze-accent-text)] shadow-lg transition active:scale-[0.97]"
      >
        <MapPinPlus className="h-6 w-6" aria-hidden />
      </button>
      {open
        ? createPortal(
            <AddStopSheet plan={plan} alongKm={alongKm} position={position} onClose={() => setOpen(false)} />,
            document.body
          )
        : null}
    </>
  );
}

function AddStopSheet({
  plan,
  alongKm,
  position,
  onClose,
}: {
  plan: TripPlannerResult;
  alongKm: number;
  position: { lng: number; lat: number } | null;
  onClose: () => void;
}) {
  const m = useMessages();
  const locale = useLocale();
  const [busy, setBusy] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [places, setPlaces] = useState<Places>(null);
  const [kind, setKind] = useState<(typeof QUICK)[number] | null>(null);
  // Where the sheet was opened; the car drives on, the list should not jump.
  const [from] = useState({ plan, alongKm, position });

  useEffect(() => {
    if (!hasOfflineMap() || !from.position) return;
    let off = false;
    void import("@/lib/offline/nearby")
      .then((part) => part.placesAround(from.position!))
      .then((index) => {
        if (!off) setPlaces(index);
      })
      .catch(() => undefined);
    return () => {
      off = true;
    };
  }, [from]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const ahead = useMemo(() => {
    if (!places || !kind || !from.position) return null;
    return places
      .nearest(kind, from.position, 200)
      .map((place) => ({ place, at: nearestAhead(from.plan, from.alongKm, place) }))
      .filter((row) => row.at.offKm <= OFF_KM && row.at.km > from.alongKm + 0.3)
      .sort((a, b) => a.at.km - b.at.km)
      .slice(0, SHOWN);
  }, [places, kind, from]);

  const offlineSearch = useCallback(
    async (query: string): Promise<RoutePoint[]> =>
      (places?.search(query, from.position) ?? []).map((place) => ({
        id: `offline-${place.id}`,
        label: place.name || m.offline.kinds[place.kind],
        subtitle: m.offline.kinds[place.kind],
        coords: { lng: place.lng, lat: place.lat },
        source: "user" as const,
      })),
    [places, from, m]
  );

  const add = async (
    place: { label: string; lng: number; lat: number },
    stopKind: "rest" | "fuel" | "charge" = "rest"
  ) => {
    if (busy) return;
    setBusy(place.label);
    setFailed(false);
    const done = await addStopToTrip({ place, kind: stopKind, reason: m.addStop.reason, locale }).catch(() => false);
    setBusy(null);
    if (done) onClose();
    else setFailed(true);
  };

  return (
    <>
      <button
        type="button"
        className="motion-backdrop fixed inset-0 z-[55] bg-black/40"
        onClick={onClose}
        aria-label={m.addStop.close}
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="add-stop-title"
        data-add-stop
        className="motion-sheet fixed inset-x-0 bottom-0 z-[60] h-[min(34rem,85dvh)] overflow-y-auto overscroll-contain rounded-t-3xl border border-[var(--waze-border)] bg-[var(--waze-surface)] p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom,0px))] md:left-4 md:right-auto md:bottom-4 md:w-[26rem] md:rounded-3xl"
      >
        <div className="flex items-start justify-between gap-2">
          <h2 id="add-stop-title" className="text-lg font-bold text-[var(--waze-text)]">
            {m.addStop.title}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label={m.addStop.close}
            className="-mr-2 -mt-2 grid h-11 w-11 shrink-0 place-items-center rounded-full text-[var(--waze-text)]"
          >
            <X className="h-5 w-5" aria-hidden />
          </button>
        </div>
        <p className="mb-3 text-sm text-[var(--waze-text-secondary)]">{m.addStop.body}</p>
        <LocationSearchInput
          id="add-stop-query"
          label={m.addStop.field}
          value={null}
          onSelect={(place) => void add({ label: place.label, ...place.coords })}
          onQueryChange={ignore}
          placeholder={m.addStop.placeholder}
          offlineSearch={places ? offlineSearch : undefined}
          inline
        />
        {busy ? (
          <p className="mt-3 flex items-center gap-2 text-sm font-medium text-[var(--waze-text)]" role="status">
            <Loader2 className="h-4 w-4 shrink-0 animate-spin" aria-hidden />
            {formatTemplate(m.addStop.finding, { place: busy })}
          </p>
        ) : null}
        {failed ? (
          <p className="mt-3 text-sm text-[var(--waze-danger)]" role="alert">
            {m.addStop.failed}
          </p>
        ) : null}
        {places ? (
          <div className="mt-4">
            <p className="text-sm font-medium text-[var(--waze-text-secondary)]">{m.addStop.ahead}</p>
            <div className="mt-2 flex flex-wrap gap-2">
              {QUICK.map((row) => (
                <button
                  key={row}
                  type="button"
                  aria-pressed={kind === row}
                  onClick={() => setKind(kind === row ? null : row)}
                  className={`min-h-11 rounded-full border px-3.5 text-sm font-medium ${
                    kind === row
                      ? "border-[var(--waze-accent)] bg-[var(--waze-accent)] text-white"
                      : "border-[var(--waze-border)] bg-[var(--waze-surface-elevated)] text-[var(--waze-text)]"
                  }`}
                >
                  {m.offline.kinds[row]}
                </button>
              ))}
            </div>
            {ahead?.length === 0 ? (
              <p className="mt-3 text-sm text-[var(--waze-text-secondary)]">{m.addStop.noneAhead}</p>
            ) : null}
            <ul className="mt-2 divide-y divide-[var(--waze-border)]">
              {ahead?.map(({ place, at }) => (
                <li key={place.id}>
                  <button
                    type="button"
                    disabled={busy != null}
                    onClick={() =>
                      void add(
                        { label: place.name || m.offline.kinds[place.kind], lng: place.lng, lat: place.lat },
                        kind === "fuel" ? "fuel" : "rest"
                      )
                    }
                    className="flex min-h-12 w-full items-center justify-between gap-3 py-2 text-left text-sm text-[var(--waze-text)] disabled:opacity-60"
                  >
                    <span className="min-w-0 break-words font-medium">
                      {place.name || m.offline.kinds[place.kind]}
                    </span>
                    <span className="shrink-0 tabular-nums text-[var(--waze-text-secondary)]">
                      {formatTemplate(m.addStop.inKm, {
                        km: String(Math.max(1, Math.round(at.km - from.alongKm))),
                        unit: m.units.km,
                      })}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </div>
    </>
  );
}

function ignore() {}
