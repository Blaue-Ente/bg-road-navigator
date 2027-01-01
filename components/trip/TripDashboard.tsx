"use client";

import {
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Bell,
  ChevronDown,
  ChevronUp,
  Crosshair,
  Flag,
  Fuel,
  Loader2,
  MapPinOff,
  Navigation,
  Pause,
  Route as RouteIcon,
  Undo2,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import { useLocale, useMessages } from "@/components/i18n/LocaleProvider";
import { timeZoneLabel } from "@/lib/geo/country-timezone";
import { formatTemplate } from "@/lib/i18n/format-template";
import { localeTag } from "@/lib/i18n/locale";
import { unitsFrom } from "@/lib/i18n/units";
import { useWakeLock } from "@/lib/hooks/useWakeLock";
import { formatClockDuration } from "@/lib/planner/itinerary";
import type { TripPlannerResult } from "@/lib/planner/types";
import { useMapStore } from "@/lib/stores/map.store";
import { useRouteStore } from "@/lib/stores/route.store";
import { useTripReportsStore } from "@/lib/stores/trip-reports.store";
import { useTripSessionStore } from "@/lib/stores/trip-session.store";
import {
  enablePush,
  existingSubscription,
  pushPlanFromPlan,
  pushSupported,
  startTripPush,
  vapidPublicKey,
  stopTripPush,
  type PushFailure,
} from "@/lib/push/client";
import type { TripPushPlan } from "@/lib/push/schedule";
import { tripNotices, type TripNotice } from "@/lib/trip/notices";
import { placeManeuvers } from "@/lib/trip/next-turn";
import { etaAtKm } from "@/lib/trip/pace";
import { OFF_ROUTE_KM, tripProgress } from "@/lib/trip/progress";
import { buildDeck, type DeckCard } from "@/lib/trip/turn-deck";
import { TripSection } from "@/components/trip/TripSection";
import { TripReportButton } from "@/components/trip/TripReportButton";
import { TripSpeed } from "@/components/trip/TripSpeed";
import { TripDeck, type DeckFormat } from "@/components/trip/TripDeck";
import { AddStopButton } from "@/components/trip/AddStopButton";
import { WayBackButton } from "@/components/offline/WayBackButton";
import { PauseCard } from "@/components/trip/PauseCard";
import { endPause } from "@/components/trip/pause-trip";
import { PauseWatch, roadOf, startForSchedule } from "@/lib/trip/pause";
import { ArrivalCard } from "@/components/trip/ArrivalCard";
import { useAutoReroute } from "@/components/trip/useAutoReroute";
import { useSectionControl } from "@/components/trip/useSectionControl";
import { useTripRecorder } from "@/components/trip/useTripRecorder";
import { useTripVoice } from "@/components/trip/useTripVoice";
import { useSettingsStore } from "@/lib/stores/settings.store";
import { useOfflineStore } from "@/lib/stores/offline.store";
import { forgetRunning } from "@/lib/trip/running-trip";
import { checklistPlanKey } from "@/lib/pdf/plan-pdf";
import { voicePlayer } from "@/lib/voice/player";
import { TruckHandoffNote } from "@/components/truck/TruckHandoffNote";
import { wazeNavigateUrl } from "@/lib/utils/maps-handoff";

function pushFailureHint(
  failure: PushFailure,
  t: {
    pushHintPermission: string;
    pushHintBrowser: string;
    pushHintKeys: string;
    pushHintDatabase: string;
    pushHintPlan: string;
    pushHintOther: string;
  }
): string {
  const code = [failure.stage, failure.status, failure.detail]
    .filter((part) => part != null && part !== "")
    .join(" ");
  let hint = t.pushHintOther;
  if (failure.stage === "permission") hint = t.pushHintPermission;
  else if (failure.stage === "worker" || failure.stage === "subscribe") {
    hint = t.pushHintBrowser;
  } else if (failure.detail?.startsWith("VAPID_MISSING")) hint = t.pushHintKeys;
  else if (
    failure.detail?.startsWith("DATABASE_UNAVAILABLE") ||
    failure.detail?.startsWith("MIGRATION_REQUIRED")
  ) {
    hint = t.pushHintDatabase;
  } else if (failure.detail?.startsWith("INVALID_PLAN")) hint = t.pushHintPlan;
  return `${hint} (${code})`;
}

/**
 * How long the position and the screen stay on after the arrival. Longer when
 * it is only likely, because then the car may drive on.
 */
const PARKED_MS = { there: 5 * 60_000, near: 15 * 60_000 } as const;

/** How long "skipped · undo" stays in the driving view. */
const UNDO_MS = 15_000;

const TURN_BETA_KEY = "bg-road-turn-beta";

function subscribeTurnBeta(onChange: () => void) {
  window.addEventListener("storage", onChange);
  window.addEventListener("bg-turn-beta", onChange);
  return () => {
    window.removeEventListener("storage", onChange);
    window.removeEventListener("bg-turn-beta", onChange);
  };
}

/** "1" on, "0" declined, null not asked yet. */
function readTurnBeta(): string | null {
  try {
    return localStorage.getItem(TURN_BETA_KEY);
  } catch {
    return null;
  }
}

function writeTurnBeta(choice: "1" | "0") {
  try {
    localStorage.setItem(TURN_BETA_KEY, choice);
  } catch {
    // Private mode: the choice then only lasts until the page reloads.
  }
  window.dispatchEvent(new Event("bg-turn-beta"));
}

function showSystemNotice(
  title: string,
  body: string,
  tag: string,
  lang: string
) {
  if (typeof Notification === "undefined") return;
  if (Notification.permission !== "granted") return;
  // In the foreground the on-screen card is enough.
  if (document.visibilityState === "visible") return;
  const options = { body, tag, lang };
  const worker = navigator.serviceWorker;
  if (worker?.ready) {
    void worker.ready
      .then((registration) => registration.showNotification(title, options))
      .catch(() => new Notification(title, options));
  } else {
    new Notification(title, options);
  }
}

function isApple(): boolean {
  if (typeof navigator === "undefined") return false;
  return /iPhone|iPad|iPod/.test(navigator.userAgent);
}

function navigateUrl(point: { lng: number; lat: number }): string {
  const target = `${point.lat.toFixed(6)},${point.lng.toFixed(6)}`;
  return isApple()
    ? `https://maps.apple.com/?daddr=${target}&dirflg=d`
    : `https://www.google.com/maps/dir/?api=1&destination=${target}&travelmode=driving`;
}


/** Once per trip: the signs on the road count, not the ones on the screen. */
const LIMITS_NOTICE = "limits-beta";

/** A notice closes by itself: the driver has no hand free for it. */
const NOTICE_MS = 10_000;

function NoticeRow({
  id,
  text,
  onClose,
}: {
  id: string;
  text: string;
  onClose: (id: string) => void;
}) {
  const m = useMessages();
  useEffect(() => {
    const timer = window.setTimeout(() => onClose(id), NOTICE_MS);
    return () => window.clearTimeout(timer);
  }, [id, onClose]);
  return (
    <div
      role="status"
      data-trip-notice={id}
      className="mb-2 flex items-start gap-2 rounded-2xl bg-[#fff7ed] px-3 py-1.5 text-sm font-medium text-[#7c2d12]"
    >
      <p className="min-w-0 flex-1 py-1">{text}</p>
      <button
        type="button"
        aria-label={m.trip.noticeDismiss}
        onClick={() => onClose(id)}
        className="-mr-1 grid h-11 w-11 shrink-0 place-items-center rounded-full"
      >
        <X className="h-5 w-5" aria-hidden />
      </button>
    </div>
  );
}

/**
 * The driving view: a small stack of cards (the next turn when it is near,
 * the next stop, what follows) that spreads out on a tap and folds back so the
 * map stays visible. It follows the position, keeps the screen on, finds a new
 * road when the driver leaves the planned one, and works from the plan alone
 * when there is no GPS fix.
 */
export function TripDashboard({ plan }: { plan: TripPlannerResult }) {
  const m = useMessages();
  const locale = useLocale();
  const units = unitsFrom(m);
  const router = useRouter();
  const stopTrip = useTripSessionStore((state) => state.stop);
  const setPlanDetailOpen = useRouteStore((state) => state.setPlanDetailOpen);
  const position = useMapStore((state) => state.userLocation);
  const setUserLocation = useMapStore((state) => state.setUserLocation);
  const following = useMapStore((state) => state.tripFollow);
  const setTripFollow = useMapStore((state) => state.setTripFollow);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [gpsDenied, setGpsDenied] = useState(false);
  // Only shown once the trip is on, so this never runs during server rendering.
  const geoSupported =
    typeof navigator !== "undefined" && "geolocation" in navigator;
  const gpsFailed = gpsDenied || !geoSupported;
  const turnChoice = useSyncExternalStore(
    subscribeTurnBeta,
    readTurnBeta,
    () => null
  );
  const turnBetaOn = turnChoice === "1";
  const [showConsent, setShowConsent] = useState(false);
  // Slim by default so the map stays visible; the chevron opens every control.
  const [compact, setCompact] = useState(true);
  const closedNotices = useTripSessionStore((state) => state.closedNotices);
  const closeNotice = useTripSessionStore((state) => state.closeNotice);
  const [notifyPermission, setNotifyPermission] = useState<
    NotificationPermission | "none"
  >(() =>
    typeof Notification === "undefined" ? "none" : Notification.permission
  );
  const announced = useRef<Set<string>>(new Set());
  const [pushState, setPushState] = useState<
    "off" | "on" | "failed" | "unsupported"
  >("off");
  const [pushFailure, setPushFailure] = useState<PushFailure | null>(null);
  const pushEndpoint = useRef<string | null>(null);
  /** One request after the other: a cancelled schedule must not outlive the next. */
  const pushQueue = useRef<Promise<unknown>>(Promise.resolve());
  const pushPlan = useRef(plan);
  const pushBorder = useRef<TripPushPlan["border"]>(null);
  useEffect(() => {
    pushBorder.current ??= pushPlanFromPlan(pushPlan.current, locale).border;
  }, [locale]);

  const arrival = useTripSessionStore((state) => state.arrival);
  const setArrival = useTripSessionStore((state) => state.setArrival);
  const tripStartMs = useTripSessionStore((state) => state.startedAtMs);
  const pause = useTripSessionStore((state) => state.pause);
  const pausedMs = useTripSessionStore((state) => state.pausedMs);
  const paused = pause != null;
  // Parked for a while: no need to keep the screen and the GPS busy.
  const parked = arrival != null && nowMs - arrival.atMs > PARKED_MS[arrival.kind];
  const awake = useWakeLock(!parked && !paused);

  // Starting the trip is the opt-in: follow the position until it ends.
  useEffect(() => {
    if (!geoSupported || parked || paused) return;
    const watch = navigator.geolocation.watchPosition(
      (fix) => {
        setGpsDenied(false);
        setUserLocation({
          lng: fix.coords.longitude,
          lat: fix.coords.latitude,
          accuracy: fix.coords.accuracy,
          speed: fix.coords.speed,
          heading: fix.coords.heading,
          at: fix.timestamp || Date.now(),
        });
      },
      () => setGpsDenied(true),
      // Fresh fixes only: an old one makes the marker jump back.
      { enableHighAccuracy: true, maximumAge: 1_000, timeout: 20_000 }
    );
    return () => navigator.geolocation.clearWatch(watch);
  }, [geoSupported, parked, paused, setUserLocation]);

  // A break needs no exact position, but a driver who forgot to tap "go on"
  // must not be left without guidance. Only with the page on the screen.
  useEffect(() => {
    if (!geoSupported || !paused) return;
    const moving = new PauseWatch();
    const watch = navigator.geolocation.watchPosition(
      (fix) => {
        const driving = moving.observe({
          lng: fix.coords.longitude,
          lat: fix.coords.latitude,
          accuracyM: fix.coords.accuracy,
          atMs: fix.timestamp || Date.now(),
        });
        if (!driving) return;
        endPause();
        useTripSessionStore.getState().warn(m.pause.auto);
      },
      () => undefined,
      { enableHighAccuracy: false, maximumAge: 5_000, timeout: 60_000 }
    );
    return () => navigator.geolocation.clearWatch(watch);
  }, [geoSupported, paused, m]);

  useEffect(() => {
    const tick = () => setNowMs(Date.now());
    const timer = window.setInterval(tick, 30_000);
    // The timer stands still while the phone sleeps.
    document.addEventListener("visibilitychange", tick);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", tick);
    };
  }, []);

  // A fix is newer than the half-minute clock; use whichever is later.
  const effectiveNow = Math.max(nowMs, position?.at ?? 0);
  const progress = useMemo(
    () =>
      tripProgress({
        plan,
        position: position ? { lng: position.lng, lat: position.lat } : null,
        nowMs: effectiveNow,
      }),
    [plan, position, effectiveNow]
  );
  const reroute = useAutoReroute({
    plan,
    progress,
    position,
    locale,
    arrived: arrival != null || paused,
  });

  // Before the arrival is worked out, so the last position is in the report.
  useTripRecorder({ plan, progress, position, locale });
  const sectionNext = useSectionControl({ plan, progress, position });

  useEffect(() => {
    if (!position || parked || paused) return;
    const end = plan.route.geometry.coordinates.at(-1);
    const { destination: to } = plan.route;
    const kind = useTripSessionStore.getState().arrivalWatch.observe({
      position: { lng: position.lng, lat: position.lat },
      atMs: position.at ?? effectiveNow,
      nowMs: effectiveNow,
      accuracyM: position.accuracy ?? null,
      remainingKm: progress.remainingKm,
      roadEnd: end ? { lng: end[0]!, lat: end[1]! } : to,
      destination: { lng: to.lng, lat: to.lat },
      totalKm: plan.route.distance_km,
    });
    setArrival(kind, effectiveNow);
  }, [position, effectiveNow, parked, paused, plan, progress.remainingKm, setArrival]);

  const clock = (ms: number, timeZone?: string | null) =>
    new Intl.DateTimeFormat(localeTag(locale), {
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
      ...(timeZone ? { timeZone } : {}),
    }).format(new Date(ms));

  const next = progress.next;

  // The stop refused last can be put back from here for a while; the plan
  // sheet keeps the whole list.
  const skipBase = useRouteStore((state) => state.skipBase);
  const lastSkippedId = useRouteStore((state) => state.skippedIds.at(-1) ?? null);
  const skipRevision = useRouteStore((state) => state.skipRevision);
  const restoreStop = useRouteStore((state) => state.restoreStop);
  const lastSkipped = skipBase?.stops.find((stop) => stop.id === lastSkippedId) ?? null;
  const [undoClosed, setUndoClosed] = useState(skipRevision);
  useEffect(() => {
    if (undoClosed === skipRevision) return;
    const timer = window.setTimeout(() => setUndoClosed(skipRevision), UNDO_MS);
    return () => window.clearTimeout(timer);
  }, [undoClosed, skipRevision]);
  const addUndo = useRouteStore((state) => state.addUndo);
  const skipStop = useRouteStore((state) => state.skipStop);
  const [addedClosed, setAddedClosed] = useState<string | null>(null);
  const addedId = addUndo?.stopId ?? null;
  const addedOpen = addedId != null && addedClosed !== addedId;
  useEffect(() => {
    if (!addedId) return;
    const timer = window.setTimeout(() => setAddedClosed(addedId), UNDO_MS);
    return () => window.clearTimeout(timer);
  }, [addedId]);
  const undoStop = undoClosed !== skipRevision ? lastSkipped : null;

  // Already allowed on this phone: schedule this trip's notices right away.
  // A new road during the trip keeps the same trip and its schedule; a refused
  // or restored stop sends the schedule again without (or with) it.
  const tripKey = `${plan.generated_at}|${skipRevision}`;
  const pushedKey = useRef(tripKey);
  useEffect(() => {
    if (tripKey === pushedKey.current) return;
    if (plan.generated_at !== pushPlan.current.generated_at) {
      pushBorder.current = pushPlanFromPlan(plan, locale).border;
    }
    pushedKey.current = tripKey;
    pushPlan.current = plan;
  }, [plan, tripKey, locale]);
  const arrived = arrival != null;
  // No notices after the arrival, nor during a pause: their times are off then.
  const quiet = arrived || paused;
  const cancelPush = (endpoint: string) => {
    const old = pushPlan.current;
    pushQueue.current = pushQueue.current.then(() => stopTripPush(endpoint, old));
  };
  /** The start the notices are timed from: where the trip really is by now. */
  const scheduleStart = () =>
    (position && progress.alongKm >= 1
      ? startForSchedule(plan, progress.alongKm, Date.now())
      : null) ?? new Date((tripStartMs || Date.now()) + pausedMs);
  useEffect(() => {
    if (!quiet || !pushEndpoint.current) return;
    cancelPush(pushEndpoint.current);
    pushEndpoint.current = null;
  }, [quiet]);
  useEffect(() => {
    if (quiet) return;
    let cancelled = false;
    void existingSubscription().then(async (subscription) => {
      if (cancelled || !subscription) return;
      await pushQueue.current;
      if (cancelled) return;
      const sending = startTripPush({
        endpoint: subscription.endpoint,
        plan: pushPlan.current,
        // Kilometres count from another point after a new road, the border's do not.
        border: pushPlan.current.route.reroute_count ? pushBorder.current : undefined,
        startedAt: scheduleStart(),
        locale,
      });
      pushQueue.current = sending;
      const failure = await sending;
      if (failure) return;
      if (cancelled) {
        // Paused while it was on its way: nobody else would take it back.
        const session = useTripSessionStore.getState();
        if (!session.active || session.pause) cancelPush(subscription.endpoint);
        return;
      }
      pushEndpoint.current = subscription.endpoint;
      setPushState("on");
    });
    return () => {
      cancelled = true;
    };
    // The position is read once, when the schedule is sent.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tripKey, locale, quiet]);

  const turnPushOn = async () => {
    // Push keys not set up on the server: fall back to notices while the page is open.
    if (!vapidPublicKey() && typeof Notification !== "undefined") {
      setNotifyPermission(await Notification.requestPermission());
      return;
    }
    if (!pushSupported()) {
      setPushState("unsupported");
      return;
    }
    try {
      const result = await enablePush(locale);
      if (!result.ok) {
        setNotifyPermission(
          typeof Notification === "undefined" ? "none" : Notification.permission
        );
        setPushFailure(result.failure);
        setPushState("failed");
        return;
      }
      const failure = await startTripPush({
        endpoint: result.subscription.endpoint,
        plan,
        startedAt: scheduleStart(),
        locale,
      });
      pushEndpoint.current = failure ? null : result.subscription.endpoint;
      setNotifyPermission("granted");
      setPushFailure(failure);
      setPushState(failure ? "failed" : "on");
    } catch {
      setPushFailure(null);
      setPushState("failed");
    }
  };

  const endTrip = () => {
    if (pushEndpoint.current) void stopTripPush(pushEndpoint.current, plan);
    voicePlayer.silence();
    stopTrip();
  };

  const elapsedMin = tripStartMs
    ? (effectiveNow - Math.min(tripStartMs, Date.parse(plan.depart_at) || tripStartMs) - pausedMs) /
      60_000
    : undefined;
  const notices = useMemo(
    () => tripNotices({ plan, progress, elapsedMin }),
    [plan, progress, elapsedMin]
  );
  const noticeText = (notice: TripNotice) =>
    formatTemplate(
      {
        rest: m.trip.noticeRest,
        restSoon: m.trip.noticeRestSoon,
        weather: m.trip.noticeWeather,
        fuel: m.trip.noticeFuel,
        longDaySoon: m.trip.noticeLongDaySoon,
        longDay: m.trip.noticeLongDay,
      }[notice.kind],
      notice.values
    )
      .replace(/\s{2,}/g, " ")
      .trim();
  const visibleNotices = notices.filter((notice) => !closedNotices.includes(notice.id));

  // Tell the driver once per notice, also when the app is in the background.
  useEffect(() => {
    if (quiet) return;
    for (const notice of notices) {
      if (announced.current.has(notice.id)) continue;
      announced.current.add(notice.id);
      showSystemNotice(
        m.trip.noticeTitle,
        noticeText(notice),
        `trip-${notice.id}`,
        locale
      );
    }
    // noticeText only reads m and notice.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [notices, m, locale, quiet]);

  const line = useMemo(
    () =>
      plan.route.geometry.coordinates.map(
        (point) => [point[0]!, point[1]!] as [number, number]
      ),
    [plan]
  );
  const hasManeuvers = Boolean(plan.route.maneuvers?.length);
  const turns = useMemo(() => {
    if (!turnBetaOn || !plan.route.maneuvers?.length) return null;
    return placeManeuvers(plan.route.maneuvers, line, Math.max(1, plan.route.distance_km));
  }, [turnBetaOn, plan, line]);

  const destination = plan.route.destination;
  const deviceZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const arrivalZone =
    destination.time_zone && destination.time_zone !== deviceZone
      ? destination.time_zone
      : null;
  const plannedKmh = Math.max(
    20,
    plan.route.distance_km / Math.max(1, plan.route.duration_min / 60)
  );
  const speedMps =
    position?.speed != null && Number.isFinite(position.speed)
      ? position.speed
      : null;
  // Without a speed from the device, time the turns by the planned average.
  const drivingMps = speedMps ?? (plannedKmh * 1000) / 3600;
  const voiceOn = useSettingsStore((state) => state.voiceGuidance);
  const setVoiceOn = useSettingsStore((state) => state.setVoiceGuidance);
  const speedAids = useSettingsStore((state) => state.speedAids);
  const setSpeedAids = useSettingsStore((state) => state.setSpeedAids);
  const packs = useOfflineStore((state) => state.packs);
  const refreshPacks = useOfflineStore((state) => state.refresh);
  useEffect(() => {
    void refreshPacks();
  }, [refreshPacks]);
  const savedPack = plan
    ? packs?.find((pack) => pack.state === "ready" && !pack.center && pack.id === checklistPlanKey(plan))
    : undefined;
  const voiceStatus = useTripVoice({
    plan,
    progress,
    position,
    speedMps: drivingMps,
    turns,
    reroute,
    notices: visibleNotices,
    locale,
  });
  const toggleVoice = () => {
    setVoiceOn(!voiceOn);
    if (voiceOn) {
      voicePlayer.silence();
      return;
    }
    voicePlayer.unlock(locale);
    void voicePlayer.say({ clips: ["start"], urgent: true }, locale);
    // Never asked about the turns yet: without them the voice says only the stops.
    if (turnChoice == null && hasManeuvers) setShowConsent(true);
  };

  const cards = buildDeck({
    turns,
    stops: plan.stops,
    alongKm: progress.alongKm,
    totalKm: plan.route.distance_km,
    destinationLabel: destination.label,
    nowMs: effectiveNow,
    plannedKmh,
    speedMps: drivingMps,
    etaAt: (km) => etaAtKm(plan, progress.alongKm, km, effectiveNow),
  });

  const kmText = (metres: number) => {
    const km = metres / 1000;
    return `${km < 10 ? km.toFixed(1) : Math.round(km)} ${m.units.km}`;
  };
  /** What is left until then; under a minute still reads as one. */
  const leftText = (ms: number) =>
    formatClockDuration(Math.max(1, (ms - effectiveNow) / 60_000), units);
  const deckFormat: DeckFormat = {
    turnDistance: (metres) =>
      metres >= 1000
        ? formatTemplate(m.trip.turnInKm, {
            distance:
              metres >= 10_000
                ? String(Math.round(metres / 1000))
                : (metres / 1000).toFixed(1),
          })
        : formatTemplate(m.trip.turnInM, {
            distance: String(
              metres <= 300
                ? Math.round(metres / 10) * 10
                : Math.round(metres / 50) * 50
            ),
          }),
    distance: kmText,
    clock: (ms: number, card: DeckCard) =>
      clock(ms, card.kind === "destination" ? arrivalZone : null),
    timeLeft: (ms) => leftText(ms),
    inTime: (ms) =>
      formatTemplate(m.trip.inTime, {
        duration: formatClockDuration((ms - effectiveNow) / 60_000, units),
      }),
    navigateUrl: (card) =>
      card.kind === "stop"
        ? navigateUrl(card.stop.coords)
        : card.kind === "destination"
          ? navigateUrl(destination)
          : null,
  };

  const offRoute =
    progress.offRouteKm != null && progress.offRouteKm > OFF_ROUTE_KM;
  const target = next?.stop.coords ?? destination;
  const offRouteKm = progress.offRouteKm ?? 0;

  const turnOffer =
    turnChoice == null && hasManeuvers && !showConsent ? (
      <div className="mt-2 rounded-2xl border border-dashed border-[var(--waze-border)] px-3 py-2 text-[var(--waze-text)]">
        <p className="text-sm font-semibold">{m.trip.turnAsk}</p>
        <div className="mt-2 grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => setShowConsent(true)}
            className="min-h-11 rounded-2xl bg-[var(--waze-accent)] px-3 text-sm font-bold text-white"
          >
            {m.trip.turnAskYes}
          </button>
          <button
            type="button"
            onClick={() => writeTurnBeta("0")}
            className="min-h-11 rounded-2xl border border-[var(--waze-border)] px-3 text-sm font-semibold"
          >
            {m.trip.turnAskLater}
          </button>
        </div>
      </div>
    ) : null;

  const savedReports = useTripReportsStore((state) => state.reports);
  // Clear of the notch when the phone lies on its side. On a wide screen the
  // speed stands beside the panel, on a phone above it.
  const frameClass =
    "pointer-events-none fixed inset-x-3 z-30 flex flex-col gap-2 tabular-nums bottom-[calc(4.75rem+env(safe-area-inset-bottom,0px))] md:inset-x-auto md:bottom-[max(0.75rem,env(safe-area-inset-bottom,0px))] md:left-[calc(0.75rem+env(safe-area-inset-left,0px))] md:flex-row-reverse md:items-end";
  const panelClass =
    "pointer-events-auto max-h-[calc(100dvh-15.5rem)] overflow-y-auto overscroll-contain rounded-3xl border border-[var(--waze-border)] bg-[var(--waze-surface)] p-3 shadow-2xl md:max-h-[calc(100dvh-6rem-env(safe-area-inset-bottom,0px))] md:w-[26rem]";

  if (arrival) {
    const report = savedReports.find((row) => row.startMs === tripStartMs) ?? null;
    const minutes = tripStartMs ? (arrival.atMs - tripStartMs) / 60_000 : 0;
    return (
      <div className={frameClass}>
      <section aria-label={m.trip.title} data-trip-dashboard className={panelClass}>
        <ArrivalCard
          kind={arrival.kind}
          destination={destination.label}
          duration={minutes >= 1 ? formatClockDuration(minutes, units) : null}
          onEnd={() => {
            const id = useTripSessionStore.getState().recorder?.data.id;
            endTrip();
            const reports = useTripReportsStore.getState();
            if (!id || !reports.reports.some((report) => report.id === id)) return;
            reports.setOpenId(id);
            router.push("/trips");
          }}
          report={report}
          onContinue={() => {
            useTripSessionStore
              .getState()
              .arrivalWatch.dismiss(position ? { lng: position.lng, lat: position.lat } : null);
            setArrival(null, effectiveNow);
          }}
          wayBack={
            savedPack ? (
              <div className="mt-2">
                <WayBackButton
                  packId={savedPack.id}
                  to={savedPack.from}
                  onReady={async () => {
                    endTrip();
                    // The page changes at once: it must not ask to go on with this trip.
                    await forgetRunning();
                  }}
                  className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl border border-[var(--waze-border)] px-3 py-1.5 text-sm font-semibold text-[var(--waze-text)] disabled:opacity-60"
                />
              </div>
            ) : null
          }
        />
      </section>
      </div>
    );
  }

  if (pause) {
    const minutes = Math.max(0, effectiveNow - pause.sinceMs) / 60_000;
    return (
      <div className={frameClass}>
        <section aria-label={m.trip.title} data-trip-dashboard className={panelClass}>
          <PauseCard
            since={formatTemplate(minutes >= 1 ? m.pause.sinceFor : m.pause.since, {
              time: clock(pause.sinceMs),
              duration: formatClockDuration(minutes, units),
            })}
            arrival={formatTemplate(m.pause.arrive, {
              time: clock(progress.arriveMs, arrivalZone),
              km: String(Math.round(progress.remainingKm)),
              unit: m.units.km,
            })}
            onGoOn={() => {
              setNowMs(Date.now());
              // Browsers allow sound only from a tap: this one.
              if (voiceOn) voicePlayer.unlock(locale);
              endPause();
            }}
            onOpenPlan={() => setPlanDetailOpen(true)}
            onEnd={endTrip}
          />
        </section>
      </div>
    );
  }

  return (
    <div className={frameClass}>
    <div className="flex flex-col gap-2">
    <TripSection
      ahead={sectionNext}
      aheadKm={sectionNext ? sectionNext.fromKm - progress.alongKm : 0}
      truck={plan.truck != null}
    />
    <div className="flex items-center justify-between gap-2 md:flex-col-reverse md:items-start">
      <TripSpeed
        plan={plan}
        alongKm={progress.alongKm}
        onRoad={progress.offRouteKm != null && !offRoute}
        position={position}
      />
      <div className="flex shrink-0 gap-2">
        <AddStopButton plan={plan} alongKm={progress.alongKm} position={position} />
        <TripReportButton position={position} />
      </div>
    </div>
    </div>
    <section
      aria-label={m.trip.title}
      data-trip-dashboard
      className={panelClass}
    >
      {visibleNotices.map((notice) => (
        <NoticeRow
          key={notice.id}
          id={notice.id}
          text={noticeText(notice)}
          onClose={closeNotice}
        />
      ))}

      {speedAids && !closedNotices.includes(LIMITS_NOTICE) ? (
        <NoticeRow id={LIMITS_NOTICE} text={m.trip.speedAidsNotice} onClose={closeNotice} />
      ) : null}

      {reroute.kind === "rerouting" ? (
        <p
          className="mb-2 flex items-center gap-2 rounded-xl bg-[var(--waze-warning-bg,#fef3c7)] px-3 py-2 text-sm font-medium text-[#7c2d12]"
          role="status"
        >
          <Loader2 className="h-4 w-4 shrink-0 animate-spin" aria-hidden />
          {m.trip.rerouting}
        </p>
      ) : reroute.kind === "done" ? (
        <p
          className="mb-2 flex items-center gap-2 rounded-xl bg-[var(--waze-surface-elevated)] px-3 py-2 text-sm font-medium text-[var(--waze-text)]"
          role="status"
        >
          <RouteIcon
            className="h-4 w-4 shrink-0 text-[var(--waze-accent-text)]"
            aria-hidden
          />
          <span className="min-w-0 truncate">
            {formatTemplate(m.trip.rerouted, { target: reroute.target })}
            {reroute.offline ? (
              <span className="block truncate text-xs font-normal">{m.offline.signsShort}</span>
            ) : null}
          </span>
        </p>
      ) : offRoute ? (
        <p
          className="mb-2 flex items-center gap-2 rounded-xl bg-[var(--waze-warning-bg,#fef3c7)] px-3 py-2 text-sm font-medium text-[#7c2d12]"
          role="alert"
        >
          <MapPinOff className="h-4 w-4 shrink-0" aria-hidden />
          <span className="min-w-0">
            {formatTemplate(m.trip.offRoute, {
              km:
                offRouteKm < 10
                  ? offRouteKm.toFixed(1)
                  : String(Math.round(offRouteKm)),
              unit: m.units.km,
            })}
            {reroute.kind === "failed" ? ` · ${m.trip.rerouteFailed}` : ""}
          </span>
        </p>
      ) : null}

      {addedOpen && addUndo ? (
        <div
          className="mb-2 flex items-center gap-2 rounded-xl bg-[var(--waze-surface-elevated)] px-3 py-0.5 text-sm text-[var(--waze-text)]"
          role="status"
          data-add-undo
        >
          <p className="min-w-0 flex-1 truncate">
            {formatTemplate(m.addStop.done, {
              place: plan.stops.find((stop) => stop.id === addUndo.stopId)?.title ?? "",
              km: String(Math.max(0, Math.round(addUndo.extraKm))),
              unit: m.units.km,
            })}
          </p>
          <button
            type="button"
            onClick={() => skipStop(addUndo.stopId)}
            className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-full px-2 text-sm font-semibold text-[var(--waze-accent-text)]"
          >
            <Undo2 className="h-4 w-4" aria-hidden />
            {m.addStop.undo}
          </button>
        </div>
      ) : null}

      {undoStop ? (
        <div
          className="mb-2 flex items-center gap-2 rounded-xl bg-[var(--waze-surface-elevated)] px-3 py-0.5 text-sm text-[var(--waze-text)]"
          role="status"
          data-skip-undo
        >
          <p className="min-w-0 flex-1 truncate">
            {formatTemplate(m.skipStop.done, { title: undoStop.place_name ?? undoStop.title })}
          </p>
          <button
            type="button"
            onClick={() => {
              restoreStop(undoStop.id);
              setUndoClosed(skipRevision + 1);
            }}
            className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-full px-2 text-sm font-semibold text-[var(--waze-accent-text)]"
          >
            <Undo2 className="h-4 w-4" aria-hidden />
            {m.skipStop.restore}
          </button>
        </div>
      ) : null}

      {!following && position ? (
        <div className="mb-2 flex items-center gap-2 rounded-xl bg-[var(--waze-surface-elevated)] px-3 py-0.5 text-sm text-[var(--waze-text-secondary)]">
          <p className="min-w-0 flex-1 truncate">{m.trip.followPaused}</p>
          <button
            type="button"
            onClick={() => setTripFollow(true)}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-full px-2 text-sm font-semibold text-[var(--waze-accent-text)]"
          >
            <Crosshair className="h-4 w-4" aria-hidden />
            {m.trip.followResume}
          </button>
        </div>
      ) : null}

      <TripDeck
        plan={plan}
        alongKm={progress.alongKm}
        cards={cards}
        format={deckFormat}
        onOpenPlan={() => setPlanDetailOpen(true)}
      />
      {turnOffer}

      {showConsent ? (
        <div
          className="mt-3 rounded-2xl border border-[var(--waze-border)] px-3 py-3 text-[var(--waze-text)]"
          role="dialog"
          aria-label={m.trip.turnConsentTitle}
        >
          <p className="text-base font-bold">{m.trip.turnConsentTitle}</p>
          <p className="mt-1 text-sm leading-snug">{m.trip.turnConsentBody}</p>
          <div className="mt-2 grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => {
                writeTurnBeta("1");
                setShowConsent(false);
              }}
              className="min-h-12 rounded-2xl bg-[var(--waze-accent)] px-3 text-sm font-bold text-white"
            >
              {m.trip.turnAccept}
            </button>
            <button
              type="button"
              onClick={() => {
                writeTurnBeta("0");
                setShowConsent(false);
              }}
              className="min-h-12 rounded-2xl border border-[var(--waze-border)] px-3 text-sm font-semibold"
            >
              {m.trip.turnDecline}
            </button>
          </div>
        </div>
      ) : null}

      {plan.truck ? <TruckHandoffNote className="mt-2" /> : null}

      {/* What is left, how far, and when: read at a glance, so on a line of its own. */}
      <p
        data-trip-left
        className="mt-2 flex items-baseline justify-between gap-2 px-1 text-base font-semibold text-[var(--waze-text)]"
        aria-label={formatTemplate(m.trip.remaining, {
          km: String(Math.round(progress.remainingKm)),
          unit: m.units.km,
          left: leftText(progress.arriveMs),
          time: clock(progress.arriveMs, arrivalZone),
        })}
      >
        <span className="text-lg font-bold">{leftText(progress.arriveMs)}</span>
        <span>
          {Math.round(progress.remainingKm)} {m.units.km}
        </span>
        <span className="inline-flex items-center gap-1">
          <Flag className="h-4 w-4 shrink-0" aria-hidden />
          {clock(progress.arriveMs, arrivalZone)}
        </span>
      </p>

      <div className="mt-1 flex items-center gap-2">
        <div className="min-w-0 flex-1">
          <p
            className="truncate text-xs text-[var(--waze-text-muted)]"
            role="status"
          >
            {gpsFailed
              ? m.trip.gpsOff
              : voiceOn && voiceStatus === "blocked"
                ? m.voice.blocked
                : voiceOn && voiceStatus === "failed"
                  ? m.voice.failed
              : position
                ? awake
                  ? m.trip.keepAwake
                  : m.trip.following
                : m.trip.waitingGps}
          </p>
        </div>
        <button
          type="button"
          data-tap="trip-pause"
          onClick={() => {
            voicePlayer.silence();
            setNowMs(Date.now());
            useTripSessionStore.getState().startPause({
              sinceMs: Date.now(),
              km: position ? progress.alongKm : null,
              road: roadOf(plan),
            });
          }}
          aria-label={m.pause.button}
          title={m.pause.button}
          className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl border border-[var(--waze-border)] text-[var(--waze-text)]"
        >
          <Pause className="h-5 w-5" aria-hidden />
        </button>
        <button
          type="button"
          data-tap="trip-voice"
          onClick={toggleVoice}
          aria-pressed={voiceOn}
          aria-label={voiceOn ? m.voice.off : m.voice.on}
          className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl border border-[var(--waze-border)] text-[var(--waze-text)]"
        >
          {voiceOn ? (
            <Volume2 className="h-5 w-5" aria-hidden />
          ) : (
            <VolumeX className="h-5 w-5 text-[var(--waze-text-muted)]" aria-hidden />
          )}
        </button>
        <a
          href={navigateUrl(target)}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={next ? m.trip.navigateStop : m.trip.navigateDestination}
          className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-2xl bg-[var(--waze-accent)] px-3 text-sm font-bold text-white"
        >
          <Navigation className="h-4 w-4" aria-hidden />
          {/* On the narrowest phones the icon alone leaves room for the arrival. */}
          <span className="max-[429px]:sr-only">{m.trip.navigateShort}</span>
        </a>
        <button
          type="button"
          onClick={() => setCompact((value) => !value)}
          aria-expanded={!compact}
          aria-label={compact ? m.trip.panelMore : m.trip.panelLess}
          className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl border border-[var(--waze-border)] text-[var(--waze-text)]"
        >
          {compact ? (
            <ChevronUp className="h-5 w-5" aria-hidden />
          ) : (
            <ChevronDown className="h-5 w-5" aria-hidden />
          )}
        </button>
      </div>

      {compact ? null : (
        <>
          <div className="mt-3 grid grid-cols-2 gap-2 text-[var(--waze-text)]">
            <div className="rounded-2xl bg-[var(--waze-surface-elevated)] px-3 py-2">
              <p className="text-3xl font-bold leading-none">
                {Math.round(next ? next.distanceKm : progress.remainingKm)}
                <span className="ml-1 text-base font-semibold">
                  {m.units.km}
                </span>
              </p>
              <p className="mt-1 truncate text-sm text-[var(--waze-text-secondary)]">
                {next ? next.stop.title : m.trip.distance}
              </p>
            </div>
            <div className="rounded-2xl bg-[var(--waze-surface-elevated)] px-3 py-2">
              <p className="text-3xl font-bold leading-none">
                {clock(
                  next ? next.etaMs : progress.arriveMs,
                  next ? null : arrivalZone
                )}
              </p>
              <p className="mt-1 text-sm text-[var(--waze-text-secondary)]">
                {formatTemplate(m.trip.inTime, {
                  duration: formatClockDuration(
                    ((next ? next.etaMs : progress.arriveMs) - effectiveNow) /
                      60_000,
                    units
                  ),
                })}
              </p>
            </div>
          </div>

          <p className="mt-3 text-base text-[var(--waze-text)]">
            {formatTemplate(m.trip.remaining, {
              km: String(Math.round(progress.remainingKm)),
              unit: m.units.km,
              left: leftText(progress.arriveMs),
              time: clock(progress.arriveMs, arrivalZone),
            })}
            {arrivalZone ? ` (${timeZoneLabel(arrivalZone, locale)})` : ""}
          </p>

          {pushState === "on" && (
            <p
              className="mt-3 text-sm text-[var(--waze-text-secondary)]"
              role="status"
            >
              {m.trip.pushActive}
            </p>
          )}
          {pushState === "unsupported" && (
            <p
              className="mt-3 text-sm text-[var(--waze-text-secondary)]"
              role="status"
            >
              {m.trip.pushUnsupported}
            </p>
          )}
          {pushState === "failed" && (
            <p className="mt-3 text-sm text-[var(--waze-danger)]" role="alert">
              {m.trip.pushFailed}
              {pushFailure ? ` ${pushFailureHint(pushFailure, m.trip)}` : ""}
            </p>
          )}

          <div className="mt-3 grid grid-cols-2 gap-2">
            {hasManeuvers && !showConsent ? (
              <button
                type="button"
                onClick={() =>
                  turnBetaOn ? writeTurnBeta("0") : setShowConsent(true)
                }
                className="inline-flex min-h-12 items-center justify-center rounded-2xl border border-[var(--waze-border)] px-3 text-sm font-semibold text-[var(--waze-text)]"
              >
                {turnBetaOn ? m.trip.turnOff : m.trip.turnBeta}
              </button>
            ) : null}
            {pushState !== "on" && notifyPermission !== "none" && (
              <button
                type="button"
                onClick={() => void turnPushOn()}
                className="inline-flex min-h-12 items-center justify-center gap-2 rounded-2xl border border-[var(--waze-border)] px-3 text-sm font-semibold text-[var(--waze-text)]"
              >
                <Bell className="h-4 w-4" aria-hidden />
                {m.trip.pushOn}
              </button>
            )}
            <Link
              href="/fuel?route=1"
              className="inline-flex min-h-14 items-center justify-center gap-2 rounded-2xl border border-[var(--waze-border)] bg-[var(--waze-surface-elevated)] px-3 text-base font-semibold text-[var(--waze-text)]"
            >
              <Fuel className="h-5 w-5" aria-hidden />
              {m.trip.fuelNearby}
            </Link>
            <a
              href={wazeNavigateUrl(target)}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-14 items-center justify-center rounded-2xl border border-[var(--waze-border)] bg-[var(--waze-surface-elevated)] px-3 text-base font-semibold text-[var(--waze-text)]"
            >
              Waze
            </a>
            <button
              type="button"
              aria-pressed={speedAids}
              onClick={() => setSpeedAids(!speedAids)}
              className="inline-flex min-h-14 items-center justify-center rounded-2xl border border-[var(--waze-border)] px-3 text-sm font-semibold text-[var(--waze-text)]"
            >
              {speedAids ? m.trip.speedAidsOff : m.trip.speedAidsOn}
            </button>
            <button
              type="button"
              onClick={() => setPlanDetailOpen(true)}
              className="inline-flex min-h-14 items-center justify-center rounded-2xl border border-[var(--waze-border)] bg-[var(--waze-surface-elevated)] px-3 text-base font-semibold text-[var(--waze-text)]"
            >
              {m.trip.openPlan}
            </button>
            <button
              type="button"
              onClick={endTrip}
              className="inline-flex min-h-14 items-center justify-center rounded-2xl border border-[var(--waze-danger)] px-3 text-base font-semibold text-[var(--waze-danger)]"
            >
              {m.trip.end}
            </button>
          </div>
        </>
      )}
    </section>
    </div>
  );
}
