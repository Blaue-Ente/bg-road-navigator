"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useLocale, useMessages } from "@/components/i18n/LocaleProvider";
import { WazeCard } from "@/components/ui/WazeCard";
import { guideFor } from "@/lib/guide/guide";
import { clockIn } from "@/lib/guide/clock";
import { formatTemplate } from "@/lib/i18n/format-template";
import { pickText } from "@/lib/i18n/localized-field";

const EU = new Set(["GR", "RO", "HR", "SI", "HU", "AT", "DE", "IT", "BG"]);

/** Tips, the clock, the phone and the number to call. */
export function TipsPanel({ country }: { country: string }) {
  const m = useMessages();
  const g = m.countryGuide;
  const locale = useLocale();
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 20_000);
    return () => window.clearInterval(timer);
  }, []);

  return (
    <WazeCard>
      <ul className="space-y-3 text-base leading-relaxed text-[var(--waze-text)]">
        <li>
          <span className="font-semibold">{g.emergency}</span>{" "}
          <Link href="/emergency" className="text-[var(--waze-accent-text)] underline">
            {g.emergencyMore}
          </Link>
        </li>
        <li className="tabular-nums">
          {formatTemplate(g.timeNow, { time: clockIn(country, now, locale) })}
        </li>
        {guideFor(country).tips.map((tip) => (
          <li key={tip.en}>{pickText(locale, tip)}</li>
        ))}
        <li>{EU.has(country) ? g.roamingEu : g.roamingOther}</li>
      </ul>
    </WazeCard>
  );
}
