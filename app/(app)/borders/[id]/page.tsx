import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CrossingLive } from "@/components/borders/CrossingLive";
import { JsonLd } from "@/components/seo/JsonLd";
import { WazeCard } from "@/components/ui/WazeCard";
import {
  bestTimeText,
  crossingFacts,
  crossingFaq,
  rangeSentence,
  tollText,
  crossingPageIds,
  findCrossing,
} from "@/lib/borders/crossing-page";
import { formatTemplate } from "@/lib/i18n/format-template";
import { catalog } from "@/lib/i18n/locale";
import { serverLocale } from "@/lib/i18n/server-catalog";
import { breadcrumbList, crossingPlace, faqPage } from "@/lib/seo/structured-data";
import { resolveSiteUrl } from "@/lib/site/site-url";

type Params = Promise<{ id: string }>;

export const dynamicParams = false;

export function generateStaticParams() {
  return crossingPageIds().map((id) => ({ id }));
}

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { id } = await params;
  const crossing = findCrossing(id);
  if (!crossing) return {};
  const locale = await serverLocale();
  const m = catalog(locale);
  const facts = crossingFacts(crossing, locale, m);
  return {
    title: formatTemplate(m.crossing.metaTitle, { name: facts.name }),
    description: formatTemplate(m.crossing.metaDescription, {
      name: facts.name,
      countries: facts.countriesLabel,
    }),
    alternates: { canonical: `/borders/${id}` },
  };
}

export default async function CrossingPage({ params }: { params: Params }) {
  const { id } = await params;
  const crossing = findCrossing(id);
  if (!crossing) notFound();
  const locale = await serverLocale();
  const m = catalog(locale);
  const facts = crossingFacts(crossing, locale, m);
  const faq = crossingFaq(facts, m);
  const toll = tollText(facts, m);
  const site = resolveSiteUrl();
  const path = `/borders/${id}`;
  const heading = formatTemplate(m.crossing.heading, { name: facts.name });
  const hourly = crossing.typical_wait_minutes;
  const top = Math.max(...hourly, 1);

  return (
    <div className="waze-page">
      <JsonLd
        data={[
          breadcrumbList(site, [
            { name: m.crossing.breadcrumbHome, path: "/" },
            { name: m.crossing.breadcrumbBorders, path: "/borders" },
            { name: facts.name, path },
          ]),
          crossingPlace({
            site,
            path,
            name: heading,
            description: facts.notes,
            lat: facts.coords.lat,
            lng: facts.coords.lng,
          }),
          faqPage(faq),
        ]}
      />
      <article className="mx-auto max-w-2xl space-y-4">
        <nav aria-label="Breadcrumb" className="text-xs text-[var(--waze-text-muted)]">
          <ol className="flex flex-wrap items-center gap-1">
            <li>
              <Link href="/" className="hover:text-[var(--waze-text)]">
                {m.crossing.breadcrumbHome}
              </Link>
            </li>
            <li aria-hidden>›</li>
            <li>
              <Link href="/borders" className="hover:text-[var(--waze-text)]">
                {m.crossing.breadcrumbBorders}
              </Link>
            </li>
            <li aria-hidden>›</li>
            <li aria-current="page" className="text-[var(--waze-text-secondary)]">
              {facts.name}
            </li>
          </ol>
        </nav>

        <header>
          <h1 className="text-2xl font-bold tracking-tight text-[var(--waze-text)]">{heading}</h1>
          <p className="mt-1.5 text-sm text-[var(--waze-text-secondary)]">
            {formatTemplate(m.crossing.between, { countries: facts.countriesLabel })}
          </p>
          <p className="mt-3 text-[15px] leading-relaxed text-[var(--waze-text)]">{facts.notes}</p>
        </header>

        <WazeCard>
          <h2 className="mb-3 text-base font-semibold text-[var(--waze-text)]">
            {m.crossing.nowHeading}
          </h2>
          <CrossingLive crossingId={facts.id} name={facts.name} />
        </WazeCard>

        <WazeCard>
          <h2 className="text-base font-semibold text-[var(--waze-text)]">
            {m.crossing.typicalHeading}
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-[var(--waze-text)]">
            {rangeSentence(facts, m)}{" "}
            {bestTimeText(facts, m)}
          </p>
          <ol className="mt-4 grid grid-cols-[2.5rem_1fr_3.5rem] items-center gap-x-2 gap-y-1 text-xs tabular-nums">
            {hourly.map((minutes, hour) => (
              <li key={hour} className="contents">
                <span className="text-[var(--waze-text-muted)]">
                  {String(hour).padStart(2, "0")}:00
                </span>
                <span
                  aria-hidden
                  className="h-2 rounded-full bg-[var(--waze-accent)]/70"
                  style={{ width: `${Math.max(6, (minutes / top) * 100)}%` }}
                />
                <span className="text-right text-[var(--waze-text-secondary)]">
                  {minutes} {m.borders.waitMinutesSuffix}
                </span>
              </li>
            ))}
          </ol>
          <p className="mt-3 text-xs text-[var(--waze-text-muted)]">{m.crossing.estimateNote}</p>
        </WazeCard>

        {toll && (
          <WazeCard>
            <h2 className="text-base font-semibold text-[var(--waze-text)]">
              {m.crossing.tollHeading}
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-[var(--waze-text)]">{toll}</p>
          </WazeCard>
        )}

        <WazeCard>
          <h2 className="text-base font-semibold text-[var(--waze-text)]">
            {m.crossing.infoHeading}
          </h2>
          <ul className="mt-2 space-y-1.5 text-sm text-[var(--waze-text)]">
            <li>
              {facts.allDay
                ? m.crossing.hoursAllDay
                : formatTemplate(m.crossing.hours, { hours: facts.hours })}
            </li>
            {facts.documents.length > 0 && (
              <li>
                {formatTemplate(m.crossing.docs, { list: facts.documents.join(", ") })}{" "}
                {m.crossing.faqDocsOther}
              </li>
            )}
            {facts.vehicles.length > 0 && (
              <li>{formatTemplate(m.crossing.vehicles, { list: facts.vehicles.join(", ") })}</li>
            )}
          </ul>
        </WazeCard>

        {facts.alternatives.length > 0 && (
          <WazeCard>
            <h2 className="text-base font-semibold text-[var(--waze-text)]">
              {m.crossing.altHeading}
            </h2>
            <p className="mt-2 text-sm text-[var(--waze-text-secondary)]">{m.crossing.altIntro}</p>
            <ul className="mt-2 flex flex-wrap gap-2">
              {facts.alternatives.map((alt) => (
                <li key={alt.id}>
                  <Link
                    href={`/borders/${alt.id}`}
                    className="inline-flex min-h-11 items-center rounded-xl border border-[var(--waze-border)] px-4 text-sm font-medium text-[var(--waze-accent-text)] hover:bg-[var(--waze-surface-elevated)]"
                  >
                    {alt.name}
                  </Link>
                </li>
              ))}
            </ul>
          </WazeCard>
        )}

        <section aria-labelledby="crossing-faq">
          <h2
            id="crossing-faq"
            className="mb-3 text-lg font-semibold tracking-tight text-[var(--waze-text)]"
          >
            {formatTemplate(m.crossing.faqHeading, { name: facts.name })}
          </h2>
          <div className="space-y-3">
            {faq.map((item) => (
              <WazeCard key={item.question}>
                <h3 className="text-sm font-semibold text-[var(--waze-text)]">{item.question}</h3>
                <p className="mt-1.5 text-sm leading-relaxed text-[var(--waze-text-secondary)]">
                  {item.answer}
                </p>
              </WazeCard>
            ))}
          </div>
        </section>

        <div className="flex flex-wrap gap-2 pb-8">
          <Link href="/route" className="waze-btn-primary inline-flex min-h-11 items-center px-5 text-sm">
            {formatTemplate(m.crossing.planCta, { name: facts.name })}
          </Link>
          <Link
            href="/borders"
            className="inline-flex min-h-11 items-center rounded-xl border border-[var(--waze-border)] px-4 text-sm font-medium text-[var(--waze-text)] hover:bg-[var(--waze-surface-elevated)]"
          >
            {m.crossing.allCrossings}
          </Link>
        </div>
      </article>
    </div>
  );
}
