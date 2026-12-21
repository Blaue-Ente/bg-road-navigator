"use client";

import { useMessages } from "@/components/i18n/LocaleProvider";

import type { EVStation } from "@/types/fuel.types";
import { FavoritePlaceButton } from "@/components/favorites/FavoritePlaceButton";
import { NavigateButtons } from "@/components/ui/NavigateButtons";

interface EVChargerCardProps {
  station: EVStation;
  onSelect?: (station: EVStation) => void;
}

export function EVChargerCard({ station, onSelect }: EVChargerCardProps) {
  const m = useMessages();
  const availability =
    station.availability === "available"
      ? { label: m.fuel.msgb3d02f15df, style: "bg-emerald-500/15 text-[var(--waze-ok)]" }
      : station.availability === "unavailable"
        ? { label: m.fuel.msg7697c0759a, style: "bg-red-500/15 text-[var(--waze-danger)]" }
        : {
            label: m.fuel.msg4a057ee51b,
            style: "bg-[var(--waze-surface-elevated)] text-[var(--waze-text-secondary)]",
          };

  return (
    <div
      className="waze-panel cursor-pointer p-4 transition hover:ring-1 hover:ring-[var(--waze-accent)]/40"
      onClick={() => onSelect?.(station)}
    >
      <div className="mb-2 flex items-start justify-between gap-2">
        <div>
          <h3 className="font-semibold text-[var(--waze-text)]">
            {station.name}
          </h3>
          {station.operator ? (
            <p className="text-sm text-[var(--waze-text-secondary)]">
              {station.operator}
            </p>
          ) : null}
        </div>
        <span
          className={`shrink-0 rounded-full px-2.5 py-0.5 text-xs font-medium ${availability.style}`}
        >
          {availability.label}
        </span>
      </div>

      <p className="mb-3 text-sm text-[var(--waze-text-secondary)]">
        {station.address}
      </p>

      <div className="mb-3 flex flex-wrap gap-1.5">
        {station.connector_types.map((type) => (
          <span
            key={type}
            className="rounded-full bg-[var(--waze-accent-muted)] px-2 py-0.5 text-xs text-[var(--waze-accent-text)]"
          >
            {type}
          </span>
        ))}
      </div>

      <div className="mb-3 grid grid-cols-3 gap-2 text-sm">
        <div className="rounded-xl bg-[var(--waze-surface-elevated)] p-2">
          <span className="text-xs text-[var(--waze-text-muted)]">kW</span>
          <div className="font-semibold">{station.power_kw}</div>
        </div>
        {station.price_kwh && (
          <div className="rounded-xl bg-[var(--waze-surface-elevated)] p-2">
            <span className="text-xs text-[var(--waze-text-muted)]">{m.fuel.kwhec63}</span>
            <div className="font-semibold">{station.price_kwh.toFixed(2)}</div>
          </div>
        )}
        <div className="rounded-xl bg-[var(--waze-surface-elevated)] p-2">
          <span className="text-xs text-[var(--waze-text-muted)]">{m.fuel.msg3ced3a0e89}</span>
          <div className="font-semibold">{station.distance_km.toFixed(1)}</div>
        </div>
      </div>

      <FavoritePlaceButton
        label={station.name}
        category="ev_charge"
        place={{
          coords: station.coords,
          address: station.address,
          brand: station.operator,
          external_id: station.id,
        }}
      />
      <div className="mt-3">
        <NavigateButtons point={station.coords} />
      </div>
    </div>
  );
}
