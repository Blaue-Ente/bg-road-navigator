import type { Metadata } from "next";
import { metadataFor } from "@/lib/site/page-meta.server";

export function generateMetadata(): Promise<Metadata> {
  return metadataFor("admin");
}

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return children;
}
