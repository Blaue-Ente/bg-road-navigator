"use client";

import { useState } from "react";
import { Loader2, Undo2 } from "lucide-react";
import { useLocale, useMessages } from "@/components/i18n/LocaleProvider";
import { formatTemplate } from "@/lib/i18n/format-template";
import { DRIVE_ID, openOfflineTrip } from "@/lib/offline/open-trip";
import { readPosition } from "@/lib/offline/position";

/** Leads back to where a saved trip began, also without a connection. */
export function WayBackButton({
  packId,
  to,
  className,
  onReady,
}: {
  packId: string;
  /** Where the trip began. */
  to: string;
  className: string;
  /** Before the page changes: the trip that has just ended is closed here. */
  onReady?: () => void | Promise<void>;
}) {
  const m = useMessages();
  const locale = useLocale();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const go = async () => {
    setBusy(true);
    setError(null);
    try {
      const part = await import("@/lib/offline/way-back");
      const problem = await part.prepareWayBack({
        id: packId,
        position: await readPosition(),
        locale,
        warning: m.offline.signs,
      });
      if (problem) {
        setError(m.wayBack[problem]);
        return;
      }
      await onReady?.();
      openOfflineTrip(DRIVE_ID);
    } catch {
      setError(m.wayBack.noRoad);
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <button type="button" data-way-back disabled={busy} onClick={() => void go()} className={className}>
        {busy ? (
          <Loader2 className="h-4 w-4 shrink-0 animate-spin" aria-hidden />
        ) : (
          <Undo2 className="h-4 w-4 shrink-0" aria-hidden />
        )}
        <span className="min-w-0 truncate">
          {busy ? m.offline.finding : formatTemplate(m.wayBack.button, { to })}
        </span>
      </button>
      {error ? (
        <p className="w-full text-sm text-[var(--waze-danger)]" role="alert">
          {error}
        </p>
      ) : null}
    </>
  );
}
