"use client";

import { Loader2 } from "lucide-react";
import { useMessages } from "@/components/i18n/LocaleProvider";
import { formatTemplate } from "@/lib/i18n/format-template";
import { useOfflineStore } from "@/lib/stores/offline.store";

/** How far the running download is, with a way to stop it. */
export function OfflineProgress({ share, label }: { share: number; label: string }) {
  const m = useMessages();
  const cancel = useOfflineStore((state) => state.cancel);
  const percent = Math.floor(share * 100);
  return (
    <>
      <p className="mt-2 flex items-center gap-2 text-sm font-medium tabular-nums text-[var(--waze-text)]" role="status">
        <Loader2 className="h-4 w-4 shrink-0 animate-spin" aria-hidden />
        {formatTemplate(m.offline.saving, { percent: String(percent) })}
      </p>
      <div
        role="progressbar"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={percent}
        className="mt-2 h-2 overflow-hidden rounded-full bg-[var(--waze-border)]"
      >
        <div className="h-full origin-left bg-[var(--waze-accent)]" style={{ transform: `scaleX(${share})` }} />
      </div>
      <p className="mt-1 text-sm text-[var(--waze-text-secondary)]">{m.offline.keepOpen}</p>
      <button type="button" onClick={cancel} className="waze-btn-secondary mt-3 min-h-11 px-4 text-sm">
        {m.offline.cancel}
      </button>
    </>
  );
}
