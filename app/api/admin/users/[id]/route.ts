import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireAdmin } from "@/lib/admin/access";
import { adminUserDetail } from "@/lib/admin/stats";
import { deleteAccount } from "@/lib/db/account";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };

export async function GET(_request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const gate = await requireAdmin();
  if (!gate.ok) return gate.response;
  const { id } = await context.params;
  const user = await adminUserDetail(id);
  if (!user) return NextResponse.json({ error: "not found" }, { status: 404 });
  return NextResponse.json({ user }, { headers: NO_STORE });
}

/** Removes an account (and, when asked, its community posts). Not the admin's own. */
export async function DELETE(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const gate = await requireAdmin();
  if (!gate.ok) return gate.response;
  const { id } = await context.params;
  if (id === gate.admin.id) return NextResponse.json({ error: "cannot delete yourself" }, { status: 400 });
  const parsed = z
    .object({ confirm: z.literal(true), delete_posts: z.boolean().default(false) })
    .safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "confirmation required" }, { status: 400 });
  await deleteAccount({ userId: id, deletePosts: parsed.data.delete_posts });
  console.info(`[admin] ${gate.admin.email} deleted user ${id}`);
  return NextResponse.json({ ok: true }, { headers: NO_STORE });
}
