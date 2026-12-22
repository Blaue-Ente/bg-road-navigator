"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { ChevronDown, FileDown, Trash2 } from "lucide-react";
import { useLocale, useMessages } from "@/components/i18n/LocaleProvider";
import { PageHeader } from "@/components/ui/PageHeader";
import { WazeCard } from "@/components/ui/WazeCard";
import { unitsFrom } from "@/lib/i18n/units";
import { makeTripPdf, pdfFilename, savePdfFile } from "@/lib/pdf/make-trip-pdf";
import { formatClockDuration } from "@/lib/planner/itinerary";
import { useTripReportsStore } from "@/lib/stores/trip-reports.store";
import type { TripReport } from "@/lib/trip/report";
import { reportDate, reportText } from "@/lib/trip/report-text";
import { completeReport } from "@/lib/trip/save-report";

const never = () => () => undefined;

function ReportBody({ report }: { report: TripReport }) {
  const m = useMessages();
  const locale = useLocale();
  const remove = useTripReportsStore((state) => state.remove);
  const [failed, setFailed] = useState(false);
  const text = reportText(report, m, locale);

  useEffect(() => {
    void completeReport(report.id, locale);
  }, [report.id, locale]);

  const download = async () => {
    setFailed(false);
    try {
      const bytes = await makeTripPdf({
        title: m.tripReport.pdfTitle,
        subtitle: `${report.origin} → ${report.destination} · ${reportDate(report.startMs, locale)}`,
        intro: text.facts.map((fact) => `${fact.label}: ${fact.value}`).join("\n"),
        sections: text.sections.map(({ heading, lines }) => ({ heading, text: lines.join("\n") })),
        overnight: [],
        closing: "",
        footnote: text.notes.join(" "),
        checklistTitle: "",
        checklistHint: "",
        checklist: [],
      });
      savePdfFile(bytes, pdfFilename(report.destination, new Date(report.startMs).toISOString()));
    } catch {
      setFailed(true);
    }
  };

  return (
    <div className="mt-3 border-t border-[var(--waze-border)] pt-3" data-trip-report={report.id}>
      <dl className="grid grid-cols-2 gap-2 tabular-nums">
        {text.facts.map((fact) => (
          <div key={fact.label} className="min-w-0 rounded-xl bg-[var(--waze-surface-elevated)] px-3 py-2">
            <dt className="text-xs text-[var(--waze-text-secondary)]">{fact.label}</dt>
            <dd className="mt-0.5 text-base font-bold text-[var(--waze-text)]">{fact.value}</dd>
          </div>
        ))}
      </dl>
      {text.sections.map((section) => (
        <section key={section.heading} className="mt-4">
          <h3 className="text-sm font-semibold text-[var(--waze-accent-text)]">{section.heading}</h3>
          <ul className="mt-1 space-y-1 text-sm leading-snug text-[var(--waze-text)] tabular-nums">
            {section.lines.map((line, index) => (
              <li key={index} className="break-words">
                {line}
              </li>
            ))}
          </ul>
        </section>
      ))}
      {text.notes.map((note) => (
        <p key={note} className="mt-3 text-xs leading-relaxed text-[var(--waze-text-secondary)]">
          {note}
        </p>
      ))}
      <div className="mt-4 grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={() => void download()}
          className="inline-flex min-h-12 items-center justify-center gap-2 rounded-2xl bg-[var(--waze-accent)] px-3 text-sm font-bold text-white"
        >
          <FileDown className="h-4 w-4 shrink-0" aria-hidden />
          {m.tripReport.pdf}
        </button>
        <button
          type="button"
          onClick={() => {
            if (window.confirm(m.tripReport.deleteConfirm)) remove(report.id);
          }}
          className="inline-flex min-h-12 items-center justify-center gap-2 rounded-2xl border border-[var(--waze-border)] px-3 text-sm font-semibold text-[var(--waze-danger)]"
        >
          <Trash2 className="h-4 w-4 shrink-0" aria-hidden />
          {m.tripReport.delete}
        </button>
      </div>
      {failed ? (
        <p className="mt-2 text-sm text-[var(--waze-danger)]" role="alert">
          {m.tripReport.pdfFailed}
        </p>
      ) : null}
    </div>
  );
}

/** Reports of the trips driven with this device, newest first. */
export function TripReportsPageClient() {
  const m = useMessages();
  const locale = useLocale();
  const units = unitsFrom(m);
  // The reports are in this browser only, so the server renders none.
  const ready = useSyncExternalStore(never, () => true, () => false);
  const reports = useTripReportsStore((state) => state.reports);
  const [openId, setOpenId] = useState<string | null>(() => useTripReportsStore.getState().openId);

  useEffect(() => () => useTripReportsStore.getState().setOpenId(null), []);

  return (
    <div className="waze-page">
      <div className="mx-auto max-w-2xl space-y-4">
        <PageHeader title={m.tripReport.title} subtitle={m.tripReport.subtitle} />
        {!ready ? null : reports.length === 0 ? (
          <WazeCard>
            <p className="text-sm text-[var(--waze-text-secondary)]">{m.tripReport.empty}</p>
          </WazeCard>
        ) : (
          reports.map((report) => {
            const open = openId === report.id;
            return (
              <WazeCard key={report.id}>
                <button
                  type="button"
                  aria-expanded={open}
                  onClick={() => setOpenId(open ? null : report.id)}
                  className="flex min-h-11 w-full items-start gap-3 text-left"
                >
                  <span className="min-w-0 flex-1">
                    <span className="block break-words text-base font-bold text-[var(--waze-text)]">
                      {report.origin} → {report.destination}
                    </span>
                    <span className="mt-0.5 block text-sm text-[var(--waze-text-secondary)] tabular-nums">
                      {reportDate(report.startMs, locale)} · {Math.round(report.km)} {m.units.km} ·{" "}
                      {formatClockDuration(report.totalMin, units)}
                    </span>
                    {report.finished ? null : (
                      <span className="mt-1 block text-xs font-medium text-[var(--waze-text-secondary)]">
                        {m.tripReport.unfinished}
                      </span>
                    )}
                  </span>
                  <ChevronDown
                    className={`mt-1 h-5 w-5 shrink-0 transition-transform ${open ? "rotate-180" : ""}`}
                    aria-hidden
                  />
                </button>
                {open ? <ReportBody report={report} /> : null}
              </WazeCard>
            );
          })
        )}
      </div>
    </div>
  );
}
