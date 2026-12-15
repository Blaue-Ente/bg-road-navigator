import type { Metadata } from "next";
import { RegisterForm } from "@/components/auth/RegisterForm";
import { enabledSocialProviders } from "@/lib/auth/config";
import { metadataFor } from "@/lib/site/page-meta.server";

export const dynamic = "force-dynamic";

export function generateMetadata(): Promise<Metadata> {
  return metadataFor("register");
}

export default function RegisterPage() {
  return <RegisterForm providers={enabledSocialProviders()} />;
}
