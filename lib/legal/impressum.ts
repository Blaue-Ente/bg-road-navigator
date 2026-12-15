import type { OperatorDetails } from "@/lib/legal/operator";
import type { LegalLanguage } from "@/lib/legal/types";

/**
 * The Impressum (provider identification, § 5 DDG, Germany). The legal text
 * stays in German, as the law expects; each heading carries a short
 * translation for Bulgarian and English readers.
 */

export interface ImpressumLine {
  /** A label such as "E-Mail", printed before the value. */
  label?: string;
  text: string;
  /** mailto: or tel: link for the value. */
  href?: string;
}

export interface ImpressumSection {
  heading: string;
  /** The heading in the reader's language. */
  translated: string;
  lines: ImpressumLine[];
}

const HEADINGS: Record<
  "provider" | "contact" | "vat" | "disputes",
  { de: string } & Record<LegalLanguage, string>
> = {
  provider: { de: "Angaben gemäß § 5 DDG", bg: "Данни за доставчика", en: "Service provider" },
  contact: { de: "Kontakt", bg: "Контакт", en: "Contact" },
  vat: { de: "Umsatzsteuer-ID", bg: "Номер по ДДС", en: "VAT ID" },
  disputes: { de: "Verbraucherstreitbeilegung", bg: "Решаване на спорове", en: "Consumer disputes" },
};

/** "Street 1, 12345 City, Country" becomes one line per part. */
export function addressLines(address: string): string[] {
  return address
    .split(/\s*(?:\n|,)\s*/)
    .map((part) => part.trim())
    .filter(Boolean);
}

/** Digits and a leading + only, for a tel: link. */
export function telHref(phone: string): string {
  const digits = phone.replace(/[^\d+]/g, "");
  return `tel:${digits.startsWith("00") ? `+${digits.slice(2)}` : digits}`;
}

export function impressumSections(
  operator: OperatorDetails,
  language: LegalLanguage,
  missing: string
): ImpressumSection[] {
  const section = (key: keyof typeof HEADINGS, lines: ImpressumLine[]): ImpressumSection => ({
    heading: HEADINGS[key].de,
    translated: HEADINGS[key][language],
    lines,
  });

  const provider = [
    { text: operator.name ?? missing },
    ...(operator.address ? addressLines(operator.address) : [missing]).map((text) => ({ text })),
  ];

  const contact: ImpressumLine[] = [
    operator.email
      ? { label: "E-Mail", text: operator.email, href: `mailto:${operator.email}` }
      : { label: "E-Mail", text: missing },
  ];
  if (operator.phone) {
    contact.push({ label: "Telefon", text: operator.phone, href: telHref(operator.phone) });
  }

  const sections = [section("provider", provider), section("contact", contact)];
  if (operator.vatId) {
    sections.push(
      section("vat", [
        { text: `Umsatzsteuer-Identifikationsnummer gemäß § 27a UStG: ${operator.vatId}` },
      ])
    );
  }
  sections.push(
    section("disputes", [
      {
        text: "Wir sind nicht bereit und nicht verpflichtet, an Streitbeilegungsverfahren vor einer Verbraucherschlichtungsstelle teilzunehmen.",
      },
    ])
  );
  return sections;
}
