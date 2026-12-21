"use client";

import { Truck } from "lucide-react";
import { useMessages } from "@/components/i18n/LocaleProvider";
import type { TruckProfile } from "@/lib/planner/truck";
import { useTruckStore } from "@/lib/stores/truck.store";

type NumberKey = Exclude<keyof TruckProfile, "hazmat">;

const FIELDS: Array<{ key: NumberKey; step: number; min: number; max: number }> = [
  { key: "weight_t", step: 0.5, min: 3.5, max: 60 },
  { key: "height_m", step: 0.05, min: 2, max: 5 },
  { key: "axle_load_t", step: 0.5, min: 1, max: 20 },
  { key: "axles", step: 1, min: 2, max: 10 },
  { key: "width_m", step: 0.05, min: 1.5, max: 3.5 },
  { key: "length_m", step: 0.5, min: 4, max: 30 },
  { key: "consumption_per_100", step: 1, min: 10, max: 80 },
];

/**
 * Truck mode (beta) in the route form: shown only on a device where the test
 * is on. The size and weight go with the plan; the planner then uses the
 * truck road, the EU driving and rest times and the lorry bans.
 */
export function TruckFields() {
  const m = useMessages();
  const beta = useTruckStore((state) => state.beta);
  const enabled = useTruckStore((state) => state.enabled);
  const profile = useTruckStore((state) => state.profile);
  const setEnabled = useTruckStore((state) => state.setEnabled);
  const setProfile = useTruckStore((state) => state.setProfile);
  if (!beta) return null;

  const label: Record<NumberKey, string> = {
    weight_t: m.truck.weight,
    height_m: m.truck.height,
    axle_load_t: m.truck.axleLoad,
    axles: m.truck.axles,
    width_m: m.truck.width,
    length_m: m.truck.length,
    consumption_per_100: m.truck.consumption,
    tank_l: m.truck.consumption,
  };

  return (
    <fieldset
      className="rounded-2xl border border-dashed border-[var(--waze-border)] px-3 py-3"
      data-truck-fields
    >
      <legend className="flex items-center gap-1.5 px-1 text-sm font-semibold text-[var(--waze-text)]">
        <Truck className="h-4 w-4" aria-hidden />
        {m.truck.title}
      </legend>
      <p className="text-xs text-[var(--waze-text-muted)]">{m.truck.lead}</p>
      <label className="mt-2 flex min-h-11 items-center gap-2 text-sm font-medium text-[var(--waze-text)]">
        <input
          type="checkbox"
          checked={enabled}
          onChange={(event) => setEnabled(event.target.checked)}
          className="h-5 w-5"
        />
        {m.truck.enable}
      </label>
      {enabled ? (
        <div className="mt-2 grid grid-cols-2 gap-2">
          {FIELDS.map((field) => (
            <label key={field.key} className="block text-xs text-[var(--waze-text-secondary)]">
              {label[field.key]}
              <input
                type="number"
                inputMode="decimal"
                step={field.step}
                min={field.min}
                max={field.max}
                value={profile[field.key] ?? ""}
                onChange={(event) => {
                  const value = Number(event.target.value);
                  if (!Number.isFinite(value)) return;
                  setProfile({
                    [field.key]: Math.min(field.max, Math.max(field.min, value)),
                  } as Partial<TruckProfile>);
                }}
                className="mt-1 min-h-11 w-full rounded-xl border border-[var(--waze-border)] bg-[var(--waze-surface-elevated)] px-3 text-sm text-[var(--waze-text)]"
              />
            </label>
          ))}
          <label className="col-span-2 flex min-h-11 items-center gap-2 text-sm text-[var(--waze-text)]">
            <input
              type="checkbox"
              checked={Boolean(profile.hazmat)}
              onChange={(event) => setProfile({ hazmat: event.target.checked })}
              className="h-5 w-5"
            />
            {m.truck.hazmat}
          </label>
        </div>
      ) : null}
    </fieldset>
  );
}
