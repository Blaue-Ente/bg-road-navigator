"use client";

import { useId, useState } from "react";
import { useMessages } from "@/components/i18n/LocaleProvider";
import { parseStayBudget } from "@/lib/stays/budget";

/** The most one night may cost, in euro. An empty box means no limit. */
export function StayBudgetField({
  value,
  onChange,
}: {
  value: number | null;
  onChange: (next: number | null) => void;
}) {
  const m = useMessages();
  const id = useId();
  // Only while typing: otherwise the box shows the budget in force, which can
  // also be changed at another overnight stop.
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <div className="text-sm text-[var(--waze-text)]">
      <label htmlFor={id}>{m.stay.budget}</label>
      <div className="mt-1 flex items-center gap-2">
        <input
          id={id}
          type="text"
          inputMode="numeric"
          maxLength={4}
          autoComplete="off"
          placeholder={m.stay.budgetNone}
          aria-describedby={`${id}-hint`}
          value={draft ?? (value == null ? "" : String(value))}
          onChange={(event) => {
            const text = event.target.value.replace(/\D/g, "");
            setDraft(text);
            const next = parseStayBudget(text);
            if (next !== undefined && next !== value) onChange(next);
          }}
          onBlur={() => setDraft(null)}
          className="focus-ring min-h-11 w-32 rounded-xl border border-[var(--waze-border)] bg-[var(--waze-surface)] px-3 py-2 tabular-nums"
        />
        <span aria-hidden>€</span>
      </div>
      <p id={`${id}-hint`} className="mt-1 text-xs text-[var(--waze-text-muted)]">
        {m.stay.budgetHint}
      </p>
    </div>
  );
}
