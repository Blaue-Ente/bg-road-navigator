import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/admin/access";
import { CampaignInput, listCampaigns, startCampaign } from "@/lib/admin/campaigns";
import { emailConfigured } from "@/lib/email/send";

export const dynamic = "force-dynamic";
// Large announcements keep sending after the answer (Next `after`).
export const maxDuration = 300;

export async function GET() {
  const gate = await requireAdmin();
  if (!gate.ok) return gate.response;
  try {
    return NextResponse.json({ campaigns: await listCampaigns() }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ campaigns: null, error: "not set up" }, { status: 503 });
  }
}

export async function POST(request: NextRequest) {
  const gate = await requireAdmin();
  if (!gate.ok) return gate.response;
  if (!emailConfigured()) return NextResponse.json({ error: "RESEND_API_KEY not set" }, { status: 503 });
  const parsed = CampaignInput.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "invalid" }, { status: 400 });
  }
  try {
    const campaign = await startCampaign(parsed.data, gate.admin);
    console.info(`[admin] ${gate.admin.email} started campaign ${campaign.id} (${campaign.recipientCount})`);
    return NextResponse.json({ campaign }, { status: 201 });
  } catch {
    return NextResponse.json({ error: "not set up" }, { status: 503 });
  }
}
