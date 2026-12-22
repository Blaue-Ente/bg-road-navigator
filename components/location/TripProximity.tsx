"use client";

import { useEffect, useMemo, useRef, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { useLocale, useMessages } from "@/components/i18n/LocaleProvider";
import type { AlertTarget } from "@/lib/hotspots/alerts";
import { announceDanger, dangerAt, dangerZones } from "@/lib/hotspots/danger-zones";
import { alertText, proximityAlertTitle } from "@/lib/i18n/hotspot-alerts";
import type { Locale } from "@/lib/i18n/locale";
import {
  currentLocationPreference,
  locationPreferenceServerSnapshot,
  locationPreferenceSnapshot,
  subscribeLocationPreference,
} from "@/lib/location/browser-pref";
import { shouldWatchLocation } from "@/lib/location/preference";
import type { TripPlannerResult } from "@/lib/planner/types";
import { useRouteStore } from "@/lib/stores/route.store";
import { useSettingsStore } from "@/lib/stores/settings.store";
import { useTripSessionStore } from "@/lib/stores/trip-session.store";
import { locateOnTrack, routeTrack } from "@/lib/trip/route-track";
import { voicePlayer } from "@/lib/voice/player";

/** The warning goes away by itself; the colours stay while it is true. */
export const BANNER_MS = 8_000;
/** Further from the road than this, its dangerous stretches mean nothing. */
const ON_ROAD_KM = 0.3;

function targetsOf(plan: TripPlannerResult): AlertTarget[] {
  return [
    ...(plan.attention_segments ?? []).map((spot) => ({
      id: spot.id,
      lng: spot.lng,
      lat: spot.lat,
      kind: "hotspot" as const,
    })),
    ...(plan.road_hazards ?? []).map((hazard) => ({
      id: hazard.id,
      lng: hazard.lng,
      lat: hazard.lat,
      kind: "hazard" as const,
    })),
  ];
}

/**
 * Warns before a dangerous stretch (accident places and events on the planned
 * road): a banner for a few seconds and a spoken phrase, then an orange frame
 * until the stretch is behind.
 */
export function TripProximity() {
  const locale = useLocale();
  const raw = useSyncExternalStore(
    subscribeLocationPreference,
    locationPreferenceSnapshot,
    locationPreferenceServerSnapshot
  );
  const pref = raw
    ? currentLocationPreference()
    : { location_opt_in: false, notifications_opt_in: false, alert_radius_m: 1000 };
  const active = useTripSessionStore((state) => state.active);
  const banner = useTripSessionStore((state) => state.banner);
  const dismiss = useTripSessionStore((state) => state.dismiss);
  const danger = useTripSessionStore((state) => state.danger);
  const plan = useRouteStore((state) => state.tripPlan);
  const line = plan?.route.geometry.coordinates as unknown as Array<[number, number]> | undefined;
  const roadKm = Math.max(1, plan?.route.distance_km ?? 1);
  const watching = shouldWatchLocation({
    locationOptIn: pref.location_opt_in,
    tripActive: active,
  });
  const zones = useMemo(
    () => (watching && plan && line ? dangerZones({ line, roadKm, targets: targetsOf(plan) }) : []),
    [watching, plan, line, roadKm]
  );
  const hint = useRef<number | null>(null);
  useEffect(() => {
    hint.current = null;
  }, [line]);

  useEffect(() => {
    if (!watching || !line || line.length < 2 || zones.length === 0) return;
    if (typeof navigator === "undefined" || !navigator.geolocation) return;
    const track = routeTrack(line, roadKm);

    const watch = navigator.geolocation.watchPosition(
      (position) => {
        const at = locateOnTrack(
          track,
          { lng: position.coords.longitude, lat: position.coords.latitude },
          hint.current
        );
        hint.current = at.index;
        const session = useTripSessionStore.getState();
        // At the end of the trip nobody needs a warning about its last street.
        const now =
          at.distanceKm > ON_ROAD_KM || session.arrival
            ? null
            : dangerAt(zones, at.alongKm, pref.alert_radius_m);
        session.setDanger(now);
        const { warn, told } = announceDanger(now, session.told, Date.now());
        session.setTold(told);
        if (!warn || !now) return;
        const text = alertText(now.zone.kind, now.distanceM, locale);
        session.warn(text);
        signal(text, now.zone.kind, now.zone.ids[0]!, pref.notifications_opt_in, locale);
      },
      () => undefined,
      { enableHighAccuracy: true, maximumAge: 2_000, timeout: 20_000 }
    );
    return () => {
      navigator.geolocation.clearWatch(watch);
      useTripSessionStore.getState().setDanger(null);
    };
  }, [watching, line, roadKm, zones, pref.alert_radius_m, pref.notifications_opt_in, locale]);

  useEffect(() => {
    if (!banner) return;
    const timer = window.setTimeout(dismiss, BANNER_MS);
    return () => window.clearTimeout(timer);
  }, [banner, dismiss]);

  const framed = active && danger?.inside === true;
  if ((!banner && !framed) || typeof document === "undefined") return null;
  return createPortal(
    <>
      {framed ? (
        <div
          aria-hidden
          data-danger-frame
          className="pointer-events-none fixed inset-0 z-[25] border-[6px] border-[#ea580c] shadow-[inset_0_0_36px_rgba(234,88,12,0.55)]"
        />
      ) : null}
      {banner ? <ProximityBanner key={banner.id} text={banner.text} onDismiss={dismiss} /> : null}
    </>,
    document.body
  );
}

export function ProximityBanner({ text, onDismiss }: { text: string; onDismiss: () => void }) {
  const m = useMessages();
  return (
    <div
      role="status"
      data-proximity-banner
      className="pointer-events-auto fixed left-1/2 z-[80] flex w-[min(28rem,calc(100%-1.5rem))] -translate-x-1/2 items-center gap-2 rounded-2xl bg-[#7c2d12] py-1.5 pl-4 pr-2 text-sm font-medium text-white shadow-lg top-[calc(0.75rem+env(safe-area-inset-top,0px))]"
    >
      <p className="min-w-0 flex-1 py-1.5">{text}</p>
      <button
        type="button"
        onClick={onDismiss}
        className="min-h-11 shrink-0 rounded-full px-3 text-sm font-semibold underline"
      >
        {m.nav.close}
      </button>
    </div>
  );
}

function signal(
  text: string,
  kind: AlertTarget["kind"],
  id: string,
  notifications: boolean,
  locale: Locale
): void {
  if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function") {
    navigator.vibrate([180, 80, 180]);
  }
  const clip = kind === "hazard" ? "hazard" : "danger";
  const spoken =
    useTripSessionStore.getState().active &&
    useSettingsStore.getState().voiceGuidance &&
    voicePlayer.canSay(clip, locale);
  if (spoken) void voicePlayer.say({ clips: [clip], urgent: false }, locale);
  else beep();
  if (!notifications || typeof Notification === "undefined") return;
  if (Notification.permission !== "granted") return;
  const title = proximityAlertTitle(locale);
  const payload = { type: "hotspot-alert", title, body: text, tag: id };
  const worker = navigator.serviceWorker?.controller;
  if (worker) worker.postMessage(payload);
  else new Notification(title, { body: text, tag: id, lang: locale });
}

function beep(): void {
  const Context =
    window.AudioContext ||
    (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Context) return;
  const audio = new Context();
  const oscillator = audio.createOscillator();
  const gain = audio.createGain();
  oscillator.frequency.value = 880;
  oscillator.connect(gain);
  gain.connect(audio.destination);
  gain.gain.setValueAtTime(0.04, audio.currentTime);
  gain.gain.exponentialRampToValueAtTime(0.001, audio.currentTime + 0.18);
  oscillator.start();
  oscillator.stop(audio.currentTime + 0.2);
  oscillator.onended = () => void audio.close();
}
