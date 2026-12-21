"use client";

import { Truck } from "lucide-react";
import { useMessages } from "@/components/i18n/LocaleProvider";
import { WazeCard } from "@/components/ui/WazeCard";
import { useTruckStore } from "@/lib/stores/truck.store";

/** In Settings, only while the truck test is on: what it is and how to leave it. */
export function TruckBetaCard() {
  const m = useMessages();
  const beta = useTruckStore((state) => state.beta);
  const setBeta = useTruckStore((state) => state.setBeta);
  if (!beta) return null;
  return (
    <WazeCard>
      <h2 className="flex items-center gap-1.5 text-base font-semibold text-[var(--waze-text)]">
        <Truck className="h-4 w-4" aria-hidden />
        {m.truck.title}
      </h2>
      <p className="mt-1 text-sm text-[var(--waze-text-secondary)]">{m.truck.betaOn}</p>
      <button
        type="button"
        onClick={() => setBeta(false)}
        className="waze-btn-secondary mt-3 min-h-11 px-4 text-sm"
      >
        {m.truck.betaOff}
      </button>
    </WazeCard>
  );
}
