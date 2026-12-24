"use client";

import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import type { Map } from "maplibre-gl";
import { useMessages } from "@/components/i18n/LocaleProvider";
import { formatTemplate } from "@/lib/i18n/format-template";
import { useMapStore } from "@/lib/stores/map.store";
import { useSettingsStore } from "@/lib/stores/settings.store";
import { chosenTripView, nextTripView, type TripView } from "@/lib/trip/camera";

/** Tilt of the 3D view while looking at the map outside a trip. */
const LOOK_PITCH = 55;
/** How long the name of the new view stays next to the button. */
const NAME_MS = 2_500;

function ViewIcon({ view }: { view: TripView }) {
  const common = {
    width: 22,
    height: 22,
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 2,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    "aria-hidden": true,
  };
  if (view === "chase") {
    // A road running to the horizon.
    return (
      <svg {...common}>
        <path d="M3 9h18M9 9 4 21M15 9l5 12M12 12v2M12 17v3" />
        <path d="m12 3 2 3h-4z" fill="currentColor" />
      </svg>
    );
  }
  if (view === "heading") {
    return (
      <svg {...common}>
        <path d="M12 3 19 20l-7-4-7 4z" />
      </svg>
    );
  }
  if (view === "north") {
    return (
      <svg {...common}>
        <circle cx="12" cy="12" r="9" />
        <path d="M9.5 15.5v-7l5 7v-7" />
      </svg>
    );
  }
  return (
    <svg {...common}>
      <circle cx="6" cy="18" r="2.5" />
      <circle cx="18" cy="6" r="2.5" />
      <path d="M8.5 18H15a3.5 3.5 0 0 0 0-7H9a3.5 3.5 0 0 1 0-7h6" />
    </svg>
  );
}

const BUTTON =
  "flex h-11 w-11 items-center justify-center rounded-full border border-[var(--waze-border)] bg-[var(--waze-surface)] text-sm font-bold text-[var(--waze-text)] shadow-sm transition active:scale-95";

/** In a trip: changes how the map follows. Otherwise: tilts the map and back. */
export function MapViewButton({ map, inTrip }: { map: Map | null; inTrip: boolean }) {
  return inTrip ? <TripViewButton /> : <TiltButton map={map} />;
}

function TripViewButton() {
  const m = useMessages();
  const view = chosenTripView(useSettingsStore((state) => state.tripView));
  const setView = useSettingsStore((state) => state.setTripView);
  const setFollow = useMapStore((state) => state.setTripFollow);
  const [named, setNamed] = useState(0);
  const names: Record<TripView, string> = {
    chase: m.tripView.chase,
    heading: m.tripView.heading,
    north: m.tripView.north,
    overview: m.tripView.overview,
  };

  useEffect(() => {
    if (!named) return;
    const timer = window.setTimeout(() => setNamed(0), NAME_MS);
    return () => window.clearTimeout(timer);
  }, [named]);

  return (
    <div className="relative">
      <button
        type="button"
        data-tap="trip-view"
        data-view={view}
        className={BUTTON}
        aria-label={formatTemplate(m.tripView.button, { name: names[view] })}
        onClick={() => {
          setView(nextTripView(view));
          setFollow(true);
          setNamed((count) => count + 1);
        }}
      >
        <ViewIcon view={view} />
      </button>
      <span role="status" className="contents">
        {named ? (
          <span className="pointer-events-none absolute right-full top-1/2 mr-2 -translate-y-1/2 whitespace-nowrap rounded-full border border-[var(--waze-border)] bg-[var(--waze-surface)] px-3 py-1.5 text-sm font-semibold text-[var(--waze-text)] shadow-sm">
            {names[view]}
          </span>
        ) : null}
      </span>
    </div>
  );
}

function TiltButton({ map }: { map: Map | null }) {
  const m = useMessages();
  const subscribe = useCallback(
    (changed: () => void) => {
      if (!map) return () => {};
      map.on("pitchend", changed);
      map.on("rotateend", changed);
      return () => {
        map.off("pitchend", changed);
        map.off("rotateend", changed);
      };
    },
    [map]
  );
  // Read from the map itself: the button goes away with "hide panels" and has
  // to know on its return that the map is still tilted.
  const tilted = useSyncExternalStore(
    subscribe,
    () => map != null && (map.getPitch() > 1 || Math.abs(map.getBearing()) > 1),
    () => false
  );
  return (
    <button
      type="button"
      data-tap="map-tilt"
      className={BUTTON}
      aria-pressed={tilted}
      aria-label={tilted ? m.threeD.flat : m.threeD.tilt}
      onClick={() =>
        map?.easeTo(
          tilted ? { pitch: 0, bearing: 0, duration: 500 } : { pitch: LOOK_PITCH, duration: 500 }
        )
      }
    >
      <span aria-hidden>{tilted ? "2D" : "3D"}</span>
    </button>
  );
}
