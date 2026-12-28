"use client";

import { useEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  BedDouble,
  ChevronDown,
  Coffee,
  Flag,
  Fuel,
  MapPin,
  Navigation,
  RotateCw,
  Undo2,
  Zap,
} from "lucide-react";
import { useMessages } from "@/components/i18n/LocaleProvider";
import { formatTemplate } from "@/lib/i18n/format-template";
import { SkipStopButton } from "@/components/trip/SkipStopButton";
import type { PlanStop, TripPlannerResult } from "@/lib/planner/types";
import { turnArrow, type TurnArrow } from "@/lib/trip/next-turn";
import type { DeckCard } from "@/lib/trip/turn-deck";

function TurnIcon({ arrow, className }: { arrow: TurnArrow; className: string }) {
  if (arrow === "left") return <ArrowLeft className={className} aria-hidden />;
  if (arrow === "right") return <ArrowRight className={className} aria-hidden />;
  if (arrow === "uturn") return <Undo2 className={className} aria-hidden />;
  if (arrow === "roundabout") return <RotateCw className={className} aria-hidden />;
  if (arrow === "arrive") return <Flag className={className} aria-hidden />;
  return <ArrowUp className={className} aria-hidden />;
}

function StopIcon({ stop, className }: { stop: PlanStop; className: string }) {
  if (stop.kinds.includes("overnight")) return <BedDouble className={className} aria-hidden />;
  if (stop.kinds.includes("charge")) return <Zap className={className} aria-hidden />;
  if (stop.kinds.includes("fuel")) return <Fuel className={className} aria-hidden />;
  if (stop.id.startsWith("added-")) return <MapPin className={className} aria-hidden />;
  return <Coffee className={className} aria-hidden />;
}

function CardIcon({ card, className }: { card: DeckCard; className: string }) {
  if (card.kind === "turn") {
    return <TurnIcon arrow={turnArrow(card.turn.maneuver)} className={className} />;
  }
  if (card.kind === "stop") return <StopIcon stop={card.stop} className={className} />;
  return <Flag className={className} aria-hidden />;
}

export interface DeckFormat {
  /** "in 1.3 km" / "in 300 m" for a turn. */
  turnDistance: (metres: number) => string;
  /** "212 km" for a stop. */
  distance: (metres: number) => string;
  clock: (ms: number, card: DeckCard) => string;
  /** "2 h 15 min": what is left. */
  timeLeft: (ms: number) => string;
  /** "in 2 h 15 min". */
  inTime: (ms: number) => string;
  navigateUrl: (card: DeckCard) => string | null;
}

function cardTitle(card: DeckCard, destinationTitle: string): string {
  if (card.kind === "turn") return card.turn.maneuver.instruction_bg;
  if (card.kind === "stop") return card.stop.title;
  return card.label || destinationTitle;
}

function cardSubtitle(card: DeckCard): string | null {
  if (card.kind === "stop" && card.stop.place_name && card.stop.place_name !== card.stop.title) {
    return card.stop.place_name;
  }
  return null;
}

/**
 * The driving cards: what comes next, most urgent in front, the following
 * ones stacked behind it. Tapping the stack spreads it out and shows the
 * chosen card in full (what and when); "Hide" folds it back so the map stays
 * visible.
 */
export function TripDeck({
  plan,
  alongKm,
  cards,
  format,
  onOpenPlan,
}: {
  plan: TripPlannerResult;
  alongKm: number;
  cards: DeckCard[];
  format: DeckFormat;
  onOpenPlan: () => void;
}) {
  const m = useMessages();
  const [open, setOpen] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const vibrated = useRef<Set<string>>(new Set());
  const front = cards[0];

  // A short buzz when a turn becomes the move to make now (Android; iPhone ignores it).
  useEffect(() => {
    if (!front || front.kind !== "turn" || !front.urgent) return;
    if (vibrated.current.has(front.id)) return;
    vibrated.current.add(front.id);
    if (typeof navigator !== "undefined" && "vibrate" in navigator) {
      navigator.vibrate?.(120);
    }
  }, [front]);

  if (!front) return null;
  const destinationTitle = m.trip.destinationCard;
  // A chosen card that has been passed gives way to the front one; null keeps all folded.
  const chosen =
    selected === null ? null : cards.some((card) => card.id === selected) ? selected : front.id;

  const primary = (card: DeckCard) =>
    card.kind === "turn" ? format.turnDistance(card.distanceM) : cardTitle(card, destinationTitle);
  const secondary = (card: DeckCard) =>
    card.kind === "turn" ? cardTitle(card, destinationTitle) : cardSubtitle(card);

  if (!open) {
    const second = cards[1];
    const urgent = front.kind === "turn" && front.urgent;
    return (
      <div className="relative" data-trip-deck="closed">
        {second ? (
          <button
            type="button"
            onClick={() => {
              setSelected(second.id);
              setOpen(true);
            }}
            className="relative z-0 mx-3 -mb-3 flex w-[calc(100%-1.5rem)] items-center gap-2 rounded-t-2xl border border-b-0 border-[var(--waze-border)] bg-[var(--waze-surface-elevated)] px-3 pb-4 pt-1.5 text-left text-[var(--waze-text-secondary)]"
          >
            {cards[2] ? (
              <span
                aria-hidden
                className="absolute inset-x-3 -top-1.5 h-2 rounded-t-xl border border-b-0 border-[var(--waze-border)] bg-[var(--waze-surface-elevated)] opacity-70"
              />
            ) : null}
            <CardIcon card={second} className="h-4 w-4 shrink-0" />
            <span className="min-w-0 flex-1 truncate text-xs font-semibold">
              {second.kind === "turn"
                ? `${format.turnDistance(second.distanceM)} · ${cardTitle(second, destinationTitle)}`
                : `${cardTitle(second, destinationTitle)} · ${format.distance(second.distanceM)}`}
            </span>
            {cards.length > 2 ? (
              <span className="shrink-0 text-xs">+{cards.length - 2}</span>
            ) : null}
          </button>
        ) : null}
        <button
          type="button"
          aria-expanded={false}
          aria-label={`${primary(front)}. ${m.trip.deckShow}`}
          onClick={() => {
            setSelected(front.id);
            setOpen(true);
          }}
          className={`relative z-10 flex w-full items-center gap-3 rounded-2xl p-3 text-left shadow-md transition-transform duration-150 active:scale-[0.98] ${
            urgent
              ? "bg-[var(--waze-accent)] text-white"
              : "border border-[var(--waze-border)] bg-[var(--waze-surface)] text-[var(--waze-text)]"
          }`}
        >
          <span
            className={`grid h-12 w-12 shrink-0 place-items-center rounded-xl ${
              urgent ? "bg-white/20" : "bg-[var(--waze-accent)] text-white"
            }`}
          >
            <CardIcon card={front} className="h-7 w-7" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-xl font-bold leading-tight">{primary(front)}</span>
            {secondary(front) ? (
              <span
                className={`block truncate text-sm ${urgent ? "text-white/90" : "text-[var(--waze-text-secondary)]"}`}
              >
                {secondary(front)}
              </span>
            ) : null}
          </span>
          {front.kind !== "turn" ? (
            <span className="shrink-0 text-right">
              <span className="block text-lg font-bold leading-tight">
                {format.distance(front.distanceM)}
              </span>
              <span className="block text-sm text-[var(--waze-text-secondary)]">
                {format.timeLeft(front.etaMs)}
              </span>
            </span>
          ) : null}
        </button>
      </div>
    );
  }

  return (
    <div data-trip-deck="open">
      <div className="mb-1 flex items-center justify-between gap-2">
        <p className="text-xs font-semibold uppercase tracking-wide text-[var(--waze-accent-text)]">
          {m.trip.deckTitle}
        </p>
        <button
          type="button"
          onClick={() => setOpen(false)}
          className="inline-flex min-h-11 items-center gap-1 rounded-full px-3 text-sm font-semibold text-[var(--waze-text)]"
        >
          <ChevronDown className="h-4 w-4" aria-hidden />
          {m.trip.deckHide}
        </button>
      </div>
      <ol className="flex flex-col">
        {cards.map((card, index) => {
          const isSelected = chosen === card.id;
          const url = isSelected ? format.navigateUrl(card) : null;
          return (
            <li
              key={card.id}
              className={`relative rounded-2xl border border-[var(--waze-border)] bg-[var(--waze-surface)] shadow-sm ${
                index > 0 ? "-mt-2" : ""
              } ${isSelected ? "z-10 shadow-lg" : ""}`}
              style={{ zIndex: isSelected ? 50 : cards.length - index }}
            >
              <button
                type="button"
                aria-expanded={isSelected}
                onClick={() => setSelected(isSelected ? null : card.id)}
                className="flex w-full items-center gap-3 px-3 py-2.5 text-left text-[var(--waze-text)]"
              >
                <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-[var(--waze-accent)] text-white">
                  <CardIcon card={card} className="h-5 w-5" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-base font-bold">{primary(card)}</span>
                  {!isSelected && secondary(card) ? (
                    <span className="block truncate text-sm text-[var(--waze-text-secondary)]">
                      {secondary(card)}
                    </span>
                  ) : null}
                </span>
                <span className="shrink-0 text-right text-sm font-semibold">
                  {card.kind === "turn" ? format.clock(card.etaMs, card) : format.distance(card.distanceM)}
                </span>
              </button>
              {isSelected ? (
                <div className="px-3 pb-3 text-[var(--waze-text)]">
                  {card.kind === "turn" ? (
                    <>
                      <p className="text-base leading-snug">{card.turn.maneuver.instruction_bg}</p>
                      <p className="mt-1 text-sm text-[var(--waze-text-secondary)]">
                        {format.turnDistance(card.distanceM)}
                        {" · "}
                        {formatTemplate(m.trip.turnAt, { time: format.clock(card.etaMs, card) })}
                      </p>
                    </>
                  ) : (
                    <>
                      {cardSubtitle(card) ? (
                        <p className="text-base">{cardSubtitle(card)}</p>
                      ) : null}
                      <p className="mt-1 text-sm text-[var(--waze-text-secondary)]">
                        {format.distance(card.distanceM)}
                        {" · "}
                        {card.kind === "destination"
                          ? formatTemplate(m.trip.arriveAt, { time: format.clock(card.etaMs, card) })
                          : format.clock(card.etaMs, card)}
                        {" · "}
                        {format.inTime(card.etaMs)}
                      </p>
                      <div className="mt-2 grid grid-cols-2 gap-2">
                        {url ? (
                          <a
                            href={url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-2xl bg-[var(--waze-accent)] px-3 text-sm font-bold text-white"
                          >
                            <Navigation className="h-4 w-4" aria-hidden />
                            {m.trip.navigateShort}
                          </a>
                        ) : null}
                        <button
                          type="button"
                          onClick={onOpenPlan}
                          className="inline-flex min-h-11 items-center justify-center rounded-2xl border border-[var(--waze-border)] px-3 text-sm font-semibold"
                        >
                          {m.trip.openPlan}
                        </button>
                        {card.kind === "stop" ? (
                          <SkipStopButton
                            plan={plan}
                            stop={card.stop}
                            alongKm={alongKm}
                            className="col-span-2"
                          />
                        ) : null}
                      </div>
                    </>
                  )}
                </div>
              ) : null}
            </li>
          );
        })}
      </ol>
    </div>
  );
}
