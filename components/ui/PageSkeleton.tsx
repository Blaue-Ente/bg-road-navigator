"use client";

import { useMessages } from "@/components/i18n/LocaleProvider";
import { PageHeader } from "@/components/ui/PageHeader";

/**
 * Loading placeholder. With a title the page heading is real text (one h1 in
 * the first HTML, so search engines see what the page is while it loads).
 */
export function PageSkeleton({
  label,
  title,
  subtitle,
}: {
  label?: string;
  title?: string;
  subtitle?: string;
}) {
  const m = useMessages();
  const aria = label ?? m.ui.defaultLoading;
  return (
    <div
      className="waze-page"
      role="status"
      aria-live="polite"
      aria-label={aria}
    >
      <div className="mx-auto max-w-2xl space-y-3">
        {title ? (
          <PageHeader title={title} subtitle={subtitle} />
        ) : (
          <>
            <div className="h-8 w-2/3 animate-pulse rounded-xl bg-[var(--waze-surface-elevated)]" />
            <div className="h-4 w-1/2 animate-pulse rounded-xl bg-[var(--waze-surface)]" />
          </>
        )}
        <div className="h-32 animate-pulse rounded-2xl bg-[var(--waze-surface)]" />
        <div className="h-32 animate-pulse rounded-2xl bg-[var(--waze-surface)]" />
      </div>
    </div>
  );
}

export function ErrorState({
  message,
  onRetry,
}: {
  message: string;
  onRetry?: () => void;
}) {
  const m = useMessages();
  return (
    <div className="waze-page text-center">
      <p className="text-sm text-[var(--waze-danger)]">{message}</p>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="waze-btn-secondary mt-3 px-4 py-2 text-sm"
        >
          {m.misc.retry}
        </button>
      )}
    </div>
  );
}