/**
 * Reading a phrase aloud with the device's own voice. Offered only when the
 * device has a voice for the language: an English voice reading Turkish helps nobody.
 */

/** Serbian and Croatian sound alike enough for one to read the other. */
const ALSO: Record<string, string[]> = { sr: ["hr", "bs"], hr: ["sr", "bs"] };

export interface VoiceLike {
  lang: string;
  localService: boolean;
}

export function pickVoice<T extends VoiceLike>(
  voices: readonly T[],
  language: string,
  online: boolean
): T | null {
  for (const code of [language, ...(ALSO[language] ?? [])]) {
    const fitting = voices.filter((voice) => voice.lang.toLowerCase().split(/[-_]/)[0] === code);
    const local = fitting.find((voice) => voice.localService);
    if (local) return local;
    if (online && fitting[0]) return fitting[0];
  }
  return null;
}

export function speak(text: string, voice: SpeechSynthesisVoice): void {
  // Signs are written in both alphabets, and gaps are not to be read.
  const clean = text.split(" / ")[0]!.replace(/\u2026/g, " ").replace(/\(.*?\)/g, "");
  const words = new SpeechSynthesisUtterance(clean);
  words.voice = voice;
  words.lang = voice.lang;
  words.rate = 0.85;
  window.speechSynthesis.cancel();
  window.speechSynthesis.speak(words);
}
