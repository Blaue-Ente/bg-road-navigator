import { currentReadingMinutes } from "@/lib/borders/freshness";
import { formatTemplate } from "@/lib/i18n/format-template";
import type { Locale } from "@/lib/i18n/locale";
import type { MessageCatalog } from "@/lib/i18n";
import { formatZonedDateTimeLabel } from "@/lib/planner/border-wait-view";
import type { BorderStatus } from "@/types/border.types";

export interface WaitFreshness {
  /** A real reading under an hour old. */
  measured: boolean;
  heading: string;
  /** Says plainly what the number is: measured when, a forecast, or the usual wait. */
  caption: string;
}

export function waitFreshness(
  border: Pick<BorderStatus, "wait_source" | "last_updated">,
  m: MessageCatalog,
  locale: Locale,
  now: Date = new Date()
): WaitFreshness {
  const reading = border.wait_source === "current" || border.wait_source === "hatarinfo";
  const minutes = reading ? currentReadingMinutes(border.last_updated, now) : null;
  if (minutes != null) {
    return {
      measured: true,
      heading: m.home.waitNow,
      caption: formatTemplate(m.waitAge.measured, { minutes: String(minutes) }),
    };
  }
  if (reading) {
    // The page stayed open without news: the number is no longer the wait now.
    return { measured: false, heading: m.waitAge.expected, caption: m.waitAge.old };
  }
  if (border.wait_source === "forecast") {
    return {
      measured: false,
      heading: m.waitAge.expected,
      caption: formatTemplate(m.waitAge.forecast, {
        time: formatZonedDateTimeLabel(new Date(border.last_updated), locale, "Europe/Sofia"),
      }),
    };
  }
  return { measured: false, heading: m.waitAge.expected, caption: m.waitAge.usual };
}
