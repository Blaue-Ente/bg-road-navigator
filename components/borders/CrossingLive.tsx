"use client";

import { useLocale, useMessages } from "@/components/i18n/LocaleProvider";
import { BorderStatsChart } from "@/components/borders/BorderStatsChart";
import { BorderWaitBadge } from "@/components/borders/BorderWaitBadge";
import { BorderWebcam } from "@/components/borders/BorderWebcam";
import { formatTemplate } from "@/lib/i18n/format-template";
import { useBorderStatus } from "@/lib/hooks/useBorderStatus";
import { formatZonedDateTimeLabel } from "@/lib/planner/border-wait-view";

/**
 * The live part of a crossing's page. It loads in the browser only, so the
 * provider's live values (Nakordoni) are never in the server HTML that search
 * and answer engines read; the page around it is built from our own table.
 */
export function CrossingLive({ crossingId, name }: { crossingId: string; name: string }) {
  const m = useMessages();
  const locale = useLocale();
  const { data, isLoading } = useBorderStatus({ region: "bulgaria" });
  const border = data?.find((b) => b.crossing_id === crossingId);

  if (isLoading) {
    return <p className="text-sm text-[var(--waze-text-secondary)]">{m.crossing.nowLoading}</p>;
  }
  if (!border) {
    return <p className="text-sm text-[var(--waze-text-secondary)]">{m.crossing.nowMissing}</p>;
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <BorderWaitBadge
          waitMinutes={border.wait_time_cars}
          label={m.bordersPage.msg6a2c5dc8ec}
          caption={formatTemplate(m.borders.asOf, {
            time: formatZonedDateTimeLabel(new Date(), locale, "Europe/Sofia"),
          })}
        />
        {border.data_source === "nakordoni" && (
          <span className="text-xs font-medium text-[var(--waze-ok)]">
            {m.bordersPage.msg868089045f}
          </span>
        )}
        {border.data_source === "hatarinfo" && (
          <span className="text-xs font-medium text-[var(--waze-text-secondary)]">
            {m.waitSource.hatarinfo}
          </span>
        )}
      </div>
      <BorderStatsChart
        hourlyData={border.avg_wait_by_hour}
        title={formatTemplate(m.bordersPage.borderWaitChartTitle, { name })}
      />
      <BorderWebcam crossingId={crossingId} label={name} nakordoniUrl={border.nakordoni_url} />
      <p className="text-xs text-[var(--waze-text-muted)]">
        {m.bordersPage.queueDataPrefix}{" "}
        <a
          href="https://nakordoni.eu/"
          target="_blank"
          rel="noopener noreferrer"
          className="text-[var(--waze-accent-text)]"
        >
          {m.bordersPage.msg21d3a6bde4}
        </a>
      </p>
    </div>
  );
}
