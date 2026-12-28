"use client";

import { useEffect } from "react";
import Image from "next/image";
import Link from "next/link";
import { useRouteStore } from "@/lib/stores/route.store";
import { unitsFrom } from "@/lib/i18n/units";
import { formatDuration } from "@/lib/utils/route-planner";
import { PinDropButton } from "@/components/community/PinDropButton";
import { PinComposer } from "@/components/community/PinComposer";
import { MenuIcon } from "@/components/icons/NavIcons";
import { LocaleSwitcher } from "@/components/i18n/LocaleSwitcher";
import { LocaleOffer } from "@/components/i18n/LocaleOffer";
import { useMessages } from "@/components/i18n/LocaleProvider";
import { useMenu } from "@/components/layout/MenuContext";
import { hydrateRouteTripIntoStore } from "@/lib/stores/hydrate-route-trip";
import { useCommunityStore } from "@/lib/stores/community.store";
import { useSettingsStore } from "@/lib/stores/settings.store";

export default function MapPage() {
  const m = useMessages();
  const units = unitsFrom(m);
  const activeRoute = useRouteStore((s) => s.activeRoute);
  const isDropMode = useCommunityStore((s) => s.isDropMode);
  const dropCoords = useCommunityStore((s) => s.dropCoords);
  const segmentPending = useCommunityStore((s) => s.segmentPending);
  const { open, openMenu } = useMenu();
  const overlaysHidden = useSettingsStore((s) => s.mapOverlaysHidden);

  useEffect(() => {
    hydrateRouteTripIntoStore();
  }, []);

  return (
    <>
      <h1 className="sr-only">{m.seo.homeHeading}</h1>
      <div
        hidden={overlaysHidden && !segmentPending && !isDropMode}
        className="pointer-events-none absolute top-0 left-0 z-30 w-full px-3 md:w-[420px]"
        style={{
          paddingTop: "calc(0.75rem + env(safe-area-inset-top, 0px))",
          paddingLeft: "calc(0.75rem + env(safe-area-inset-left, 0px))",
        }}
      >
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={openMenu}
            className="pointer-events-auto flex h-12 w-12 shrink-0 items-center justify-center rounded-full border border-[var(--waze-border)] bg-[var(--waze-surface)] text-[var(--waze-text)] shadow-sm"
            aria-label={m.nav.openMenu}
            aria-expanded={open}
            aria-controls="app-menu"
          >
            <MenuIcon size={20} />
          </button>

          {/* The compact pill leaves the search room for its text (the full
              select squeezed it to one letter on wide screens). */}
          <div className="pointer-events-auto hidden shrink-0 sm:block">
            <LocaleSwitcher compact className="h-12 bg-[var(--waze-surface)] shadow-sm" />
          </div>

          <Link
            href="/route"
            className="pointer-events-auto relative block h-12 min-w-0 flex-1 rounded-full border border-[var(--waze-border)] bg-[var(--waze-surface)] shadow-sm sm:min-w-0"
          >
            <Image
              src="/icons/icon-192x192.png"
              unoptimized
              alt=""
              width={28}
              height={28}
              className="absolute top-2.5 left-2.5 rounded-[28%]"
              style={{ width: 28, height: 28 }}
            />
            <p className="m-0 h-12 truncate pr-[5.5rem] pl-11 text-base font-medium leading-[48px] text-[var(--waze-text)]">
              {activeRoute
                ? `${activeRoute.origin.label} → ${activeRoute.destination.label}`
                : m.home.whereTo}
            </p>
            <span className="waze-btn-primary absolute top-1.5 right-1 inline-flex h-9 items-center px-3.5 text-sm">
              {activeRoute ? m.home.change : m.home.start}
            </span>
          </Link>
        </div>

        <LocaleOffer placement="map" />

        {activeRoute && (
          <p className="pointer-events-none mt-2 ml-14 w-fit max-w-[calc(100%-3.5rem)] truncate rounded-full bg-[var(--waze-surface)] px-3 py-1 text-xs text-[var(--waze-text-secondary)] shadow-sm">
            {activeRoute.distance_km} {m.units.km} ·{" "}
            {formatDuration(activeRoute.duration_min, units)}
          </p>
        )}

        {segmentPending && (
          <div className="pointer-events-none mt-3 rounded-full bg-[var(--waze-accent)] px-4 py-2 text-center text-sm font-semibold text-white shadow-sm">
            {m.community.badRoadEndPrompt}
          </div>
        )}

        {isDropMode && !dropCoords && (
          <div className="pointer-events-none mt-3 rounded-full bg-[var(--waze-accent)] px-4 py-2 text-center text-sm font-semibold text-white shadow-sm">
            {m.home.dropPin}
          </div>
        )}
      </div>

      {overlaysHidden && !isDropMode ? null : <PinDropButton mode="map" />}
      <PinComposer requireMapTap />
    </>
  );
}