import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/admin/access";
import { listAdminUsers } from "@/lib/admin/stats";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const gate = await requireAdmin();
  if (!gate.ok) return gate.response;
  const params = request.nextUrl.searchParams;
  const result = await listAdminUsers({
    query: params.get("q") ?? undefined,
    page: Number(params.get("page") ?? 1) || 1,
  });
  return NextResponse.json(result, { headers: { "Cache-Control": "no-store" } });
}
