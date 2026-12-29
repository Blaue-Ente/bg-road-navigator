import type { Locale } from "@/lib/i18n/locale";
import { useSettingsStore } from "@/lib/stores/settings.store";
import { useTripSessionStore } from "@/lib/stores/trip-session.store";
import { beep } from "@/lib/voice/beep";
import type { VoiceClip } from "@/lib/voice/guide";
import { voicePlayer } from "@/lib/voice/player";

/** A warning on the road: the phone shakes, and the phrase is said, or a tone when it cannot be. */
export function signalClip(clip: VoiceClip, locale: Locale): void {
  if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function") {
    navigator.vibrate([180, 80, 180]);
  }
  const spoken =
    useTripSessionStore.getState().active &&
    useSettingsStore.getState().voiceGuidance &&
    voicePlayer.canSay(clip, locale);
  if (spoken) void voicePlayer.say({ clips: [clip], urgent: false }, locale);
  else beep();
}
