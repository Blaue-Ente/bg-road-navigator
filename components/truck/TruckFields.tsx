"use client";

import { useState } from "react";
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
 * A number the driver can type freely ("38" passes through "3"): the text is
 * kept while typing, valid values are saved at once, and an empty or
 * out-of-range one is put right when the field is left.
 */
function NumberField(props: {
  value: number | undefined;
  step: number;
  min: number;
  max: number;
  onCommit: (value: number) => void;
}) {
  const { value, step, min, max, onCommit } = props;
  const [text, setText] = useState<string | null>(null);
  return (
    <input
      type="number"
      inputMode="decimal"
      step={step}
      min={min}
      max={max}
      value={text ?? value ?? ""}
      onChange={(event) => {
        const raw = event.target.value;
        setText(raw);
        const next = Number(raw);
        if (raw !== "" && Number.isFinite(next) && next >= min && next <= max) {
          onCommit(step === 1 ? Math.round(next) : next);
        }
      }}
      onBlur={() => {
        const next = Number(text);
        if (text != null && text !== "" && Number.isFinite(next)) {
          const inside = Math.min(max, Math.max(min, next));
          onCommit(step === 1 ? Math.round(inside) : inside);
        }
        setText(null);
      }}
      className="mt-1 min-h-11 w-full rounded-xl border border-[var(--waze-border)] bg-[var(--waze-surface-elevated)] px-3 text-sm text-[var(--waze-text)]"
    />
  );
}

/**
 * Truck mode (beta) in the route form. The size and weight go with the plan;
 * the planner then uses the truck road, the EU driving and rest times and the
 * lorry bans.
 */
export function TruckFields() {
  const m = useMessages();
  const enabled = useTruckStore((state) => state.enabled);
  const profile = useTruckStore((state) => state.profile);
  const setEnabled = useTruckStore((state) => state.setEnabled);
  const setProfile = useTruckStore((state) => state.setProfile);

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
        <div className="mt-2 grid grid-cols-2 items-end gap-2">
          {FIELDS.map((field) => (
            <label key={field.key} className="block text-xs text-[var(--waze-text-secondary)]">
              {label[field.key]}
              <NumberField
                value={profile[field.key]}
                step={field.step}
                min={field.min}
                max={field.max}
                onCommit={(value) =>
                  setProfile({ [field.key]: value } as Partial<TruckProfile>)
                }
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
