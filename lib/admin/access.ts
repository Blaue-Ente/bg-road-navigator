/**
 * Who may open /admin: an address listed in ADMIN_EMAILS (comma separated,
 * set by the operator in Vercel) that the person has also confirmed by e-mail.
 * Both conditions, so a stranger who registers with the operator's address
 * before the operator does still gets nothing.
 */
import { headers } from "next/headers";
import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { isDatabaseConfigured } from "@/lib/db";

export { adminEmails, isAdminUser } from "@/lib/admin/admin-emails";
import { isAdminUser } from "@/lib/admin/admin-emails";

export interface AdminUser {
  id: string;
  email: string;
  name: string;
}

/** For admin API routes: the admin, or a 404 that does not reveal the route exists. */
export async function requireAdmin(): Promise<
  { ok: true; admin: AdminUser } | { ok: false; response: NextResponse }
> {
  const notFound = NextResponse.json({ error: "not found" }, { status: 404 });
  if (!isDatabaseConfigured()) return { ok: false, response: notFound };
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session?.user || !isAdminUser(session.user)) return { ok: false, response: notFound };
  return { ok: true, admin: { id: session.user.id, email: session.user.email, name: session.user.name } };
}
