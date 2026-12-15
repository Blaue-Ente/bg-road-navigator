import type { Metadata } from "next";
import { LegalPageClient } from "@/components/legal/LegalPageClient";
import { aiSetup } from "@/lib/ai/provider";
import { operatorDetails } from "@/lib/legal/operator";
import { metadataFor } from "@/lib/site/page-meta.server";

export function generateMetadata(): Promise<Metadata> {
  return metadataFor("privacy");
}

export default function PrivacyPage() {
  // Read on the server: the operator pastes these in the hosting settings, and
  // the policy names the AI services this server really sends requests to.
  return <LegalPageClient kind="privacy" operator={operatorDetails()} ai={aiSetup()} />;
}
