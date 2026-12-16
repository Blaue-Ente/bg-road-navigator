import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/admin/access";
import { recipientCounts } from "@/lib/admin/campaigns";
import { adminOverview } from "@/lib/admin/stats";
import { emailConfigured } from "@/lib/email/send";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const gate = await requireAdmin();
  if (!gate.ok) return gate.response;
  const days = Number(request.nextUrl.searchParams.get("days") ?? 30);
  const [overview, audience] = await Promise.all([
    adminOverview(Number.isFinite(days) ? days : 30),
    recipientCounts().catch(() => null),
  ]);
  return NextResponse.json(
    { ...overview, audience, email_configured: emailConfigured() },
    { headers: { "Cache-Control": "no-store" } }
  );
}
