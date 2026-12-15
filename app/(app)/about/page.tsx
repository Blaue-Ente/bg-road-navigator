import type { Metadata } from "next";
import Link from "next/link";
import { BrandMark } from "@/components/brand/BrandMark";
import { JsonLd } from "@/components/seo/JsonLd";
import { WazeCard } from "@/components/ui/WazeCard";
import { crossingFacts, crossingPageIds, findCrossing } from "@/lib/borders/crossing-page";
import { formatTemplate } from "@/lib/i18n/format-template";
import { catalog } from "@/lib/i18n/locale";
import { serverLocale } from "@/lib/i18n/server-catalog";
import { operatorDetails } from "@/lib/legal/operator";
import { aboutFaq } from "@/lib/seo/about-faq";
import { breadcrumbList, faqPage } from "@/lib/seo/structured-data";
import { metadataFor } from "@/lib/site/page-meta.server";
import { resolveSiteUrl } from "@/lib/site/site-url";

export function generateMetadata(): Promise<Metadata> {
  return metadataFor("about");
}

/**
 * Plain text about the app, for people and for answer engines: what it is,
 * what it does, common questions (FAQPage), and links to every crossing page.
 */
export default async function AboutPage() {
  const locale = await serverLocale();
  const m = catalog(locale);
  const faq = aboutFaq(m);
  const site = resolveSiteUrl();
  const email = operatorDetails().email;
  const features = [
    { text: m.about.featureBorders, href: "/borders", label: m.nav.borders },
    { text: m.about.featurePlan, href: "/route", label: m.nav.route },
    { text: m.about.featureVignettes, href: "/vignettes", label: m.nav.vignettes },
    { text: m.about.featureFuel, href: "/fuel", label: m.nav.fuel },
    { text: m.about.featureCommunity, href: "/community", label: m.nav.community },
  ];
  const crossings = crossingPageIds()
    .map((id) => findCrossing(id)!)
    .map((c) => crossingFacts(c, locale, m));

  return (
    <div className="waze-page">
      <JsonLd
        data={[
          breadcrumbList(site, [
            { name: m.crossing.breadcrumbHome, path: "/" },
            { name: m.about.navLabel, path: "/about" },
          ]),
          faqPage(faq),
        ]}
      />
      <article className="mx-auto max-w-2xl space-y-4 pb-8">
        <header>
          <BrandMark size={44} nameClassName="text-2xl" />
          <h1 className="mt-4 text-2xl font-bold tracking-tight text-[var(--waze-text)]">
            {m.about.heading}
          </h1>
          <p className="mt-2 text-[15px] leading-relaxed text-[var(--waze-text)]">{m.about.intro}</p>
        </header>

        <WazeCard>
          <h2 className="text-base font-semibold text-[var(--waze-text)]">
            {m.about.featuresHeading}
          </h2>
          <ul className="mt-3 space-y-3 text-sm leading-relaxed text-[var(--waze-text)]">
            {features.map((f) => (
              <li key={f.href}>
                {f.text}{" "}
                <Link href={f.href} className="font-medium text-[var(--waze-accent-text)] hover:underline">
                  {f.label} →
                </Link>
              </li>
            ))}
          </ul>
        </WazeCard>

        <section aria-labelledby="about-faq">
          <h2 id="about-faq" className="mb-3 text-lg font-semibold tracking-tight text-[var(--waze-text)]">
            {m.about.faqHeading}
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

        <WazeCard>
          <h2 className="text-base font-semibold text-[var(--waze-text)]">{m.crossing.listHeading}</h2>
          <ul className="mt-3 grid grid-cols-1 gap-1 sm:grid-cols-2">
            {crossings.map((c) => (
              <li key={c.id}>
                <Link
                  href={`/borders/${c.id}`}
                  className="flex min-h-11 items-center text-sm text-[var(--waze-accent-text)] hover:underline"
                >
                  {c.name} <span className="ml-1 text-[var(--waze-text-muted)]">({c.countriesLabel})</span>
                </Link>
              </li>
            ))}
          </ul>
        </WazeCard>

        {email && (
          <p className="text-sm text-[var(--waze-text-secondary)]">
            {formatTemplate(m.about.contact, { email })}{" "}
            <Link href="/impressum" className="text-[var(--waze-accent-text)] hover:underline">
              {m.legal.impressum}
            </Link>
          </p>
        )}
      </article>
    </div>
  );
}
