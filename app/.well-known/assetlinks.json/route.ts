import { NextResponse } from "next/server";
import { androidAssetLinks } from "@/lib/android/asset-links";

// Read at request time so a new key in Vercel works without a rebuild.
export const dynamic = "force-dynamic";

/** Digital Asset Links for the Android app; see lib/android/asset-links.ts. */
export function GET() {
  return NextResponse.json(androidAssetLinks(), {
    headers: { "Cache-Control": "public, max-age=300" },
  });
}
