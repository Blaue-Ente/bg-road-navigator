"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useLocale } from "@/components/i18n/LocaleProvider";
import type { TripPlannerResult } from "@/lib/planner/types";
import { useSettingsStore } from "@/lib/stores/settings.store";
import { useTripSessionStore } from "@/lib/stores/trip-session.store";
import { OFF_ROUTE_KM, type TripProgress } from "@/lib/trip/progress";
import { sectionAhead, sectionOnNewRoad, sectionsOnRoad, type RoadSection, type SpeedSection } from "@/lib/trip/section-control";
import { loadSections } from "@/lib/trip/speed-sections";
import { signalClip } from "@/lib/voice/signal";

const NONE: SpeedSection[] = [];

/**
 * Measures the driver's average between the two cameras of every controlled
 * section on the road. Returns the section about to begin, if any; what is
 * measured is in the session store (it goes on while the plan is open).
 */
export function useSectionControl(input: {
  plan: TripPlannerResult;
  progress: TripProgress;
  position: { at?: number } | null;
}): RoadSection | null {
  const { plan, progress, position } = input;
  const locale = useLocale();
  const on = useSettingsStore((state) => state.speedAids);
  const [loaded, setAll] = useState<SpeedSection[]>([]);
  const all = on ? loaded : NONE;
  useEffect(() => {
    if (!on) return;
    let live = true;
    void loadSections().then((rows) => {
      if (live) setAll(rows);
    });
    return () => {
      live = false;
    };
  }, [on]);

  const line = plan.route.geometry.coordinates as unknown as Array<[number, number]>;
  const roadKm = Math.max(1, plan.route.distance_km);
  const sections = useMemo(() => sectionsOnRoad(line, roadKm, all), [line, roadKm, all]);
  const onRoad = progress.offRouteKm != null && progress.offRouteKm <= OFF_ROUTE_KM;

  useEffect(() => {
    if (!position?.at) return;
    const session = useTripSessionStore.getState();
    if (!on) {
      session.sectionMeter.clear();
      session.setSection(null, null);
      return;
    }
    const done = session.sectionMeter.observe(
      {
        alongKm: progress.alongKm,
        onRoad,
        atMs: position.at,
        road: `${plan.generated_at}|${plan.route.reroute_count ?? 0}`,
      },
      sections,
      (section) => sectionOnNewRoad(section, line, roadKm)
    );
    session.setSection(session.sectionMeter.now, done);
    // Once per position; the road and the progress belong to it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [position, sections, on]);

  const ahead = onRoad ? sectionAhead(sections, progress.alongKm) : null;
  const inside = useTripSessionStore((state) => state.section?.id ?? null);
  // Said once, before the first camera; where one section follows another the
  // driver is told already.
  const told = useRef<{ id: string | null; on: boolean }>({ id: null, on: false });
  const tell = inside ?? ahead?.id ?? null;
  useEffect(() => {
    // Between "ahead" and "inside" there is a moment with neither: the id stays.
    if (tell && !told.current.on && told.current.id !== tell) signalClip("section", locale);
    told.current = { id: tell ?? told.current.id, on: tell != null };
  }, [tell, locale]);

  return ahead;
}
