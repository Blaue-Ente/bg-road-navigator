"use client";

import { TriangleAlert } from "lucide-react";
import { useMessages } from "@/components/i18n/LocaleProvider";
import { useRouteStore } from "@/lib/stores/route.store";

/**
 * Next to every button that opens another maps app, while a truck plan is
 * shown: those apps lead a car, so low bridges and weight limits are not
 * taken into account there.
 */
export function TruckHandoffNote({ className = "" }: { className?: string }) {
  const m = useMessages();
  const truck = useRouteStore((state) => Boolean(state.tripPlan?.truck));
  if (!truck) return null;
  return (
    <p
      role="note"
      data-truck-handoff
      className={`flex w-full items-start gap-1.5 rounded-xl bg-[#fff7ed] px-3 py-2 text-xs font-medium text-[#7c2d12] ${className}`}
    >
      <TriangleAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
      {m.truck.handoff}
    </p>
  );
}
