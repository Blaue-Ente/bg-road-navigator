import type { Metadata } from "next";
import { TripReportsPageClient } from "@/components/trip/TripReportsPageClient";
import { metadataFor } from "@/lib/site/page-meta.server";

export function generateMetadata(): Promise<Metadata> {
  return metadataFor("trips");
}

export default function TripsPage() {
  return <TripReportsPageClient />;
}
