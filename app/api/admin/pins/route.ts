import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/admin/access";
import { listAdminPins } from "@/lib/admin/stats";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const gate = await requireAdmin();
  if (!gate.ok) return gate.response;
  const raw = request.nextUrl.searchParams.get("filter");
  const filter = raw === "recent" || raw === "hidden" ? raw : "reported";
  return NextResponse.json({ pins: await listAdminPins(filter) }, { headers: { "Cache-Control": "no-store" } });
}
