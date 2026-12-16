"use client";

import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useLocale, useMessages } from "@/components/i18n/LocaleProvider";
import { WazeCard } from "@/components/ui/WazeCard";
import { formatTemplate } from "@/lib/i18n/format-template";
import type { AdminOverview, AdminPinRow, AdminUserDetail, AdminUserRow } from "@/lib/admin/stats";

type Tab = "overview" | "users" | "email" | "community";
type Messages = ReturnType<typeof useMessages>;

const buttonClass =
  "waze-btn-secondary inline-flex min-h-11 items-center justify-center rounded-xl px-4 text-sm font-medium disabled:opacity-50";
const primaryClass =
  "waze-btn-primary inline-flex min-h-11 items-center justify-center rounded-xl px-4 text-sm font-semibold disabled:opacity-50";
const inputClass =
  "w-full rounded-xl border border-[var(--waze-border)] bg-[var(--waze-surface-elevated)] px-3 py-2.5 text-sm text-[var(--waze-text)]";

class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

async function getJson<T>(url: string): Promise<T> {
  const response = await fetch(url, { cache: "no-store" });
  if (!response.ok) throw new HttpError(response.status, await response.text());
  return (await response.json()) as T;
}

async function send(url: string, method: string, body?: unknown): Promise<{ ok: boolean; data: Record<string, unknown> }> {
  const response = await fetch(url, {
    method,
    headers: { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  }).catch(() => null);
  const data = response ? ((await response.json().catch(() => ({}))) as Record<string, unknown>) : {};
  return { ok: Boolean(response?.ok), data };
}

function useDate() {
  const locale = useLocale();
  return (value: string | null, withTime = false) =>
    value
      ? new Date(value).toLocaleString(locale, {
          day: "numeric",
          month: "short",
          year: "numeric",
          ...(withTime ? { hour: "2-digit", minute: "2-digit" } : {}),
        })
      : "—";
}

function Stat({ label, value }: { label: string; value: number | null | undefined }) {
  return (
    <div className="rounded-xl bg-[var(--waze-surface-elevated)] p-3">
      <div className="text-2xl font-bold tabular-nums text-[var(--waze-text)]">{value ?? "—"}</div>
      <div className="mt-0.5 text-xs text-[var(--waze-text-secondary)]">{label}</div>
    </div>
  );
}

function StatusLine({ loading, error, m }: { loading: boolean; error: unknown; m: Messages }) {
  if (loading) return <p className="text-sm text-[var(--waze-text-muted)]">{m.admin.loading}</p>;
  if (error) {
    const missing = error instanceof HttpError && error.status === 503;
    return <p className="text-sm text-[var(--waze-danger)]">{missing ? m.admin.notSetUp : m.admin.loadFailed}</p>;
  }
  return null;
}

export function AdminPanel() {
  const m = useMessages();
  const [tab, setTab] = useState<Tab>("overview");
  const gate = useQuery({
    queryKey: ["admin-overview"],
    queryFn: () => getJson<AdminOverview & { audience: { news: number; service: number } | null; email_configured: boolean }>("/api/admin/overview"),
    retry: false,
  });

  if (gate.isLoading) return <p className="text-sm text-[var(--waze-text-muted)]">{m.admin.loading}</p>;
  if (gate.error instanceof HttpError && gate.error.status === 404) {
    return <p className="text-sm text-[var(--waze-text-secondary)]">{m.admin.denied}</p>;
  }

  const tabs: { id: Tab; label: string }[] = [
    { id: "overview", label: m.admin.tabOverview },
    { id: "users", label: m.admin.tabUsers },
    { id: "email", label: m.admin.tabEmail },
    { id: "community", label: m.admin.tabCommunity },
  ];

  return (
    <div className="space-y-4">
        <div role="tablist" className="flex flex-wrap gap-2">
          {tabs.map((item) => (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={tab === item.id}
              onClick={() => setTab(item.id)}
              className={`waze-chip min-h-11 ${tab === item.id ? "waze-chip-active" : ""}`}
            >
              {item.label}
            </button>
          ))}
        </div>
        {gate.data && !gate.data.email_configured && (
          <p className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-sm text-[var(--waze-text)]">
            {m.admin.emailNotConfigured}
          </p>
        )}
        {tab === "overview" && <OverviewTab data={gate.data ?? null} error={gate.error} />}
        {tab === "users" && <UsersTab />}
        {tab === "email" && <EmailTab audience={gate.data?.audience ?? null} />}
        {tab === "community" && <CommunityTab />}
    </div>
  );
}

function OverviewTab({ data, error }: { data: AdminOverview | null; error: unknown }) {
  const m = useMessages();
  const date = useDate();
  if (!data) return <StatusLine loading={false} error={error ?? true} m={m} />;
  const max = Math.max(1, ...data.daily.map((point) => point.signups));
  return (
    <div className="space-y-4">
      <WazeCard>
        <h2 className="mb-3 text-base font-semibold text-[var(--waze-text)]">{m.admin.users}</h2>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <Stat label={m.admin.users} value={data.users.total} />
          <Stat label={m.admin.verified} value={data.users.verified} />
          <Stat label={m.admin.today} value={data.users.today} />
          <Stat label={m.admin.last7} value={data.users.last7} />
          <Stat label={m.admin.last30} value={data.users.last30} />
          <Stat label={m.admin.active7} value={data.users.active7} />
          <Stat label={m.admin.newsOptIn} value={data.users.newsOptIn} />
        </div>
        <h3 className="mt-4 mb-2 text-sm font-semibold text-[var(--waze-text)]">{m.admin.signupsChart}</h3>
        <div className="flex h-28 items-end gap-[2px]" role="img" aria-label={m.admin.signupsChart}>
          {data.daily.map((point) => (
            <div
              key={point.day}
              title={`${date(point.day)}: ${point.signups}`}
              className="flex-1 rounded-t bg-[var(--waze-accent)]"
              style={{ height: `${Math.max(2, (point.signups / max) * 100)}%`, opacity: point.signups ? 1 : 0.25 }}
            />
          ))}
        </div>
        <div className="mt-1 flex justify-between text-xs text-[var(--waze-text-muted)]">
          <span>{date(data.daily[0]?.day ?? null)}</span>
          <span>{date(data.daily.at(-1)?.day ?? null)}</span>
        </div>
      </WazeCard>
      <WazeCard>
        <h2 className="mb-3 text-base font-semibold text-[var(--waze-text)]">{m.admin.community}</h2>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <Stat label={m.admin.pinsActive} value={data.community.pinsActive} />
          <Stat label={m.admin.pins7} value={data.community.pins7} />
          <Stat label={m.admin.reportedOpen} value={data.community.reportedOpen} />
          <Stat label={m.admin.comments7} value={data.community.comments7} />
        </div>
      </WazeCard>
      <WazeCard>
        <h2 className="mb-3 text-base font-semibold text-[var(--waze-text)]">{m.admin.usage}</h2>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          <Stat label={m.admin.plans7} value={data.usage.plans7} />
          <Stat label={m.admin.borderReports7} value={data.usage.borderReports7} />
          <Stat label={m.admin.pushDevices} value={data.usage.pushDevices} />
        </div>
        <h3 className="mt-4 mb-2 text-sm font-semibold text-[var(--waze-text)]">{m.admin.emails30}</h3>
        {data.emails30 ? (
          <p className="text-sm tabular-nums text-[var(--waze-text-secondary)]">
            {data.emails30.sent} {m.admin.emailSent} · {data.emails30.failed} {m.admin.emailFailed} ·{" "}
            {data.emails30.skipped} {m.admin.emailSkipped}
          </p>
        ) : (
          <p className="text-sm text-[var(--waze-text-muted)]">{m.admin.notSetUp}</p>
        )}
      </WazeCard>
    </div>
  );
}

function UsersTab() {
  const m = useMessages();
  const date = useDate();
  const [query, setQuery] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [openId, setOpenId] = useState<string | null>(null);
  const list = useQuery({
    queryKey: ["admin-users", search, page],
    queryFn: () =>
      getJson<{ users: AdminUserRow[]; total: number; page: number; pageSize: number }>(
        `/api/admin/users?q=${encodeURIComponent(search)}&page=${page}`
      ),
  });
  const pages = list.data ? Math.max(1, Math.ceil(list.data.total / list.data.pageSize)) : 1;

  return (
    <WazeCard>
      <form
        className="mb-3 flex gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          setPage(1);
          setSearch(query.trim());
        }}
      >
        <input
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder={m.admin.search}
          aria-label={m.admin.search}
          className={inputClass}
        />
      </form>
      <StatusLine loading={list.isLoading} error={list.error} m={m} />
      <ul className="divide-y divide-[var(--waze-border)]">
        {list.data?.users.map((user) => (
          <li key={user.id} className="py-2.5">
            <button
              type="button"
              onClick={() => setOpenId(openId === user.id ? null : user.id)}
              className="flex w-full min-w-0 flex-col items-start gap-0.5 text-left"
              aria-expanded={openId === user.id}
            >
              <span className="w-full truncate text-sm font-medium text-[var(--waze-text)]">
                {user.name || user.email}{" "}
                <span className="font-normal text-[var(--waze-text-secondary)]">{user.name ? user.email : ""}</span>
              </span>
              <span className="text-xs text-[var(--waze-text-secondary)]">
                {m.admin.joined} {date(user.createdAt)} · {m.admin.lastSeen}{" "}
                {user.lastSeen ? date(user.lastSeen, true) : m.admin.never}
                {user.providers.length ? ` · ${user.providers.join(", ")}` : ""}
                {!user.emailVerified ? ` · ${m.admin.unverified}` : ""}
                {user.emailNews ? ` · ${m.admin.newsYes}` : ""}
                {user.pins ? ` · ${formatTemplate(m.admin.pinsCount, { n: user.pins })}` : ""}
              </span>
            </button>
            {openId === user.id && <UserDetail id={user.id} onDeleted={() => setOpenId(null)} />}
          </li>
        ))}
      </ul>
      {list.data && (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-sm text-[var(--waze-text-secondary)]">
          <span className="tabular-nums">
            {formatTemplate(m.admin.pageOf, { page: list.data.page, pages, total: list.data.total })}
          </span>
          <span className="flex gap-2">
            <button type="button" className={buttonClass} disabled={page <= 1} onClick={() => setPage(page - 1)}>
              {m.admin.prev}
            </button>
            <button type="button" className={buttonClass} disabled={page >= pages} onClick={() => setPage(page + 1)}>
              {m.admin.next}
            </button>
          </span>
        </div>
      )}
    </WazeCard>
  );
}

function UserDetail({ id, onDeleted }: { id: string; onDeleted: () => void }) {
  const m = useMessages();
  const date = useDate();
  const queryClient = useQueryClient();
  const [deletePosts, setDeletePosts] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const detail = useQuery({
    queryKey: ["admin-user", id],
    queryFn: () => getJson<{ user: AdminUserDetail }>(`/api/admin/users/${encodeURIComponent(id)}`),
  });
  const user = detail.data?.user;

  const remove = async () => {
    if (!user || !window.confirm(formatTemplate(m.admin.deleteConfirm, { email: user.email }))) return;
    const result = await send(`/api/admin/users/${encodeURIComponent(id)}`, "DELETE", {
      confirm: true,
      delete_posts: deletePosts,
    });
    if (result.ok) {
      setMessage(m.admin.deleted);
      await queryClient.invalidateQueries({ queryKey: ["admin-users"] });
      onDeleted();
    } else {
      setMessage(formatTemplate(m.admin.error, { error: String(result.data.error ?? "") }));
    }
  };

  const countLabels: Record<string, string> = {
    favorites: m.admin.countFavorites,
    history: m.admin.countHistory,
    vehicles: m.admin.countVehicles,
    checklists: m.admin.countChecklists,
    comments: m.admin.countComments,
    borderReports: m.admin.countBorderReports,
  };

  return (
    <div className="mt-2 rounded-xl bg-[var(--waze-surface-elevated)] p-3 text-sm">
      <StatusLine loading={detail.isLoading} error={detail.error} m={m} />
      {user && (
        <>
          <h4 className="font-semibold text-[var(--waze-text)]">{m.admin.counts}</h4>
          <p className="mt-1 text-[var(--waze-text-secondary)]">
            {Object.entries(user.counts)
              .map(([key, value]) => `${countLabels[key] ?? key}: ${value ?? "—"}`)
              .join(" · ")}
          </p>
          <h4 className="mt-3 font-semibold text-[var(--waze-text)]">{m.admin.recentEmails}</h4>
          {user.emails.length ? (
            <ul className="mt-1 space-y-0.5 text-[var(--waze-text-secondary)]">
              {user.emails.map((email, index) => (
                <li key={index}>
                  {date(email.createdAt, true)} · {email.kind} · {email.status}
                  {email.error ? ` (${email.error})` : ""}
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-1 text-[var(--waze-text-muted)]">{m.admin.noEmails}</p>
          )}
          <label className="mt-3 flex items-center gap-2 text-[var(--waze-text)]">
            <input
              type="checkbox"
              className="h-5 w-5 accent-[var(--waze-accent)]"
              checked={deletePosts}
              onChange={(event) => setDeletePosts(event.target.checked)}
            />
            {m.admin.deletePosts}
          </label>
          <button
            type="button"
            onClick={() => void remove()}
            className="mt-2 inline-flex min-h-11 items-center rounded-xl border border-[var(--waze-danger)] px-4 text-sm font-medium text-[var(--waze-danger)]"
          >
            {m.admin.deleteUser}
          </button>
        </>
      )}
      {message && <p className="mt-2 text-[var(--waze-text-secondary)]">{message}</p>}
    </div>
  );
}

interface CampaignRow {
  id: string;
  subject: string;
  audience: "news" | "service";
  status: "sending" | "done" | "failed";
  recipientCount: number;
  sentCount: number;
  failedCount: number;
  createdAt: string;
  error: string | null;
}

function EmailTab({ audience }: { audience: { news: number; service: number } | null }) {
  const m = useMessages();
  const date = useDate();
  const queryClient = useQueryClient();
  const [form, setForm] = useState({
    audience: "news" as "news" | "service",
    subject: "",
    body: "",
    buttonLabel: "",
    buttonUrl: "",
  });
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const history = useQuery({
    queryKey: ["admin-campaigns"],
    queryFn: () => getJson<{ campaigns: CampaignRow[] }>("/api/admin/campaigns"),
    refetchInterval: (query) =>
      query.state.data?.campaigns.some((campaign) => campaign.status === "sending") ? 5000 : false,
  });

  const payload = () => ({
    subject: form.subject.trim(),
    body: form.body.trim(),
    audience: form.audience,
    ...(form.buttonLabel.trim() && form.buttonUrl.trim()
      ? { button_label: form.buttonLabel.trim(), button_url: form.buttonUrl.trim() }
      : {}),
  });

  const test = async () => {
    setBusy(true);
    setMessage(null);
    const result = await send("/api/admin/campaigns/test", "POST", payload());
    setBusy(false);
    setMessage(
      result.ok
        ? formatTemplate(m.admin.testSent, { email: String(result.data.to ?? "") })
        : formatTemplate(m.admin.error, { error: String(result.data.error ?? "") })
    );
  };

  const start = async () => {
    const count = audience ? audience[form.audience] : 0;
    if (!window.confirm(formatTemplate(m.admin.sendConfirm, { subject: form.subject.trim(), n: count }))) return;
    setBusy(true);
    setMessage(null);
    const result = await send("/api/admin/campaigns", "POST", payload());
    setBusy(false);
    if (result.ok) {
      setMessage(m.admin.sendStarted);
      setForm((current) => ({ ...current, subject: "", body: "", buttonLabel: "", buttonUrl: "" }));
      await queryClient.invalidateQueries({ queryKey: ["admin-campaigns"] });
    } else {
      setMessage(formatTemplate(m.admin.error, { error: String(result.data.error ?? "") }));
    }
  };

  const ready = form.subject.trim().length >= 3 && form.body.trim().length >= 10;
  const statusLabel = { sending: m.admin.statusSending, done: m.admin.statusDone, failed: m.admin.statusFailed };

  return (
    <div className="space-y-4">
      <WazeCard>
        <h2 className="mb-3 text-base font-semibold text-[var(--waze-text)]">{m.admin.composeTitle}</h2>
        <fieldset className="space-y-2">
          <legend className="mb-1 text-sm font-medium text-[var(--waze-text)]">{m.admin.audience}</legend>
          {(["news", "service"] as const).map((value) => (
            <label key={value} className="flex items-start gap-2 text-sm text-[var(--waze-text)]">
              <input
                type="radio"
                name="audience"
                className="mt-0.5 h-5 w-5 accent-[var(--waze-accent)]"
                checked={form.audience === value}
                onChange={() => setForm({ ...form, audience: value })}
              />
              {formatTemplate(value === "news" ? m.admin.audienceNews : m.admin.audienceService, {
                n: audience ? audience[value] : "—",
              })}
            </label>
          ))}
          {form.audience === "service" && (
            <p className="text-xs text-[var(--waze-text-secondary)]">{m.admin.audienceServiceNote}</p>
          )}
        </fieldset>
        <label className="mt-3 block text-sm font-medium text-[var(--waze-text)]">
          {m.admin.subject}
          <input
            className={`${inputClass} mt-1`}
            maxLength={150}
            value={form.subject}
            onChange={(event) => setForm({ ...form, subject: event.target.value })}
          />
        </label>
        <label className="mt-3 block text-sm font-medium text-[var(--waze-text)]">
          {m.admin.body}
          <textarea
            className={`${inputClass} mt-1 min-h-48`}
            maxLength={10000}
            value={form.body}
            onChange={(event) => setForm({ ...form, body: event.target.value })}
          />
        </label>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <label className="block text-sm font-medium text-[var(--waze-text)]">
            {m.admin.buttonLabel}
            <input
              className={`${inputClass} mt-1`}
              maxLength={60}
              value={form.buttonLabel}
              onChange={(event) => setForm({ ...form, buttonLabel: event.target.value })}
            />
          </label>
          <label className="block text-sm font-medium text-[var(--waze-text)]">
            {m.admin.buttonUrl}
            <input
              className={`${inputClass} mt-1`}
              type="url"
              inputMode="url"
              value={form.buttonUrl}
              onChange={(event) => setForm({ ...form, buttonUrl: event.target.value })}
            />
          </label>
        </div>
        <div className="mt-4 flex flex-wrap gap-2">
          <button type="button" className={buttonClass} disabled={!ready || busy} onClick={() => void test()}>
            {m.admin.sendTest}
          </button>
          <button type="button" className={primaryClass} disabled={!ready || busy} onClick={() => void start()}>
            {m.admin.send}
          </button>
        </div>
        {message && <p className="mt-2 text-sm text-[var(--waze-text-secondary)]">{message}</p>}
      </WazeCard>
      <WazeCard>
        <div className="mb-2 flex items-center justify-between gap-2">
          <h2 className="text-base font-semibold text-[var(--waze-text)]">{m.admin.history}</h2>
          <button type="button" className={buttonClass} onClick={() => void history.refetch()}>
            {m.admin.refresh}
          </button>
        </div>
        <StatusLine loading={history.isLoading} error={history.error} m={m} />
        {history.data && !history.data.campaigns.length && (
          <p className="text-sm text-[var(--waze-text-muted)]">{m.admin.noCampaigns}</p>
        )}
        <ul className="divide-y divide-[var(--waze-border)]">
          {history.data?.campaigns.map((campaign) => (
            <li key={campaign.id} className="py-2.5 text-sm">
              <div className="font-medium text-[var(--waze-text)]">{campaign.subject}</div>
              <div className="text-xs tabular-nums text-[var(--waze-text-secondary)]">
                {date(campaign.createdAt, true)} · {campaign.audience} · {statusLabel[campaign.status]} ·{" "}
                {formatTemplate(m.admin.campaignCounts, {
                  sent: campaign.sentCount,
                  total: campaign.recipientCount,
                  failed: campaign.failedCount,
                })}
                {campaign.error ? ` · ${campaign.error}` : ""}
              </div>
            </li>
          ))}
        </ul>
      </WazeCard>
    </div>
  );
}

function CommunityTab() {
  const m = useMessages();
  const date = useDate();
  const queryClient = useQueryClient();
  const [filter, setFilter] = useState<"reported" | "recent" | "hidden">("reported");
  const pins = useQuery({
    queryKey: ["admin-pins", filter],
    queryFn: () => getJson<{ pins: AdminPinRow[] }>(`/api/admin/pins?filter=${filter}`),
  });

  const act = async (pin: AdminPinRow, action: "hide" | "unhide" | "delete") => {
    if (action === "delete" && !window.confirm(m.admin.deletePinConfirm)) return;
    const url = `/api/admin/pins/${encodeURIComponent(pin.id)}`;
    await (action === "delete" ? send(url, "DELETE") : send(url, "PATCH", { hidden: action === "hide" }));
    await queryClient.invalidateQueries({ queryKey: ["admin-pins"] });
  };

  const filters = [
    { id: "reported" as const, label: m.admin.filterReported },
    { id: "recent" as const, label: m.admin.filterRecent },
    { id: "hidden" as const, label: m.admin.filterHidden },
  ];

  return (
    <WazeCard>
      <div className="mb-3 flex flex-wrap gap-2">
        {filters.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setFilter(item.id)}
            className={`waze-chip min-h-11 ${filter === item.id ? "waze-chip-active" : ""}`}
          >
            {item.label}
          </button>
        ))}
      </div>
      <StatusLine loading={pins.isLoading} error={pins.error} m={m} />
      {pins.data && !pins.data.pins.length && <p className="text-sm text-[var(--waze-text-muted)]">{m.admin.noPins}</p>}
      <ul className="divide-y divide-[var(--waze-border)]">
        {pins.data?.pins.map((pin) => (
          <li key={pin.id} className="py-3 text-sm">
            <div className="font-medium text-[var(--waze-text)]">
              {pin.title}{" "}
              <span className="text-xs font-normal text-[var(--waze-text-secondary)]">
                {pin.category}
                {pin.hidden ? ` · ${m.admin.hiddenBadge}` : ""}
                {pin.expired ? ` · ${m.admin.expiredBadge}` : ""}
              </span>
            </div>
            {pin.body && <p className="mt-0.5 break-words text-[var(--waze-text-secondary)]">{pin.body}</p>}
            <p className="mt-0.5 text-xs text-[var(--waze-text-secondary)]">
              {date(pin.createdAt, true)} · {pin.author ?? m.admin.anonymous}
              {pin.reports ? ` · ${formatTemplate(m.admin.reportsCount, { n: pin.reports })}` : ""}
              {pin.reasons.length ? ` (${pin.reasons.join(", ")})` : ""}
            </p>
            <div className="mt-2 flex flex-wrap gap-2">
              <a
                className={buttonClass}
                href={`https://www.openstreetmap.org/?mlat=${pin.lat}&mlon=${pin.lng}#map=15/${pin.lat}/${pin.lng}`}
                target="_blank"
                rel="noreferrer"
              >
                {m.admin.openOnMap}
              </a>
              <button type="button" className={buttonClass} onClick={() => void act(pin, pin.hidden ? "unhide" : "hide")}>
                {pin.hidden ? m.admin.unhide : m.admin.hide}
              </button>
              <button
                type="button"
                onClick={() => void act(pin, "delete")}
                className="inline-flex min-h-11 items-center rounded-xl border border-[var(--waze-danger)] px-4 text-sm font-medium text-[var(--waze-danger)]"
              >
                {m.admin.deletePin}
              </button>
            </div>
          </li>
        ))}
      </ul>
    </WazeCard>
  );
}
