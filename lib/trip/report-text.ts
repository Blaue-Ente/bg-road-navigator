import { borderDisplayName } from "@/lib/constants/border-crossings";
import { getAllEuropeanCrossings } from "@/lib/constants/european-borders";
import { countryName } from "@/lib/geo/country-name";
import { formatTemplate } from "@/lib/i18n/format-template";
import { localeTag, type Locale } from "@/lib/i18n/locale";
import type { MessageCatalog } from "@/lib/i18n/locales/bg";
import { unitsFrom } from "@/lib/i18n/units";
import { formatClockDuration } from "@/lib/planner/itinerary";
import type { TripReport } from "@/lib/trip/report";
import { sectionName } from "@/lib/trip/speed-sections";

export interface ReportText {
  /** The numbers on top. */
  facts: Array<{ label: string; value: string }>;
  sections: Array<{ heading: string; lines: string[] }>;
  notes: string[];
}

export function reportDate(ms: number, locale: Locale): string {
  return new Intl.DateTimeFormat(localeTag(locale), { day: "numeric", month: "long", year: "numeric" }).format(ms);
}

/** A report in words, the same for the page and the PDF. */
export function reportText(report: TripReport, m: MessageCatalog, locale: Locale): ReportText {
  const t = m.tripReport;
  const units = unitsFrom(m);
  const number = (value: number) => value.toLocaleString(localeTag(locale), { maximumFractionDigits: value < 100 ? 1 : 0 });
  const km = (value: number) => `${number(value)} ${m.units.km}`;
  const time = (minutes: number) => formatClockDuration(minutes, units);
  const sameDay = new Date(report.startMs).toDateString() === new Date(report.endMs).toDateString();
  const clock = (ms: number) =>
    new Intl.DateTimeFormat(localeTag(locale), {
      ...(sameDay ? {} : { day: "numeric", month: "short" }),
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    }).format(ms);
  const against = (actual: number, planned: number, show: (value: number) => string) => {
    const diff = actual - planned;
    if (show(Math.abs(diff)) === show(0)) return t.asPlanned;
    return formatTemplate(diff > 0 ? t.more : t.less, { value: show(Math.abs(diff)) });
  };

  const facts = [
    { label: t.distance, value: km(report.km) },
    { label: t.total, value: time(report.totalMin) },
    { label: t.driving, value: time(report.movingMin) },
    { label: t.standing, value: time(report.standingMin) },
    { label: t.started, value: clock(report.startMs) },
    { label: report.finished ? t.arrived : t.ended, value: clock(report.endMs) },
    ...(report.avgKmh != null
      ? [{ label: t.average, value: `${report.avgKmh} ${m.units.kmSlashH}` }]
      : []),
    {
      label: report.energy.unit === "kWh" ? t.charge : t.fuel,
      value: `≈ ${number(report.energy.amount)} ${report.energy.unit === "kWh" ? "kWh" : m.units.litre}`,
    },
  ];

  const sections: ReportText["sections"] = [];
  if (report.plan) {
    const row = (label: string, planned: string, difference: string) =>
      formatTemplate(t.planLine, { label, planned, difference });
    sections.push({
      heading: t.planHeading,
      lines: [
        row(t.distance, km(report.plan.km), against(report.km, report.plan.km, km)),
        row(t.driving, time(report.plan.driveMin), against(report.movingMin, report.plan.driveMin, time)),
        row(t.total, time(report.plan.totalMin), against(report.totalMin, report.plan.totalMin, time)),
      ],
    });
  }
  const stopLines = report.stops.map((stop) => {
    const title = stop.queue
      ? t.queue
      : (stop.name ?? t.unknownPlace);
    const place = stop.queue && stop.name ? ` (${stop.name})` : "";
    return formatTemplate(t.stopLine, {
      time: clock(stop.fromMs),
      place: `${title}${place}`,
      duration: time(stop.minutes),
      km: km(stop.km),
    });
  });
  if (report.plannedStops > 0) {
    stopLines.push(
      formatTemplate(t.plannedStops, { used: report.plannedStopsUsed, total: report.plannedStops })
    );
    if (report.missedStops.length > 0) {
      stopLines.push(formatTemplate(t.missed, { names: report.missedStops.join(", ") }));
    }
  }
  sections.push({ heading: t.stops, lines: stopLines.length ? stopLines : [t.noStops] });
  if (report.borders.length > 0) {
    const crossings = getAllEuropeanCrossings();
    sections.push({
      heading: t.borders,
      lines: report.borders.map((border) => {
        const row = crossings.find((crossing) => crossing.id === border.id);
        const name = row
          ? borderDisplayName(locale, {
              crossing_id: row.id,
              name_bg: row.name_bg,
              name_en: row.name_en,
              name_i18n: row.name_i18n,
            })
          : border.id;
        return `${name}: ${border.reliable ? "" : "≈ "}${time(border.minutes)}`;
      }),
    });
  }
  if (report.sections && report.sections.length > 0) {
    sections.push({
      heading: t.sections,
      lines: report.sections.map((row) =>
        [
          clock(row.atMs),
          ...(row.name ? [sectionName(row.name, locale)] : []),
          km(row.km),
          formatTemplate(t.sectionAverage, { speed: row.avgKmh, unit: m.units.kmSlashH }),
          ...(row.limit != null
            ? [formatTemplate(t.sectionLimit, { speed: row.limit, unit: m.units.kmSlashH })]
            : []),
        ].join(" · ")
      ),
    });
  }
  if (report.countries && report.countries.length > 0) {
    sections.push({
      heading: t.countries,
      lines: report.countries.map((row) => `${countryName(row.code, locale)}: ${km(row.km)}`),
    });
  }
  if (report.costEur != null || report.reroutes > 0) {
    sections.push({
      heading: t.other,
      lines: [
        ...(report.reroutes > 0 ? [formatTemplate(t.reroutes, { count: report.reroutes })] : []),
        ...(report.costEur != null ? [formatTemplate(t.cost, { eur: Math.round(report.costEur) })] : []),
      ],
    });
  }
  const notes = [
    ...(report.gapMin >= 2
      ? [formatTemplate(t.gap, { duration: time(report.gapMin), km: km(report.gapKm) })]
      : []),
    t.guide,
  ];
  return { facts, sections, notes };
}
