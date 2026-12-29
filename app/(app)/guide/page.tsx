import type { Metadata } from "next";
import { GuidePageClient } from "@/components/guide/GuidePageClient";
import { metadataFor } from "@/lib/site/page-meta.server";

export function generateMetadata(): Promise<Metadata> {
  return metadataFor("guide");
}

export default function GuidePage() {
  return <GuidePageClient />;
}
