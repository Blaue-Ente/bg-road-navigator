"use client";

import { useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { Moon, Sun } from "lucide-react";
import { useRouter } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useLocale, useMessages } from "@/components/i18n/LocaleProvider";
import { LocaleSwitcher } from "@/components/i18n/LocaleSwitcher";
import { LocationSettings } from "@/components/location/LocationSettings";
import { BrandMark } from "@/components/brand/BrandMark";
import { WazeCard } from "@/components/ui/WazeCard";
import { signOut } from "@/lib/auth/sign-out";
import { existingSubscription } from "@/lib/push/client";
import { LOCAL_DATA_KEYS, useSettingsStore } from "@/lib/stores/settings.store";
import { useKeptRoutesStore } from "@/lib/stores/kept-routes.store";
import { useRecentPlacesStore } from "@/lib/stores/recent-places.store";
import { useThemeStore } from "@/lib/stores/theme.store";
import { voicePlayer } from "@/lib/voice/player";
import { useUserStore } from "@/lib/stores/user.store";

function Heading({ children }: { children: React.ReactNode }) {
  return <h2 className="text-base font-semibold text-[var(--waze-text)]">{children}</h2>;
}

function Hint({ children }: { children: React.ReactNode }) {
  return (
    <p className="mt-1.5 text-sm leading-relaxed text-[var(--waze-text-secondary)]">{children}</p>
  );
}

function Toggle(props: {
  checked: boolean;
  onChange: (value: boolean) => void;
  label: string;
  hint?: string;
}) {
  return (
    <label className="mt-3 flex items-start gap-3 text-sm text-[var(--waze-text)]">
      <input
        type="checkbox"
        className="mt-0.5 h-5 w-5 accent-[var(--waze-accent)]"
        checked={props.checked}
        onChange={(event) => props.onChange(event.target.checked)}
      />
      <span>
        {props.label}
        {props.hint && (
          <span className="mt-0.5 block text-xs text-[var(--waze-text-muted)]">{props.hint}</span>
        )}
      </span>
    </label>
  );
}

const buttonClass =
  "inline-flex min-h-11 items-center rounded-xl border border-[var(--waze-border)] px-4 text-sm font-medium text-[var(--waze-text)] hover:bg-[var(--waze-surface-elevated)] disabled:opacity-50";

export function AppearanceCard() {
  const m = useMessages();
  const scheme = useThemeStore((state) => state.scheme);
  const setScheme = useThemeStore((state) => state.setScheme);
  const options = [
    { value: "light", label: m.settings.themeLightShort, Icon: Sun },
    { value: "dark", label: m.settings.themeDarkShort, Icon: Moon },
  ] as const;
  return (
    <WazeCard>
      <Heading>{m.settings.appearance}</Heading>
      <Hint>{m.settings.appearanceHint}</Hint>
      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        <div>
          <p id="theme-label" className="mb-1.5 text-sm font-medium text-[var(--waze-text)]">
            {m.settings.themeLabel}
          </p>
          <div
            role="group"
            aria-labelledby="theme-label"
            className="grid grid-cols-2 gap-1 rounded-xl border border-[var(--waze-border)] bg-[var(--waze-surface-elevated)] p-1"
          >
            {options.map(({ value, label, Icon }) => {
              const active = scheme === value;
              return (
                <button
                  key={value}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setScheme(value)}
                  className={`inline-flex min-h-10 items-center justify-center gap-2 rounded-lg text-sm font-medium transition-colors ${
                    active
                      ? "bg-[var(--waze-surface)] text-[var(--waze-text)] shadow-sm ring-1 ring-[var(--waze-border)]"
                      : "text-[var(--waze-text-secondary)] hover:text-[var(--waze-text)]"
                  }`}
                >
                  <Icon className="h-4 w-4" aria-hidden />
                  {label}
                </button>
              );
            })}
          </div>
        </div>
        <div>
          <p className="mb-1.5 text-sm font-medium text-[var(--waze-text)]">{m.settings.languageLabel}</p>
          <LocaleSwitcher className="w-full" selectClassName="w-full" />
        </div>
      </div>
    </WazeCard>
  );
}

/** Compares typed text with the confirm word, ignoring case and accents. */
function sameWord(typed: string, word: string): boolean {
  const fold = (value: string) =>
    value
      .trim()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .replace(/\u0131/g, "i");
  return fold(typed) === fold(word);
}

function subscribeNone() {
  return () => undefined;
}

export function NotificationsCard() {
  const m = useMessages();
  const supported = useSyncExternalStore(
    subscribeNone,
    () => typeof Notification !== "undefined" && "serviceWorker" in navigator,
    () => true
  );
  const [state, setState] = useState<"idle" | "busy" | "off" | "none" | "failed">("idle");

  const turnOff = async () => {
    setState("busy");
    try {
      const sub = await existingSubscription();
      if (!sub) {
        setState("none");
        return;
      }
      const endpoint = sub.endpoint;
      await sub.unsubscribe();
      await fetch("/api/push/subscribe", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ endpoint }),
      }).catch(() => undefined);
      setState("off");
    } catch {
      setState("failed");
    }
  };

  return (
    <WazeCard>
      <Heading>{m.settings.notifications}</Heading>
      <Hint>{m.settings.notificationsHint}</Hint>
      {supported ? (
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <button type="button" className={buttonClass} disabled={state === "busy"} onClick={() => void turnOff()}>
            {m.settings.pushOff}
          </button>
          {state === "off" && <span className="text-sm text-[var(--waze-text-secondary)]">{m.settings.pushIsOff}</span>}
          {state === "none" && <span className="text-sm text-[var(--waze-text-secondary)]">{m.settings.pushNone}</span>}
          {state === "failed" && <span className="text-sm text-[var(--waze-danger)]">{m.settings.pushFailed}</span>}
        </div>
      ) : (
        <Hint>{m.settings.pushUnsupported}</Hint>
      )}
    </WazeCard>
  );
}

export function NewsCard() {
  const m = useMessages();
  const signedIn = useUserStore((state) => Boolean(state.session?.user));
  const queryClient = useQueryClient();
  const { data: news } = useQuery({
    queryKey: ["email-news"],
    enabled: signedIn,
    queryFn: async (): Promise<boolean | null> => {
      const response = await fetch("/api/email/preferences", { cache: "no-store" });
      if (!response.ok) return null;
      const body = (await response.json()) as { news: boolean | null };
      return body.news;
    },
  });
  const [message, setMessage] = useState<"saved" | "failed" | null>(null);

  const save = async (value: boolean) => {
    setMessage(null);
    const response = await fetch("/api/email/preferences", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ news: value }),
    }).catch(() => null);
    if (response?.ok) {
      queryClient.setQueryData(["email-news"], value);
      setMessage("saved");
    } else {
      setMessage("failed");
    }
  };

  return (
    <WazeCard>
      <Heading>{m.settings.newsTitle}</Heading>
      <Hint>{m.settings.newsBody}</Hint>
      {!signedIn ? (
        <Hint>{m.settings.newsSignIn}</Hint>
      ) : news === null ? null : (
        <>
          <Toggle checked={Boolean(news)} onChange={(value) => void save(value)} label={m.settings.newsOn} />
          {message === "saved" && <p className="mt-2 text-sm text-[var(--waze-text-secondary)]">{m.settings.newsSaved}</p>}
          {message === "failed" && <p className="mt-2 text-sm text-[var(--waze-danger)]">{m.settings.newsFailed}</p>}
        </>
      )}
    </WazeCard>
  );
}

export function VoiceCard() {
  const m = useMessages();
  const locale = useLocale();
  const on = useSettingsStore((state) => state.voiceGuidance);
  const setOn = useSettingsStore((state) => state.setVoiceGuidance);
  const status = useSyncExternalStore(voicePlayer.subscribe, voicePlayer.getStatus, () => "idle");
  return (
    <WazeCard>
      <Heading>{m.voice.title}</Heading>
      <Toggle checked={on} onChange={setOn} label={m.voice.setting} hint={m.voice.settingHint} />
      <Hint>{m.voice.limits}</Hint>
      <button
        type="button"
        className={`${buttonClass} mt-3`}
        onClick={() => {
          voicePlayer.unlock(locale);
          voicePlayer.silence();
          void voicePlayer.say({ clips: ["d300", "right"], urgent: true }, locale);
        }}
      >
        {m.voice.test}
      </button>
      {status === "failed" && (
        <p className="mt-2 text-sm text-[var(--waze-danger)]" role="alert">
          {m.voice.failed}
        </p>
      )}
    </WazeCard>
  );
}

export function NavigationCard() {
  const m = useMessages();
  const aids = useSettingsStore((state) => state.speedAids);
  const setAids = useSettingsStore((state) => state.setSpeedAids);
  const sound = useSettingsStore((state) => state.speedSound);
  const setSound = useSettingsStore((state) => state.setSpeedSound);
  return (
    <WazeCard>
      <Heading>{m.settings.navigation}</Heading>
      <Toggle checked={aids} onChange={setAids} label={m.settings.speedAids} hint={m.settings.speedAidsHint} />
      {aids ? (
        <Toggle checked={sound} onChange={setSound} label={m.trip.overLimitSetting} hint={m.trip.overLimitSettingHint} />
      ) : null}
      <p className="mt-3 rounded-xl bg-[var(--waze-surface-elevated)] px-3 py-2 text-sm font-medium text-[var(--waze-text)]">
        {m.settings.speedAidsSigns}
      </p>
    </WazeCard>
  );
}

export function PrivacyCard() {
  const m = useMessages();
  const historyRecording = useSettingsStore((state) => state.historyRecording);
  const setHistoryRecording = useSettingsStore((state) => state.setHistoryRecording);
  const borderWatch = useSettingsStore((state) => state.borderWatch);
  const setBorderWatch = useSettingsStore((state) => state.setBorderWatch);
  const tripReports = useSettingsStore((state) => state.tripReports);
  const setTripReports = useSettingsStore((state) => state.setTripReports);
  const signedIn = useUserStore((state) => Boolean(state.session?.user));
  const queryClient = useQueryClient();
  const [message, setMessage] = useState<string | null>(null);

  const clearHistory = async () => {
    if (!window.confirm(m.settings.clearHistoryConfirm)) return;
    try {
      const response = await fetch("/api/history", { method: "DELETE" });
      if (response.ok) await queryClient.invalidateQueries({ queryKey: ["route-history"] });
      setMessage(response.ok ? m.settings.historyCleared : m.settings.actionFailed);
    } catch {
      setMessage(m.settings.actionFailed);
    }
  };

  const clearSearches = async () => {
    useRecentPlacesStore.getState().clear();
    await useKeptRoutesStore.getState().clear();
    setMessage(m.settings.searchesCleared);
  };

  const clearDevice = () => {
    if (!window.confirm(m.settings.clearDeviceConfirm)) return;
    try {
      for (const key of LOCAL_DATA_KEYS) localStorage.removeItem(key);
      sessionStorage.clear();
    } catch {
      /* storage may be blocked */
    }
    // The saved offline trips are data on this device too.
    void import("@/lib/offline/db")
      .then((part) => part.wipeOffline())
      .catch(() => undefined)
      .finally(() => window.location.replace(window.location.origin));
  };

  return (
    <WazeCard>
      <Heading>{m.settings.privacy}</Heading>
      <Hint>{m.settings.noTrail}</Hint>
      <Toggle
        checked={historyRecording}
        onChange={setHistoryRecording}
        label={m.settings.historyRecording}
        hint={m.settings.historyRecordingHint}
      />
      <Toggle
        checked={borderWatch}
        onChange={setBorderWatch}
        label={m.settings.borderWatch}
        hint={m.settings.borderWatchHint}
      />
      <Toggle
        checked={tripReports}
        onChange={setTripReports}
        label={m.tripReport.setting}
        hint={m.tripReport.settingHint}
      />
      <div className="mt-4 flex flex-wrap gap-3">
        {signedIn && (
          <button type="button" className={buttonClass} onClick={() => void clearHistory()}>
            {m.settings.clearHistory}
          </button>
        )}
        <button type="button" className={buttonClass} onClick={() => void clearSearches()}>
          {m.settings.clearSearches}
        </button>
        <button type="button" className={buttonClass} onClick={clearDevice}>
          {m.settings.clearDevice}
        </button>
      </div>
      {message && <p className="mt-2 text-sm text-[var(--waze-text-secondary)]">{message}</p>}
    </WazeCard>
  );
}

export function RetentionCard() {
  const m = useMessages();
  const rows = [
    [m.settings.keepProfile, m.settings.keepProfileHow],
    [m.settings.keepHistory, m.settings.keepHistoryHow],
    [m.settings.keepSearches, m.settings.keepSearchesHow],
    [m.settings.keepSignals, m.settings.keepSignalsHow],
    [m.settings.keepBorder, m.settings.keepBorderHow],
    [m.settings.keepPush, m.settings.keepPushHow],
    [m.tripReport.title, m.tripReport.keepHow],
    [m.settings.keepLocation, m.settings.keepLocationHow],
  ] as const;
  return (
    <WazeCard>
      <Heading>{m.settings.retention}</Heading>
      <dl className="mt-3 space-y-3 text-sm">
        {rows.map(([what, how]) => (
          <div key={what}>
            <dt className="font-medium text-[var(--waze-text)]">{what}</dt>
            <dd className="text-[var(--waze-text-secondary)]">{how}</dd>
          </div>
        ))}
      </dl>
      <Link
        href="/privacy"
        className="mt-3 inline-flex min-h-11 items-center text-sm font-medium text-[var(--waze-accent-text)] hover:underline"
      >
        {m.legal.readPrivacy}
      </Link>
    </WazeCard>
  );
}

export function AccountCard() {
  const m = useMessages();
  const router = useRouter();
  const session = useUserStore((state) => state.session);
  const [deletePosts, setDeletePosts] = useState(false);
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  if (!session?.user) {
    return (
      <WazeCard>
        <Heading>{m.settings.account}</Heading>
        <Hint>{m.settings.signedOutHint}</Hint>
        <Link href="/profile" className="mt-3 inline-flex text-sm font-medium text-[var(--waze-accent-text)] hover:underline">
          {m.settings.signIn}
        </Link>
      </WazeCard>
    );
  }

  const remove = async () => {
    setBusy(true);
    setMessage(null);
    try {
      const response = await fetch("/api/account", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ confirm: true, delete_posts: deletePosts }),
      });
      if (!response.ok) throw new Error("failed");
      await signOut();
      router.replace("/");
    } catch {
      setMessage(m.settings.actionFailed);
      setBusy(false);
    }
  };

  return (
    <WazeCard>
      <Heading>{m.settings.account}</Heading>
      <Hint>{m.settings.exportHint}</Hint>
      <a href="/api/account" download className={`${buttonClass} mt-3`}>
        {m.settings.exportData}
      </a>
      <hr className="my-4 border-[var(--waze-border)]" />
      <h3 className="text-sm font-semibold text-[var(--waze-danger)]">{m.settings.deleteTitle}</h3>
      <Hint>{m.settings.deleteHint}</Hint>
      <Toggle checked={deletePosts} onChange={setDeletePosts} label={m.settings.deletePosts} hint={m.settings.deletePostsHint} />
      <label className="mt-3 block text-sm text-[var(--waze-text)]">
        {m.settings.deleteType}
        <input
          value={typed}
          onChange={(event) => setTyped(event.target.value)}
          className="mt-1 block w-48 rounded-lg border border-[var(--waze-border)] bg-transparent px-2 py-2"
          autoComplete="off"
        />
      </label>
      <button
        type="button"
        disabled={busy || !sameWord(typed, m.settings.deleteWord)}
        onClick={() => void remove()}
        className="mt-3 inline-flex min-h-11 items-center rounded-xl bg-[var(--waze-danger)] px-4 text-sm font-semibold text-white disabled:opacity-40"
      >
        {m.settings.deleteButton}
      </button>
      {message && <p className="mt-2 text-sm text-[var(--waze-danger)]">{message}</p>}
    </WazeCard>
  );
}

export function LocationCard() {
  return <LocationSettings />;
}

export function AboutCard() {
  const m = useMessages();
  return (
    <WazeCard>
      <h2 className="sr-only">{m.settings.about}</h2>
      <BrandMark size={44} nameClassName="text-2xl" />
      <p className="mt-2 text-sm font-medium text-[var(--waze-text)]">{m.brand.tagline}</p>
      <Hint>{m.settings.aboutText}</Hint>
      <div className="mt-3 flex flex-wrap gap-2">
        <Link href="/about" className={buttonClass}>
          {m.about.navLabel}
        </Link>
        <Link href="/impressum" className={buttonClass}>
          {m.settings.contact}
        </Link>
        <Link href="/privacy" className={buttonClass}>
          {m.legal.privacy}
        </Link>
        <Link href="/terms" className={buttonClass}>
          {m.legal.terms}
        </Link>
      </div>
    </WazeCard>
  );
}
