/**
 * schema.org JSON-LD for search engines and answer engines. Pure builders;
 * `jsonLdScript` escapes "<" so the text can never close the script tag.
 */
import { PRODUCT_NAME } from "@/lib/i18n/locales/brand-names";
import type { OperatorDetails } from "@/lib/legal/operator";

type Json = Record<string, unknown>;

export function jsonLdScript(data: Json | Json[]): string {
  return JSON.stringify(data).replace(/</g, "\\u003c");
}

const orgId = (site: string) => `${site}/#organization`;
const websiteId = (site: string) => `${site}/#website`;

/**
 * The site-wide graph: who runs it (Organization, with the Impressum contact
 * when the operator set it), the website and the free web app.
 */
export function siteGraph(input: {
  site: string;
  description: string;
  languages: readonly string[];
  operator: OperatorDetails;
}): Json {
  const { site, description, languages, operator } = input;
  const organization: Json = {
    "@type": "Organization",
    "@id": orgId(site),
    name: PRODUCT_NAME,
    url: site,
    logo: {
      "@type": "ImageObject",
      url: `${site}/icons/icon-512x512.png`,
      width: 512,
      height: 512,
    },
    ...(operator.name ? { legalName: operator.name } : {}),
    ...(operator.email
      ? {
          email: operator.email,
          contactPoint: {
            "@type": "ContactPoint",
            contactType: "customer support",
            email: operator.email,
            availableLanguage: [...languages],
          },
        }
      : {}),
  };
  return {
    "@context": "https://schema.org",
    "@graph": [
      organization,
      {
        "@type": "WebSite",
        "@id": websiteId(site),
        url: site,
        name: PRODUCT_NAME,
        description,
        inLanguage: [...languages],
        publisher: { "@id": orgId(site) },
      },
      {
        "@type": "WebApplication",
        "@id": `${site}/#app`,
        name: PRODUCT_NAME,
        url: site,
        description,
        applicationCategory: "TravelApplication",
        operatingSystem: "Any",
        browserRequirements: "Requires JavaScript",
        inLanguage: [...languages],
        isAccessibleForFree: true,
        offers: { "@type": "Offer", price: "0", priceCurrency: "EUR" },
        publisher: { "@id": orgId(site) },
      },
    ],
  };
}

export function breadcrumbList(site: string, items: Array<{ name: string; path: string }>): Json {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: items.map((item, index) => ({
      "@type": "ListItem",
      position: index + 1,
      name: item.name,
      item: item.path === "/" ? site : `${site}${item.path}`,
    })),
  };
}

export function faqPage(items: Array<{ question: string; answer: string }>): Json {
  return {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: items.map((item) => ({
      "@type": "Question",
      name: item.question,
      acceptedAnswer: { "@type": "Answer", text: item.answer },
    })),
  };
}

/** A border crossing as a place with coordinates, part of the website. */
export function crossingPlace(input: {
  site: string;
  path: string;
  name: string;
  description: string;
  lat: number;
  lng: number;
}): Json {
  return {
    "@context": "https://schema.org",
    "@type": "Place",
    "@id": `${input.site}${input.path}#place`,
    name: input.name,
    description: input.description,
    url: `${input.site}${input.path}`,
    geo: { "@type": "GeoCoordinates", latitude: input.lat, longitude: input.lng },
    openingHours: "Mo-Su 00:00-24:00",
  };
}
