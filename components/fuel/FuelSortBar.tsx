"use client";

import { Chip } from "@/components/fuel/Chip";
import { useMessages } from "@/components/i18n/LocaleProvider";
import type { FuelSortBy, SortFuel } from "@/lib/fuel/sort";
import { formatTemplate } from "@/lib/i18n/format-template";

/** Orders the station list by distance or by the price of one fuel. */
export function FuelSortBar({
  by,
  fuel,
  fuels,
  priced,
  total,
  fromDriver,
  onBy,
  onFuel,
}: {
  by: FuelSortBy;
  fuel: SortFuel;
  /** The fuels to choose from. */
  fuels: SortFuel[];
  /** Stations in the list with a price for this fuel. */
  priced: number;
  total: number;
  /** The distances are measured from the driver's position. */
  fromDriver: boolean;
  onBy: (by: FuelSortBy) => void;
  onFuel: (fuel: SortFuel) => void;
}) {
  const m = useMessages();
  // The short names the station card puts over its prices.
  const label: Record<SortFuel, string> = {
    diesel: m.fuel.msga5ed481eca,
    petrol95: m.fuel.msg84992a8437,
    lpg: m.fuel.msg5d1111cb05,
  };
  const note =
    by === "distance"
      ? fromDriver
        ? m.fuelSort.straightLine
        : null
      : priced === 0
        ? m.fuelSort.noPrices
        : priced < total
          ? formatTemplate(m.fuelSort.pricedOf, { n: String(priced), total: String(total) })
          : null;
  return (
    <div className="mb-4 space-y-2">
      <div role="group" aria-label={m.fuelSort.title} className="flex flex-wrap items-center gap-2">
        <span aria-hidden className="mr-1 text-sm text-[var(--waze-text-secondary)]">
          {m.fuelSort.title}
        </span>
        <Chip active={by === "distance"} onClick={() => onBy("distance")}>
          {m.fuelSort.distance}
        </Chip>
        <Chip active={by === "price"} onClick={() => onBy("price")}>
          {m.fuelSort.price}
        </Chip>
      </div>
      {by === "price" ? (
        <div role="group" aria-label={m.fuelSort.fuel} className="flex flex-wrap items-center gap-2">
          <span aria-hidden className="mr-1 text-sm text-[var(--waze-text-secondary)]">
            {m.fuelSort.fuel}
          </span>
          {fuels.map((code) => (
            <Chip key={code} active={fuel === code} onClick={() => onFuel(code)}>
              {label[code]}
            </Chip>
          ))}
        </div>
      ) : null}
      {note ? (
        <p role="status" className="text-xs text-[var(--waze-text-secondary)]">
          {note}
        </p>
      ) : null}
    </div>
  );
}
