"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { useLocale } from "@/components/i18n/LocaleProvider";
import { hasOfflineMap } from "@/lib/offline/flag";

/** Long enough for the first screen to be done with the connection. */
const START_DELAY_MS = 8_000;

/**
 * Opens a trip chosen on the offline page, and after an app update keeps the
 * new pages on the device, so the saved trips still open without a connection.
 */
export function OfflineKeeper() {
  const locale = useLocale();
  const onMap = usePathname() === "/";

  useEffect(() => {
    if (onMap) void import("@/lib/offline/open-trip").then((part) => part.takeOfflineTrip());
  }, [onMap]);

  useEffect(() => {
    if (!hasOfflineMap()) return;
    const timer = window.setTimeout(() => {
      if (navigator.onLine) void import("@/lib/offline/shell").then((part) => part.keepAppOffline(locale));
    }, START_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [locale]);

  return null;
}
