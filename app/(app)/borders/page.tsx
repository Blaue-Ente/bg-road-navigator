import { Suspense } from "react";
import type { Metadata } from "next";
import { cookies } from "next/headers";
import { BordersPageClient, type InitialBorderList } from "@/components/borders/BordersPageClient";
import { loadBorderList } from "@/lib/borders/load-border-list";
import { LOCALE_COOKIE, parseLocale } from "@/lib/i18n/locale";
import { withTimeout } from "@/lib/server/with-timeout";
import { metadataFor } from "@/lib/site/page-meta.server";
import type { BorderStatus } from "@/types/border.types";

/** Longer than this and the page streams without the list; the browser fetches it. */
const SERVER_LIST_WAIT_MS = 4_000;

type SearchParams = Promise<{ [key: string]: string | string[] | undefined }>;

export function generateMetadata(): Promise<Metadata> {
  return metadataFor("borders");
}

export default function BordersPage({ searchParams }: { searchParams: SearchParams }) {
  return (
    <Suspense fallback={<BordersPageClient />}>
      <BordersWithList searchParams={searchParams} />
    </Suspense>
  );
}

/**
 * Reads the Bulgarian list on the server, so it is in the first HTML instead of
 * "Loading borders..." followed by a jump. The route tab and links with
 * border ids still load in the browser.
 */
async function BordersWithList({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  if (params.route === "1" || params.border_ids) return <BordersPageClient />;

  const locale = parseLocale((await cookies()).get(LOCALE_COOKIE)?.value);
  const initial = await loadInitialBulgaria(locale);
  return <BordersPageClient initialBulgaria={initial ?? undefined} />;
}

async function loadInitialBulgaria(
  locale: ReturnType<typeof parseLocale>
): Promise<InitialBorderList | null> {
  const list = await withTimeout<BorderStatus[] | null>(
    loadBorderList({ region: "bulgaria", locale }),
    SERVER_LIST_WAIT_MS,
    null
  );
  return list ? { data: list, at: Date.now() } : null;
}
