import { flowBudgetAllows, refreshFlowBudget } from "@/lib/traffic/flow-budget";
import { flowDailyLimit, flowServerKey } from "@/lib/traffic/flow-tiles";

/** Whether the traffic-flow layer still has TomTom calls left today (no numbers, no key). */
export async function GET() {
  const configured = flowServerKey() !== null;
  if (configured) await refreshFlowBudget();
  return Response.json(
    { configured, limited: configured && !flowBudgetAllows(flowDailyLimit()) },
    { headers: { "Cache-Control": "public, max-age=60, s-maxage=60" } }
  );
}
