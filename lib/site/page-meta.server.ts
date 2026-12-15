import type { Metadata } from "next";
import { serverLocale } from "@/lib/i18n/server-catalog";
import { pageMetadata, type PageKey } from "@/lib/site/page-meta";

/** generateMetadata body for a page or its segment layout, in the reader's language. */
export async function metadataFor(key: PageKey): Promise<Metadata> {
  return pageMetadata(key, await serverLocale());
}
