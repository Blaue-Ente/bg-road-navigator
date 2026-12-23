import { NextResponse } from "next/server";
import { loadHatarinfo } from "@/lib/borders/hatarinfo";
import { isDatabaseConfigured } from "@/lib/db";
import { pruneSent } from "@/lib/db/push";
import { loadDatexSnapshot } from "@/lib/hazards/datex";
import { purgeExpiredOsmCache } from "@/lib/nakordoni/cache-store";
import { forgetNextRun, nakordoniRestsUntil } from "@/lib/nakordoni/next-run";
import { refreshNakordoniCache } from "@/lib/nakordoni/refresh";
import { authorizeCron } from "@/lib/server/cron-auth";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * Same bearer / x-cron-secret check as warm-geo. This route spends the Nakordoni
 * quota, so production stays closed until CRON_SECRET is set. Warm-geo stays open
 * without a secret because it only pings Valhalla and Photon.
 */
function authorized(request: Request): boolean {
  const secret = process.env.CRON_SECRET?.trim();
  if (!secret) return process.env.NODE_ENV !== "production";
  return authorizeCron(request);
}

/** Vercel's own daily call: it always runs, because it also cleans the database. */
function isDailyRun(request: Request): boolean {
  return (
    request.headers.has("x-vercel-cron-schedule") ||
    (request.headers.get("user-agent")?.startsWith("vercel-cron/") ?? false)
  );
}

async function handle(request: Request) {
  if (!authorized(request)) {
    return NextResponse.json(
      { error: "Unauthorized", code: "CRON_UNAUTHORIZED" },
      { status: 401 }
    );
  }
  if (!isDailyRun(request)) {
    const restsUntil = await nakordoniRestsUntil(new Date());
    if (restsUntil) {
      return NextResponse.json({
        ok: true,
        skipped: "not_due",
        next_run_at: restsUntil.toISOString(),
      });
    }
  }
  const hatarinfoPromise = refreshHatarinfo();
  const datexPromise = refreshDatex();
  const cleanupPromise = cleanUp(new Date());
  try {
    const report = await refreshNakordoniCache();
    const [hatarinfo, datex, cleanup] = await Promise.all([
      hatarinfoPromise,
      datexPromise,
      cleanupPromise,
    ]);
    const status = report.skipped === "migration_required" ? 503 : 200;
    return NextResponse.json({ ...report, hatarinfo, datex, cleanup }, { status });
  } catch (error) {
    await Promise.all([hatarinfoPromise, datexPromise, cleanupPromise]);
    console.error("Nakordoni refresh failed:", error);
    return NextResponse.json(
      { error: "Nakordoni refresh failed", code: "NAKORDONI_REFRESH_FAILED" },
      { status: 500 }
    );
  } finally {
    forgetNextRun();
  }
}

/** Once a day: expired cache rows and old trip notices leave the database. */
async function cleanUp(now: Date): Promise<{ ok: boolean; cache_rows: number }> {
  if (!isDatabaseConfigured()) return { ok: false, cache_rows: 0 };
  try {
    const rows = await purgeExpiredOsmCache(now);
    await pruneSent(new Date(now.getTime() - 24 * 60 * 60 * 1000));
    return { ok: true, cache_rows: rows };
  } catch (error) {
    console.error("Daily database clean-up failed:", error);
    return { ok: false, cache_rows: 0 };
  }
}

async function refreshDatex(): Promise<{ ok: boolean; situations: number }> {
  try {
    const snapshot = await loadDatexSnapshot();
    return {
      ok: snapshot != null,
      situations: snapshot?.situations.length ?? 0,
    };
  } catch {
    return { ok: false, situations: 0 };
  }
}

async function refreshHatarinfo(): Promise<{ ok: boolean; crossings: number }> {
  try {
    const snapshot = await loadHatarinfo();
    return { ok: snapshot != null, crossings: snapshot?.crossings.length ?? 0 };
  } catch {
    return { ok: false, crossings: 0 };
  }
}

export const GET = handle;
export const POST = handle;
