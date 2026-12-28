import type { Metadata } from "next";
import { OfflinePageClient } from "@/components/offline/OfflinePageClient";
import { metadataFor } from "@/lib/site/page-meta.server";

export function generateMetadata(): Promise<Metadata> {
  return metadataFor("offline");
}

export default function OfflinePage() {
  return <OfflinePageClient />;
}
