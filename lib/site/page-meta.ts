import type { Metadata } from "next";
import { productName } from "@/lib/constants/brand";
import { catalog, type Locale } from "@/lib/i18n/locale";
import type { MessageCatalog } from "@/lib/i18n/locales/bg";

/** Open Graph locale per app language. */
export const OG_LOCALE: Record<Locale, string> = {
  bg: "bg_BG",
  en: "en_GB",
  tr: "tr_TR",
  ro: "ro_RO",
};

export type PageKey =
  | "borders"
  | "route"
  | "fuel"
  | "vignettes"
  | "emergency"
  | "community"
  | "weather"
  | "hotels"
  | "tips"
  | "guide"
  | "privacy"
  | "terms"
  | "impressum"
  | "about"
  | "settings"
  | "trips"
  | "offline"
  | "profile"
  | "setup"
  | "admin"
  | "planAi"
  | "login"
  | "register"
  | "forgotPassword"
  | "resetPassword";

interface PageText {
  title: string;
  description?: string;
}

interface PageSpec {
  /** Canonical path; private pages have none. */
  path?: string;
  /** Private pages (account, device settings) stay out of search results. */
  noindex?: boolean;
  text: (m: MessageCatalog) => PageText;
}

/** Titles and descriptions reuse each page's own heading and subtitle. */
export const PAGE_SPECS: Record<PageKey, PageSpec> = {
  borders: {
    path: "/borders",
    text: (m) => ({ title: m.seo.bordersTitle, description: m.seo.bordersDescription }),
  },
  route: {
    path: "/route",
    text: (m) => ({ title: m.seo.routeTitle, description: m.seo.routeDescription }),
  },
  fuel: {
    path: "/fuel",
    text: (m) => ({ title: m.fuelPage.title, description: m.seo.fuelDescription }),
  },
  vignettes: {
    path: "/vignettes",
    text: (m) => ({ title: m.seo.vignettesTitle, description: m.seo.vignettesDescription }),
  },
  emergency: {
    path: "/emergency",
    text: (m) => ({ title: m.seo.emergencyTitle, description: m.seo.emergencyDescription }),
  },
  community: {
    path: "/community",
    text: (m) => ({ title: m.seo.communityTitle, description: m.seo.communityDescription }),
  },
  weather: {
    path: "/weather",
    text: (m) => ({ title: m.weatherPage.msg74a4274aa2, description: m.seo.weatherDescription }),
  },
  hotels: {
    path: "/hotels",
    text: (m) => ({ title: m.seo.hotelsTitle, description: m.seo.hotelsDescription }),
  },
  tips: {
    path: "/tips",
    text: (m) => ({ title: m.seo.tipsTitle, description: m.seo.tipsDescription }),
  },
  guide: {
    path: "/guide",
    text: (m) => ({
      title: m.countryGuide.seoTitle,
      description: m.countryGuide.seoDescription,
    }),
  },
  privacy: {
    path: "/privacy",
    text: (m) => ({ title: m.legal.privacyTitle, description: m.legal.privacyDescription }),
  },
  terms: {
    path: "/terms",
    text: (m) => ({ title: m.legal.termsTitle, description: m.legal.termsDescription }),
  },
  impressum: {
    path: "/impressum",
    text: (m) => ({ title: m.legal.impressum, description: m.legal.impressumDescription }),
  },
  about: {
    path: "/about",
    text: (m) => ({ title: m.about.title, description: m.about.description }),
  },
  settings: {
    noindex: true,
    text: (m) => ({ title: m.settings.title, description: m.settings.subtitle }),
  },
  trips: {
    noindex: true,
    text: (m) => ({ title: m.tripReport.title, description: m.tripReport.subtitle }),
  },
  offline: {
    noindex: true,
    text: (m) => ({ title: m.offline.title, description: m.offline.subtitle }),
  },
  profile: {
    noindex: true,
    text: (m) => ({ title: m.profilePage.msga5d9b9afd3, description: m.profilePage.msgb494b3b3d6 }),
  },
  admin: {
    noindex: true,
    text: (m) => ({ title: m.admin.title }),
  },
  setup: {
    noindex: true,
    text: (m) => ({ title: m.nav.services }),
  },
  planAi: {
    noindex: true,
    text: (m) => ({ title: m.aiPlan.title }),
  },
  login: {
    noindex: true,
    text: (m) => ({ title: m.login.title, description: m.seo.loginDescription }),
  },
  register: {
    noindex: true,
    text: (m) => ({ title: m.login.register, description: m.seo.loginDescription }),
  },
  forgotPassword: {
    noindex: true,
    text: (m) => ({ title: m.forgot.title, description: m.forgot.body }),
  },
  resetPassword: {
    noindex: true,
    text: (m) => ({ title: m.reset.title }),
  },
};

/**
 * Title, description and canonical path for one page. The root layout adds the
 * "· product" suffix, the shared Open Graph fields and the share image; social
 * titles and descriptions follow these (Next fills them from the document).
 */
export function pageMetadata(key: PageKey, locale: Locale): Metadata {
  const spec = PAGE_SPECS[key];
  const { title, description } = spec.text(catalog(locale));
  return {
    title,
    ...(description ? { description } : {}),
    ...(spec.path ? { alternates: { canonical: spec.path } } : {}),
    ...(spec.noindex ? { robots: { index: false, follow: true } } : {}),
  };
}

/** The document title the root layout uses when a page names none (the map). */
export function homeTitle(locale: Locale): string {
  return `${productName(locale)} — ${catalog(locale).brand.tagline}`;
}
