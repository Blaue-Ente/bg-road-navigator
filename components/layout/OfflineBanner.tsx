"use client";

import { useMessages } from "@/components/i18n/LocaleProvider";

import { useSyncExternalStore } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { hasOfflineMap } from "@/lib/offline/flag";
import { useRouteStore } from "@/lib/stores/route.store";

function subscribe(onChange: () => void) {
  window.addEventListener("online", onChange);
  window.addEventListener("offline", onChange);
  return () => {
    window.removeEventListener("online", onChange);
    window.removeEventListener("offline", onChange);
  };
}

export function OfflineBanner() {
  const m = useMessages();
  const pathname = usePathname();
  const planShown = useRouteStore((state) => state.planDetailOpen && !state.planMinimized);
  const isOnline = useSyncExternalStore(
    subscribe,
    () => navigator.onLine,
    () => true
  );

  if (isOnline) return null;

  const onMap = pathname === "/";
  // With a saved trip that is where to go;
  const saved = hasOfflineMap();
  // The guide works without a connection and says so itself.
  if (pathname === "/guide") return null;
  if (saved && (pathname === "/offline" || planShown)) return null;

  return (
    <div
      className={`fixed left-3 z-50 bg-amber-500/95 px-4 text-center text-sm font-medium text-amber-950 shadow-lg ${
        // On the map a short pill, clear of the buttons on the right.
        saved && onMap ? "max-w-[calc(100vw-5.5rem)] rounded-full py-2" : "right-3 rounded-2xl py-2.5"
      }`}
      style={{
        top: onMap
          ? "calc(4.25rem + env(safe-area-inset-top, 0px))"
          : "calc(0.75rem + env(safe-area-inset-top, 0px))",
      }}
    >
      {saved ? m.offline.banner : m.layout.offlineBody}
      <Link
        href={saved ? "/offline" : "/emergency"}
        className="ml-2 underline font-semibold"
      >
        {saved ? m.offline.title : m.layout.offlineLink}
      </Link>
    </div>
  );
}
