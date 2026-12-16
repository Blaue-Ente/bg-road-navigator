import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/admin/access";
import { CampaignInput, sendTestCampaign } from "@/lib/admin/campaigns";
import { emailConfigured } from "@/lib/email/send";
import { requestLocale } from "@/lib/i18n/request-locale";

export const dynamic = "force-dynamic";

/** Sends the draft only to the admin's own address. */
export async function POST(request: NextRequest) {
  const gate = await requireAdmin();
  if (!gate.ok) return gate.response;
  if (!emailConfigured()) return NextResponse.json({ error: "RESEND_API_KEY not set" }, { status: 503 });
  const parsed = CampaignInput.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "invalid" }, { status: 400 });
  }
  const result = await sendTestCampaign(parsed.data, gate.admin, requestLocale(request));
  if (!result.ok) {
    return NextResponse.json({ error: result.skipped ? result.reason : result.error }, { status: 502 });
  }
  return NextResponse.json({ ok: true, to: gate.admin.email });
}
