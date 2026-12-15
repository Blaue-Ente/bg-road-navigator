import type { AiSetup, AiTextProvider } from "@/lib/ai/provider";
import type { LegalLanguage } from "@/lib/legal/types";

/** Nothing configured reads like the default set-up: NVIDIA, which then gets nothing. */
export const DEFAULT_AI_SETUP: AiSetup = { texts: "nvidia", separateNvidia: false };

/** Who gets the trip facts, inside the sentence "…are sent to {ai}, to write the text". */
const RECIPIENT: Record<AiTextProvider, Record<LegalLanguage, string>> = {
  nvidia: { bg: "NVIDIA", en: "NVIDIA" },
  openrouter: {
    bg: "OpenRouter, който ги препраща към доставчика на избрания езиков модел",
    en: "OpenRouter, which forwards them to the provider of the chosen language model",
  },
  other: {
    bg: "доставчика на езиков модел, избран от оператора",
    en: "the language model provider chosen by the operator",
  },
};

const CAR_LOOKUP: Record<LegalLanguage, string> = {
  bg: " (търсенето на разход на автомобил отива към NVIDIA)",
  en: " (a car consumption lookup goes to NVIDIA)",
};

/** The line in the list of processors. */
const PROCESSOR: Record<AiTextProvider, Record<LegalLanguage, string>> = {
  nvidia: {
    bg: "NVIDIA: текстовете с изкуствен интелект (вижте по-горе).",
    en: "NVIDIA: the AI texts (see above).",
  },
  openrouter: {
    bg: "OpenRouter: текстовете с изкуствен интелект (вижте по-горе). Препраща заявката към доставчика на избрания езиков модел; и двамата може да са извън ЕС.",
    en: "OpenRouter: the AI texts (see above). It forwards the request to the provider of the chosen language model; either may be outside the EU.",
  },
  other: {
    bg: "Доставчикът на езиков модел, избран от оператора: текстовете с изкуствен интелект (вижте по-горе).",
    en: "The language model provider chosen by the operator: the AI texts (see above).",
  },
};

const CAR_PROCESSOR: Record<LegalLanguage, string> = {
  bg: "NVIDIA: оценката на разхода на автомобил.",
  en: "NVIDIA: the car consumption estimate.",
};

/**
 * {ai} and {aiProcessors} for the privacy policy, so it names the AI services
 * this server really uses. A second processor goes on its own line, which the
 * page shows as its own point.
 */
export function aiLegalVars(
  setup: AiSetup,
  language: LegalLanguage
): { ai: string; aiProcessors: string } {
  const car = setup.separateNvidia && setup.texts !== "nvidia";
  return {
    ai: RECIPIENT[setup.texts][language] + (car ? CAR_LOOKUP[language] : ""),
    aiProcessors: PROCESSOR[setup.texts][language] + (car ? `\n${CAR_PROCESSOR[language]}` : ""),
  };
}
