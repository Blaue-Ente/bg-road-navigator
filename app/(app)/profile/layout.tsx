import type { Metadata } from "next";
import { metadataFor } from "@/lib/site/page-meta.server";

/** Server segment for the page title and description; the page stays a client component. */
export function generateMetadata(): Promise<Metadata> {
  return metadataFor("profile");
}

export default function ProfileLayout({ children }: { children: React.ReactNode }) {
  return children;
}
