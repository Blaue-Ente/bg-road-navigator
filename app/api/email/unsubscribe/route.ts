import { NextRequest, NextResponse } from "next/server";
import { productName } from "@/lib/constants/brand";
import { setNewsPreference } from "@/lib/email/preferences";
import { verifyUnsubscribeToken } from "@/lib/email/unsubscribe";
import { escapeHtml } from "@/lib/geo/escape-html";
import { formatTemplate } from "@/lib/i18n/format-template";
import { catalog } from "@/lib/i18n/locale";
import { requestLocale } from "@/lib/i18n/request-locale";
import { clientIpFromHeaders, rateLimit } from "@/lib/server/rate-limit";

export const dynamic = "force-dynamic";

async function unsubscribe(request: NextRequest): Promise<boolean> {
  const userId = request.nextUrl.searchParams.get("u") ?? "";
  const token = request.nextUrl.searchParams.get("t") ?? "";
  if (!rateLimit(`unsubscribe:${clientIpFromHeaders(request.headers)}`, 20, 60_000).ok) return false;
  if (!verifyUnsubscribeToken(userId, token)) return false;
  try {
    await setNewsPreference(userId, false);
    return true;
  } catch {
    return false;
  }
}

/** The link in the e-mail: unsubscribes and shows a short page. */
export async function GET(request: NextRequest) {
  const ok = await unsubscribe(request);
  const locale = requestLocale(request);
  const m = catalog(locale).unsubscribe;
  const text = ok ? formatTemplate(m.done, { product: productName(locale) }) : m.invalid;
  const html = `<!doctype html><html lang="${locale}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${escapeHtml(productName(locale))}</title></head>
<body style="margin:0;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Arial,sans-serif;background:#F3F5F8;color:#0B0F14">
<main style="max-width:480px;margin:15vh auto;padding:24px;background:#fff;border-radius:16px">
<p style="font-size:18px;font-weight:700;margin:0 0 12px">${escapeHtml(productName(locale))}</p>
<p style="font-size:16px;line-height:1.5;margin:0 0 16px">${escapeHtml(text)}</p>
<a href="/settings" style="color:#1E88E5">/settings</a></main></body></html>`;
  return new NextResponse(html, {
    status: ok ? 200 : 400,
    headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" },
  });
}

/** One-click unsubscribe from the mail program (RFC 8058). */
export async function POST(request: NextRequest) {
  const ok = await unsubscribe(request);
  return NextResponse.json({ ok }, { status: ok ? 200 : 400, headers: { "Cache-Control": "no-store" } });
}
