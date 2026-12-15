import { jsonLdScript } from "@/lib/seo/structured-data";

/** One JSON-LD block, rendered on the server into the first HTML. */
export function JsonLd({ data }: { data: Record<string, unknown> | Array<Record<string, unknown>> }) {
  return (
    <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLdScript(data) }} />
  );
}
