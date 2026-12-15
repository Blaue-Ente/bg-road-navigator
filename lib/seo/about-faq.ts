import type { MessageCatalog } from "@/lib/i18n/locales/bg";

/** The questions on /about, in the reader's language (also its FAQPage data). */
export function aboutFaq(m: MessageCatalog): Array<{ question: string; answer: string }> {
  return [
    { question: m.about.q1, answer: m.about.a1 },
    { question: m.about.q2, answer: m.about.a2 },
    { question: m.about.q3, answer: m.about.a3 },
    { question: m.about.q4, answer: m.about.a4 },
    { question: m.about.q5, answer: m.about.a5 },
    { question: m.about.q6, answer: m.about.a6 },
  ];
}
