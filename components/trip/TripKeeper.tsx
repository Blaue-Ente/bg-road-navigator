"use client";

import { useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { Navigation } from "lucide-react";
import { useLocale, useMessages } from "@/components/i18n/LocaleProvider";
import { formatTemplate } from "@/lib/i18n/format-template";
import { showPlan } from "@/lib/offline/open-trip";
import { useRouteStore } from "@/lib/stores/route.store";
import { useSettingsStore } from "@/lib/stores/settings.store";
import { useTripSessionStore } from "@/lib/stores/trip-session.store";
import { endPause } from "@/components/trip/pause-trip";
import { TripRecorder } from "@/lib/trip/recorder";
import {
  forgetRunning,
  keepRunningPlan,
  markRunning,
  readRunning,
  roadKeyOf,
  runningPlan,
  type RunningTrip,
} from "@/lib/trip/running-trip";
import { readRecording, rescueRecording } from "@/lib/trip/save-report";
import { voicePlayer } from "@/lib/voice/player";

const SEEN_EVERY_MS = 30_000;
/** Set for the page load that should go straight back to the trip. */
const GO_ON_KEY = "bg-road-go-on";

/**
 * Keeps the trip under way, so it survives a closed page, a reload and "back":
 * on another page a button leads back to it, after a restart a card asks
 * whether to go on. An abandoned trip still gets its report.
 */
export function TripKeeper() {
  const m = useMessages();
  const locale = useLocale();
  const router = useRouter();
  const onMap = usePathname() === "/";
  const active = useTripSessionStore((state) => state.active);
  const pause = useTripSessionStore((state) => state.pause);
  const plan = useRouteStore((state) => state.tripPlan);
  const via = useRouteStore((state) => state.planningVia);
  const [waiting, setWaiting] = useState<RunningTrip | null>(null);

  const toMap = () => {
    // Should the way inside the app fail, the page load after it goes on by itself.
    sessionStorage.setItem(GO_ON_KEY, "1");
    if (navigator.onLine) router.push("/");
    // Moving between pages asks the server; the kept page does not.
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination
    else window.location.assign("/");
  };

  /** `asked`: the driver tapped "go on", which also ends a pause. */
  const goOn = async (trip: RunningTrip, asked: boolean) => {
    setWaiting(null);
    if (window.location.pathname !== "/" && !navigator.onLine) {
      toMap();
      return;
    }
    const kept = await runningPlan().catch(() => undefined);
    if (!kept) {
      await forgetRunning();
      rescueRecording(Date.now(), true);
      return;
    }
    // The page may still have the same road, with today's prices and waits.
    const shown = useRouteStore.getState().tripPlan;
    if (!shown || roadKeyOf(shown) !== roadKeyOf(kept.plan)) showPlan(kept, false);
    else useRouteStore.getState().setPlanDetailOpen(false);
    const recording = readRecording(trip.startedAtMs);
    useTripSessionStore.getState().resume(trip.startedAtMs, recording ? new TripRecorder(recording) : null, trip);
    if (asked && trip.pause) endPause();
    if (window.location.pathname !== "/") toMap();
  };

  useEffect(() => {
    const now = Date.now();
    if (useTripSessionStore.getState().active) return;
    const trip = readRunning(now);
    if (!trip) {
      void forgetRunning();
      rescueRecording(now);
      return;
    }
    const straight = sessionStorage.getItem(GO_ON_KEY) != null;
    sessionStorage.removeItem(GO_ON_KEY);
    queueMicrotask(() => {
      if (straight) void goOn(trip, false);
      else setWaiting(trip);
    });
    // Once per page load.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (onMap) sessionStorage.removeItem(GO_ON_KEY);
  }, [onMap]);

  const to = plan?.route.destination.label ?? "";
  useEffect(() => {
    if (!active) return;
    const mark = () => {
      const { startedAtMs, pausedMs, pause: now } = useTripSessionStore.getState();
      markRunning({ startedAtMs, seenMs: Date.now(), to, pause: now, pausedMs });
    };
    mark();
    const timer = window.setInterval(mark, SEEN_EVERY_MS);
    window.addEventListener("pagehide", mark);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("pagehide", mark);
      // Ended, not merely another destination.
      if (!useTripSessionStore.getState().active) void forgetRunning();
    };
    // A pause is written down at once, before the phone goes into a pocket.
  }, [active, to, pause]);

  useEffect(() => {
    if (active && plan) void keepRunningPlan(plan, via).catch(() => undefined);
  }, [active, plan, via]);

  // Another trip was started instead: the question is gone for good.
  if (active && waiting) setWaiting(null);

  if (active) {
    if (onMap || !plan) return null;
    return (
      <div className={frame}>
        <button
          type="button"
          data-trip-back
          onClick={() => {
            useRouteStore.getState().setPlanDetailOpen(false);
            toMap();
          }}
          className="waze-btn-primary pointer-events-auto flex min-h-12 w-full items-center justify-center gap-2 px-4 text-base font-semibold shadow-xl"
        >
          <Navigation className="h-5 w-5 shrink-0" aria-hidden />
          <span className="min-w-0 truncate">{formatTemplate(pause ? m.pause.back : m.running.back, { to })}</span>
        </button>
      </div>
    );
  }

  if (!waiting) return null;
  const title = waiting.pause ? m.pause.waiting : m.running.title;
  return (
    <div className={frame}>
      <section
        data-trip-resume
        aria-label={title}
        className="pointer-events-auto rounded-3xl border border-[var(--waze-border)] bg-[var(--waze-surface)] p-4 shadow-2xl"
      >
        <h2 className="text-base font-bold text-[var(--waze-text)]">{title}</h2>
        <p className="mt-1 break-words text-sm text-[var(--waze-text-secondary)]">
          {formatTemplate(waiting.pause ? m.pause.waitingBody : m.running.body, {
            to: waiting.to,
            time: new Date(waiting.pause?.sinceMs ?? waiting.startedAtMs).toLocaleTimeString(locale, { hour: "2-digit", minute: "2-digit" }),
          })}
        </p>
        <div className="mt-3 grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => {
              // Browsers allow sound only from a tap: this one.
              if (useSettingsStore.getState().voiceGuidance) voicePlayer.unlock(locale);
              void goOn(waiting, true);
            }}
            className="waze-btn-primary min-h-12 px-3 text-sm font-semibold"
          >
            {m.running.goOn}
          </button>
          <button
            type="button"
            onClick={() => {
              setWaiting(null);
              void forgetRunning();
              rescueRecording(Date.now(), true);
            }}
            className="waze-btn-secondary min-h-12 px-3 text-sm"
          >
            {m.running.end}
          </button>
        </div>
      </section>
    </div>
  );
}

const frame =
  "pointer-events-none fixed inset-x-3 z-40 bottom-[calc(5rem+env(safe-area-inset-bottom,0px))] md:inset-x-auto md:bottom-4 md:left-4 md:w-[21.5rem]";
