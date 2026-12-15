"use client";

import Link from "next/link";
import { useLocale, useMessages } from "@/components/i18n/LocaleProvider";
import { PageHeader } from "@/components/ui/PageHeader";
import { impressumSections } from "@/lib/legal/impressum";
import type { OperatorDetails } from "@/lib/legal/operator";
import { legalLanguage, MISSING_DETAIL } from "@/lib/legal/types";

const LINK = "font-medium text-[var(--waze-accent-text)] underline underline-offset-2";

/** The Impressum: German text, headings translated for the reader. */
export function ImpressumPageClient({ operator }: { operator: OperatorDetails }) {
  const m = useMessages();
  const language = legalLanguage(useLocale());
  const complete = Boolean(operator.name && operator.address && operator.email);
  const sections = impressumSections(operator, language, MISSING_DETAIL[language]);

  return (
    <div className="waze-page">
      <article className="mx-auto max-w-2xl">
        <PageHeader title={m.legal.impressum} subtitle={m.legal.impressumNote} />

        {!complete ? (
          <p
            role="note"
            className="mb-4 rounded-xl border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-sm text-[var(--waze-text)]"
          >
            {m.legal.operatorMissing}
          </p>
        ) : null}

        <div lang="de" className="waze-panel space-y-6 p-5 text-[15px] text-[var(--waze-text)] sm:p-6">
          {sections.map((section) => (
            <section key={section.heading} className="space-y-2">
              <h2 className="text-lg font-semibold tracking-tight">
                {section.heading}
                <span lang={language} className="ml-2 text-sm font-normal text-[var(--waze-text-muted)]">
                  {section.translated}
                </span>
              </h2>
              <p className="leading-relaxed">
                {section.lines.map((line, index) => (
                  <span key={index} className="block">
                    {line.label ? `${line.label}: ` : null}
                    {line.href ? (
                      <a className={LINK} href={line.href}>
                        {line.text}
                      </a>
                    ) : (
                      line.text
                    )}
                  </span>
                ))}
              </p>
            </section>
          ))}
        </div>

        <p className="mt-6 flex flex-wrap justify-center gap-x-4 pb-8 text-center text-sm">
          <Link href="/privacy" className={LINK}>
            {m.legal.privacyTitle}
          </Link>
          <Link href="/terms" className={LINK}>
            {m.legal.termsTitle}
          </Link>
        </p>
      </article>
    </div>
  );
}
