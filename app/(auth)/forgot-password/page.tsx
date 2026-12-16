import type { Metadata } from "next";
import { ForgotPasswordForm } from "@/components/auth/ForgotPasswordForm";
import { metadataFor } from "@/lib/site/page-meta.server";

export function generateMetadata(): Promise<Metadata> {
  return metadataFor("forgotPassword");
}

export default function ForgotPasswordPage() {
  return <ForgotPasswordForm />;
}
