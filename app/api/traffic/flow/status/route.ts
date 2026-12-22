import { flowServerKey } from "@/lib/traffic/flow-tiles";
import { budgetAllows, refreshBudget } from "@/lib/traffic/provider-budget";

/** Whether the traffic-flow layer still has free TomTom calls (no numbers, no key). */
export async function GET() {
  const configured = flowServerKey() !== null;
  if (configured) await refreshBudget("flow");
  return Response.json(
    { configured, limited: configured && !budgetAllows("flow") },
    { headers: { "Cache-Control": "public, max-age=60, s-maxage=60" } }
  );
}
