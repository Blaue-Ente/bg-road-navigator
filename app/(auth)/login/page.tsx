import type { Metadata } from "next";
import { LoginForm } from "@/components/auth/LoginForm";
import { enabledSocialProviders } from "@/lib/auth/config";
import { metadataFor } from "@/lib/site/page-meta.server";

export const dynamic = "force-dynamic";

export function generateMetadata(): Promise<Metadata> {
  return metadataFor("login");
}

export default function LoginPage() {
  return <LoginForm providers={enabledSocialProviders()} />;
}
