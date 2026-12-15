"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { useLocale, useMessages } from "@/components/i18n/LocaleProvider";
import { PageHeader } from "@/components/ui/PageHeader";
import { productName } from "@/lib/constants/brand";
import { formatTemplate } from "@/lib/i18n/format-template";
import type { AiSetup } from "@/lib/ai/provider";
import { aiLegalVars, DEFAULT_AI_SETUP } from "@/lib/legal/ai-recipients";
import type { OperatorDetails } from "@/lib/legal/operator";
import { PRIVACY, PRIVACY_UPDATED } from "@/lib/legal/privacy";
import { TERMS, TERMS_UPDATED } from "@/lib/legal/terms";
import {
  fillLegal,
  legalLanguage,
  MISSING_DETAIL,
  type LegalBlock,
} from "@/lib/legal/types";

const LINK = "font-medium text-[var(--waze-accent-text)] underline underline-offset-2";

/** Turns the contact email and the regulator's site into links. */
function linked(text: string, email: string | null): ReactNode[] {
  const parts = text.split(/(\S+@\S+\.[a-z]{2,}|www\.cpdp\.bg)/i);
  return parts.map((part, index) => {
    if (email && part.replace(/[.,;)]+$/, "") === email) {
      const tail = part.slice(email.length);
      return (
        <span key={index}>
          <a className={LINK} href={`mailto:${email}`}>
            {email}
          </a>
          {tail}
        </span>
      );
    }
    if (part.toLowerCase() === "www.cpdp.bg") {
      return (
        <a key={index} className={LINK} href="https://www.cpdp.bg" target="_blank" rel="noopener noreferrer">
          {part}
        </a>
      );
    }
    return <span key={index}>{part}</span>;
  });
}

function Block({ block, fill, email }: { block: LegalBlock; fill: (text: string) => string; email: string | null }) {
  if ("p" in block) {
    return <p className="leading-relaxed">{linked(fill(block.p), email)}</p>;
  }
  // A filled item may hold several points, one per line (the AI processors).
  const points = block.list.flatMap((item) =>
    fill(item)
      .split("\n")
      .map((text, index) => ({ key: `${item}#${index}`, text }))
  );
  return (
    <ul className="list-disc space-y-2 pl-5 leading-relaxed marker:text-[var(--waze-text-muted)]">
      {points.map((point) => (
        <li key={point.key}>{linked(point.text, email)}</li>
      ))}
    </ul>
  );
}

/**
 * The privacy policy or the terms, in Bulgarian or English (Turkish and
 * Romanian readers get English with a note). Operator details and the AI
 * services in use come from the server; a visible note says when the operator
 * details are still missing.
 */
export function LegalPageClient({
  kind,
  operator,
  ai = DEFAULT_AI_SETUP,
}: {
  kind: "privacy" | "terms";
  operator: OperatorDetails;
  ai?: AiSetup;
}) {
  const m = useMessages();
  const locale = useLocale();
  const language = legalLanguage(locale);
  const doc = kind === "privacy" ? PRIVACY[language] : TERMS[language];
  const updated = kind === "privacy" ? PRIVACY_UPDATED : TERMS_UPDATED;
  const missing = MISSING_DETAIL[language];
  const complete = Boolean(operator.name && operator.address && operator.email);
  const vars = {
    operator: operator.name ?? missing,
    address: operator.address ?? missing,
    email: operator.email ?? missing,
    product: productName(language),
    ...aiLegalVars(ai, language),
  };
  const fill = (text: string) => fillLegal(text, vars);
  const date = new Intl.DateTimeFormat(locale, { dateStyle: "long", timeZone: "UTC" }).format(
    new Date(`${updated}T00:00:00Z`)
  );
  const other = kind === "privacy" ? "/terms" : "/privacy";

  return (
    <div className="waze-page">
      <article className="mx-auto max-w-2xl">
        <PageHeader
          title={kind === "privacy" ? m.legal.privacyTitle : m.legal.termsTitle}
          subtitle={formatTemplate(m.legal.updated, { date })}
        />

        {locale !== language ? (
          <p className="mb-4 rounded-xl border border-[var(--waze-border)] bg-[var(--waze-surface-elevated)] px-3 py-2 text-sm text-[var(--waze-text-secondary)]">
            {m.legal.englishOnly}
          </p>
        ) : null}

        {!complete ? (
          <p
            role="note"
            className="mb-4 rounded-xl border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-sm text-[var(--waze-text)]"
          >
            {m.legal.operatorMissing}
          </p>
        ) : null}

        <div className="waze-panel space-y-6 p-5 text-[15px] text-[var(--waze-text)] sm:p-6">
          <p className="leading-relaxed text-[var(--waze-text-secondary)]">{fill(doc.intro)}</p>
          {doc.sections.map((section) => (
            <section key={section.heading} className="space-y-3">
              <h2 className="text-lg font-semibold tracking-tight">{section.heading}</h2>
              {section.blocks.map((block, index) => (
                <Block key={index} block={block} fill={fill} email={operator.email} />
              ))}
            </section>
          ))}
        </div>

        <p className="mt-6 flex flex-wrap justify-center gap-x-4 pb-8 text-center text-sm">
          <Link href={other} className={LINK}>
            {kind === "privacy" ? m.legal.termsTitle : m.legal.privacyTitle}
          </Link>
          <Link href="/impressum" className={LINK}>
            {m.legal.impressum}
          </Link>
        </p>
      </article>
    </div>
  );
}
