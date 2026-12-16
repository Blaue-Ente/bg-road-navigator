import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/admin/access";

export const dynamic = "force-dynamic";

/** 200 for an admin (the menu then shows the admin link), 404 for everyone else. */
export async function GET() {
  const gate = await requireAdmin();
  if (!gate.ok) return gate.response;
  return NextResponse.json({ admin: true, email: gate.admin.email }, { headers: { "Cache-Control": "no-store" } });
}
