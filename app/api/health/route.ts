import { NextResponse } from "next/server";
import { databaseUrl } from "@/lib/db/connection-url";
import { probeDatabase } from "@/lib/db/health";

/** Process liveness plus a short database probe. Never returns secret values. */
export async function GET() {
  const url = databaseUrl();
  const database_configured = Boolean(url);
  const probe = url
    ? await probeDatabase(url)
    : { reachable: false, authTablesReady: false };

  return NextResponse.json({
    ok: true,
    service: "bg-road-navigator",
    database_configured,
    database_reachable: probe.reachable,
    auth_tables_ready: probe.authTablesReady,
    ts: new Date().toISOString(),
  });
}
