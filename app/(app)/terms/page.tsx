import type { Metadata } from "next";
import { LegalPageClient } from "@/components/legal/LegalPageClient";
import { operatorDetails } from "@/lib/legal/operator";
import { metadataFor } from "@/lib/site/page-meta.server";

export function generateMetadata(): Promise<Metadata> {
  return metadataFor("terms");
}

export default function TermsPage() {
  // Read on the server: the operator pastes these in the hosting settings.
  return <LegalPageClient kind="terms" operator={operatorDetails()} />;
}
