import { catalog, type Locale } from "@/lib/i18n/locale";
import {
  PRODUCT_NAME,
  PRODUCT_TAGLINE_BG,
} from "@/lib/i18n/locales/brand-names";

/** "Priberi.me" in every language; the locale stays for callers that pass one. */
export function productName(_locale?: Locale): string {
  return PRODUCT_NAME;
}

export function productTagline(locale: Locale): string {
  return catalog(locale).brand.tagline;
}

/** @deprecated use productName("bg") */
export { PRODUCT_NAME_BG } from "@/lib/i18n/locales/brand-names";
/** @deprecated use productTagline("bg") */
export const PRODUCT_TAGLINE = PRODUCT_TAGLINE_BG;