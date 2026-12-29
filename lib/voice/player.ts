import clipTable from "@/lib/voice/clips.json";
import type { Locale } from "@/lib/i18n/locale";
import { beep } from "@/lib/voice/beep";
import type { VoiceClip, VoiceMessage } from "@/lib/voice/guide";

/** idle: not used yet. blocked: the browser waits for a tap. failed: no recording. */
export type VoiceStatus = "idle" | "loading" | "ready" | "blocked" | "failed";

const CLIPS = clipTable as unknown as Record<
  Locale,
  Partial<Record<VoiceClip, [number, number]>>
>;

/** Decoders shift an mp3 by some milliseconds; the file has silence around each phrase. */
const LEAD_S = 0.04;
const TAIL_S = 0.08;
/** A car's Bluetooth link needs a moment to wake up. */
const WAKE_S = 0.2;
/** Pause between two messages. */
const BETWEEN_S = 0.35;
/** A message waits this long at most; later it would speak of a place already passed. */
const MAX_WAIT_S = 4;

/**
 * Plays the recorded phrases one after the other. Browsers allow sound only
 * after a tap, so `unlock` is called from the tap that starts the trip or
 * turns the voice on.
 */
class VoicePlayer {
  private context: AudioContext | null = null;
  private buffers = new Map<Locale, Promise<AudioBuffer>>();
  private playing = new Set<AudioBufferSourceNode>();
  private freeAt = 0;
  private turn = 0;
  private status: VoiceStatus = "idle";
  private listeners = new Set<() => void>();

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  getStatus = (): VoiceStatus => this.status;

  /** Whether this phrase can be heard now; otherwise the caller signals another way. */
  canSay(clip: VoiceClip, locale: Locale): boolean {
    return CLIPS[locale][clip] != null && this.status !== "blocked" && this.status !== "failed";
  }

  private setStatus(status: VoiceStatus) {
    if (status === this.status) return;
    this.status = status;
    for (const listener of this.listeners) listener();
  }

  /** Call inside a tap. Also fetches the language, so the first phrase is on time. */
  unlock(locale: Locale): void {
    const context = this.ensureContext();
    if (!context) return;
    void context.resume().catch(() => undefined);
    void this.load(locale).catch(() => undefined);
  }

  async say(message: VoiceMessage, locale: Locale): Promise<void> {
    const context = this.ensureContext();
    if (!context || message.clips.length === 0) return;
    const asked = performance.now();
    const turn = this.turn;
    let buffer: AudioBuffer;
    try {
      buffer = await this.load(locale);
    } catch {
      return;
    }
    if (context.state !== "running") {
      // `resume` can stay pending until the next tap; do not wait for it forever.
      await Promise.race([
        context.resume().catch(() => undefined),
        new Promise((resolve) => window.setTimeout(resolve, 1_000)),
      ]);
    }
    if ((context.state as AudioContextState) !== "running") {
      this.setStatus("blocked");
      return;
    }
    this.setStatus("ready");
    // Silenced meanwhile, or the recording came too late for this place.
    if (turn !== this.turn || performance.now() - asked > MAX_WAIT_S * 1000) return;

    // An older file kept on the device does not hold a phrase added since.
    const inFile = (clip: VoiceClip) => (CLIPS[locale][clip]?.[0] ?? Infinity) < buffer.duration;
    if (!message.clips.some(inFile)) {
      beep();
      return;
    }
    if (message.urgent) this.cut();
    const now = context.currentTime;
    if (this.freeAt - now > MAX_WAIT_S) return;
    let at = this.freeAt > now ? this.freeAt + BETWEEN_S : now + WAKE_S;
    for (const clip of message.clips) {
      const place = CLIPS[locale][clip];
      if (!place) continue;
      const [start, length] = place;
      const source = context.createBufferSource();
      source.buffer = buffer;
      source.connect(context.destination);
      const whole = LEAD_S + length + TAIL_S;
      source.start(at, Math.max(0, start - LEAD_S), whole);
      source.onended = () => this.playing.delete(source);
      this.playing.add(source);
      at += LEAD_S + length;
    }
    this.freeAt = at;
  }

  /** Stops at once and forgets what is waiting. */
  silence(): void {
    this.turn += 1;
    this.cut();
  }

  private cut() {
    for (const source of this.playing) {
      try {
        source.stop();
      } catch {
        // Already over.
      }
    }
    this.playing.clear();
    this.freeAt = 0;
  }

  private ensureContext(): AudioContext | null {
    if (this.context) return this.context;
    if (typeof window === "undefined" || typeof AudioContext === "undefined") {
      this.setStatus("failed");
      return null;
    }
    // Lowers the driver's music while a phrase plays, where the browser can.
    const session = (navigator as Navigator & { audioSession?: { type: string } }).audioSession;
    if (session) {
      try {
        session.type = "transient";
      } catch {
        // An unknown type is refused: the default stays.
      }
    }
    this.context = new AudioContext();
    return this.context;
  }

  private load(locale: Locale): Promise<AudioBuffer> {
    const known = this.buffers.get(locale);
    if (known) return known;
    if (this.status !== "blocked") this.setStatus("loading");
    const loading = (async () => {
      const response = await fetch(`/voice/${locale}.mp3`);
      if (!response.ok) throw new Error(`voice ${response.status}`);
      return this.context!.decodeAudioData(await response.arrayBuffer());
    })();
    this.buffers.set(locale, loading);
    loading.then(
      () => {
        if (this.status === "loading") this.setStatus("ready");
      },
      () => {
        // Asked again with the next phrase: the connection may be back.
        this.buffers.delete(locale);
        this.setStatus("failed");
      }
    );
    return loading;
  }
}

export const voicePlayer = new VoicePlayer();
