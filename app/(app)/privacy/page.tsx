import type { Metadata } from "next";
import { LegalPageClient } from "@/components/legal/LegalPageClient";
import { operatorDetails } from "@/lib/legal/operator";
import { metadataFor } from "@/lib/site/page-meta.server";

export function generateMetadata(): Promise<Metadata> {
  return metadataFor("privacy");
}

export default function PrivacyPage() {
  // Read on the server: the operator pastes these in the hosting settings.
  return <LegalPageClient kind="privacy" operator={operatorDetails()} />;
}
