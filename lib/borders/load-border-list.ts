import { fetchBorderStatus, type BorderFetchOptions } from "@/lib/api-clients/border-scraper";
import { isDatabaseConfigured } from "@/lib/db";
import { driverReportSummaries } from "@/lib/db/border-reports";
import { withTimeout } from "@/lib/server/with-timeout";
import type { BorderStatus } from "@/types/border.types";

/**
 * The border list as `/api/borders` answers it: the status of each crossing plus
 * what drivers who just crossed reported. Shared by the API route and the
 * borders page, which renders it on the server so the list is there at once.
 */
export async function loadBorderList(
  options: BorderFetchOptions & { diagnostics?: string[] }
): Promise<BorderStatus[]> {
  const diagnostics = options.diagnostics ?? [];
  const borderStatus = await fetchBorderStatus({ ...options, diagnostics });

  // What drivers who just crossed reported. Missing table or database: skip.
  let reports = new Map<string, { minutes: number; count: number; latest_at: string }>();
  if (isDatabaseConfigured()) {
    try {
      reports = await withTimeout(
        driverReportSummaries(borderStatus.map((b) => b.crossing_id)),
        3_000,
        reports,
        () => diagnostics.push("driver reports timed out")
      );
    } catch {
      // The migration may not be applied yet: the page works without it.
    }
  }
  return borderStatus.map((border) => {
    const driver = reports.get(border.crossing_id);
    return driver ? { ...border, driver_reports: driver } : border;
  });
}
