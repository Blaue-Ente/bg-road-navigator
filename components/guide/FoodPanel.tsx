"use client";

import { useLocale, useMessages } from "@/components/i18n/LocaleProvider";
import { Said } from "@/components/guide/Said";
import { WazeCard } from "@/components/ui/WazeCard";
import { guideFor, languageOf, latin, type Dish } from "@/lib/guide/guide";
import { pickText } from "@/lib/i18n/localized-field";

/** Dishes and drinks worth trying, with the words a menu will not explain. */
export function FoodPanel({ country }: { country: string }) {
  const m = useMessages();
  const g = m.countryGuide;
  const locale = useLocale();
  const guide = guideFor(country);
  const language = languageOf(country);
  const tags: Record<string, string> = {
    pork: g.tagPork,
    meatless: g.tagMeatless,
    alcohol: g.tagAlcohol,
  };
  // Readers of Latin letters need help only with the other alphabets.
  const saidOf = (dish: Dish) =>
    language === locale
      ? null
      : locale === "bg"
        ? dish.said
        : ["el", "bg", "mk"].includes(language)
          ? latin(dish.said)
          : null;

  const list = (title: string, dishes: Dish[]) => (
    <WazeCard>
      <h2 className="text-base font-semibold text-[var(--waze-text)]">{title}</h2>
      <ul className="mt-1 divide-y divide-[var(--waze-border)]">
        {dishes.map((dish) => (
          <li key={dish.name} className="py-3">
            <p className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
              <span lang={language} translate="no" className="text-base font-semibold text-[var(--waze-text)]">
                {dish.name}
              </span>
              {saidOf(dish) ? (
                <span translate="no" className="text-sm text-[var(--waze-accent-text)]">
                  <Said text={saidOf(dish) ?? ""} />
                </span>
              ) : null}
              {dish.tags.map((tag) => (
                <span
                  key={tag}
                  className="rounded-full bg-[var(--waze-surface-elevated)] px-2 py-0.5 text-xs text-[var(--waze-text-secondary)]"
                >
                  {tags[tag]}
                </span>
              ))}
            </p>
            <p className="mt-1 text-sm leading-relaxed text-[var(--waze-text-secondary)]">
              {pickText(locale, dish)}
            </p>
          </li>
        ))}
      </ul>
    </WazeCard>
  );

  return (
    <>
      {list(g.dishes, guide.food)}
      {list(g.drinks, guide.drinks)}
      <p className="px-1 text-sm text-[var(--waze-text-secondary)]">{g.foodNote}</p>
    </>
  );
}
