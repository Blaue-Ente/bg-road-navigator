import type { Metadata } from "next";
import { ImpressumPageClient } from "@/components/legal/ImpressumPageClient";
import { operatorDetails } from "@/lib/legal/operator";
import { metadataFor } from "@/lib/site/page-meta.server";

export function generateMetadata(): Promise<Metadata> {
  return metadataFor("impressum");
}

export default function ImpressumPage() {
  // Read on the server: the operator pastes these in the hosting settings.
  return <ImpressumPageClient operator={operatorDetails()} />;
}
