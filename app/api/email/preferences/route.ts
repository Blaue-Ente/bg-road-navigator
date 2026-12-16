import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireUser } from "@/lib/auth/require-user";
import { getNewsPreference, setNewsPreference } from "@/lib/email/preferences";
import { requestLocale } from "@/lib/i18n/request-locale";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };

/** `{ news: boolean | null }`; null means the database is not set up for it yet. */
export async function GET() {
  const auth = await requireUser();
  if (!auth.ok) return auth.response;
  return NextResponse.json({ news: await getNewsPreference(auth.user.id) }, { headers: NO_STORE });
}

export async function PATCH(request: NextRequest) {
  const auth = await requireUser();
  if (!auth.ok) return auth.response;
  const parsed = z.object({ news: z.boolean() }).safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "invalid" }, { status: 400 });
  try {
    const saved = await setNewsPreference(auth.user.id, parsed.data.news, requestLocale(request));
    if (!saved) return NextResponse.json({ error: "no profile" }, { status: 404 });
    return NextResponse.json({ news: parsed.data.news }, { headers: NO_STORE });
  } catch {
    return NextResponse.json({ error: "not set up" }, { status: 503 });
  }
}
