/**
 * Numbers for the admin dashboard and the user list. Raw SQL through the app
 * pool; any table that is not set up yet gives null instead of an error.
 */
import { sql, type SQL } from "drizzle-orm";
import { getDb } from "@/lib/db";

type Row = Record<string, unknown>;

async function rows(query: SQL): Promise<Row[] | null> {
  try {
    const result = await getDb().execute(query);
    return result.rows as Row[];
  } catch {
    return null;
  }
}

async function count(query: SQL): Promise<number | null> {
  const result = await rows(query);
  if (!result?.[0]) return null;
  const value = Object.values(result[0])[0];
  return value === null || value === undefined ? null : Number(value);
}

function iso(value: unknown): string | null {
  if (value instanceof Date) return value.toISOString();
  return typeof value === "string" ? new Date(value).toISOString() : null;
}

export interface DailyPoint {
  day: string;
  signups: number;
}

export interface AdminOverview {
  days: number;
  users: {
    total: number | null;
    verified: number | null;
    today: number | null;
    last7: number | null;
    last30: number | null;
    active7: number | null;
    newsOptIn: number | null;
  };
  daily: DailyPoint[];
  community: {
    pinsTotal: number | null;
    pinsActive: number | null;
    pins7: number | null;
    reportedOpen: number | null;
    comments7: number | null;
  };
  usage: {
    plans7: number | null;
    borderReports7: number | null;
    pushDevices: number | null;
  };
  emails30: { sent: number; failed: number; skipped: number } | null;
}

export async function adminOverview(days = 30): Promise<AdminOverview> {
  const span = Math.min(Math.max(Math.round(days), 7), 180);
  const [
    total,
    verified,
    today,
    last7,
    last30,
    active7,
    newsOptIn,
    daily,
    pinsTotal,
    pinsActive,
    pins7,
    reportedOpen,
    comments7,
    plans7,
    borderReports7,
    pushDevices,
    emails,
  ] = await Promise.all([
    count(sql`select count(*) from "user"`),
    count(sql`select count(*) from "user" where "emailVerified"`),
    count(sql`select count(*) from "user" where "createdAt" >= date_trunc('day', now())`),
    count(sql`select count(*) from "user" where "createdAt" >= now() - interval '7 days'`),
    count(sql`select count(*) from "user" where "createdAt" >= now() - interval '30 days'`),
    count(sql`select count(distinct "userId") from session where "updatedAt" >= now() - interval '7 days'`),
    count(sql`select count(*) from profiles where email_news`),
    rows(sql`
      select to_char(d.day, 'YYYY-MM-DD') as day, count(u.id)::int as signups
      from generate_series(date_trunc('day', now()) - make_interval(days => ${span - 1}), date_trunc('day', now()), interval '1 day') as d(day)
      left join "user" u on date_trunc('day', u."createdAt") = d.day
      group by d.day order by d.day`),
    count(sql`select count(*) from community_pins`),
    count(sql`select count(*) from community_pins where hidden_at is null and (expires_at is null or expires_at > now())`),
    count(sql`select count(*) from community_pins where created_at >= now() - interval '7 days'`),
    count(sql`select count(distinct r.pin_id) from community_pin_reports r join community_pins p on p.id = r.pin_id where p.hidden_at is null`),
    count(sql`select count(*) from pin_comments where created_at >= now() - interval '7 days'`),
    count(sql`select count(*) from route_history where created_at >= now() - interval '7 days'`),
    count(sql`select count(*) from border_wait_reports where created_at >= now() - interval '7 days'`),
    count(sql`select count(*) from push_subscriptions`),
    rows(sql`select status, count(*)::int as n from email_log where created_at >= now() - interval '30 days' group by status`),
  ]);
  const emailCounts = emails
    ? {
        sent: Number(emails.find((r) => r.status === "sent")?.n ?? 0),
        failed: Number(emails.find((r) => r.status === "failed")?.n ?? 0),
        skipped: Number(emails.find((r) => r.status === "skipped")?.n ?? 0),
      }
    : null;
  return {
    days: span,
    users: { total, verified, today, last7, last30, active7, newsOptIn },
    daily: (daily ?? []).map((r) => ({ day: String(r.day), signups: Number(r.signups) })),
    community: { pinsTotal, pinsActive, pins7, reportedOpen, comments7 },
    usage: { plans7, borderReports7, pushDevices },
    emails30: emailCounts,
  };
}

export interface AdminUserRow {
  id: string;
  email: string;
  name: string;
  emailVerified: boolean;
  createdAt: string | null;
  lastSeen: string | null;
  providers: string[];
  pins: number;
  emailNews: boolean | null;
}

export const USERS_PAGE_SIZE = 50;

export async function listAdminUsers(input: { query?: string; page?: number }): Promise<{
  users: AdminUserRow[];
  total: number;
  page: number;
  pageSize: number;
}> {
  const page = Math.max(1, Math.floor(input.page ?? 1));
  const term = input.query?.trim() ? `%${input.query.trim().replace(/[%_\\]/g, (c) => `\\${c}`)}%` : null;
  const where = term ? sql`where u.email ilike ${term} or u.name ilike ${term}` : sql``;
  const offset = (page - 1) * USERS_PAGE_SIZE;
  const db = getDb();
  const totalResult = await db.execute(sql`select count(*)::int as n from "user" u ${where}`);
  const list = await db.execute(sql`
    select u.id, u.email, u.name, u."emailVerified" as verified, u."createdAt" as created,
      (select max(s."updatedAt") from session s where s."userId" = u.id) as last_seen,
      (select coalesce(array_agg(distinct a."providerId"), '{}') from account a where a."userId" = u.id) as providers,
      (select count(*)::int from community_pins p where p.user_id = u.id) as pins
    from "user" u ${where}
    order by u."createdAt" desc
    limit ${USERS_PAGE_SIZE} offset ${offset}`);
  const ids = (list.rows as Row[]).map((r) => String(r.id));
  const news = new Map<string, boolean>();
  if (ids.length) {
    const consent = await rows(
      sql`select user_id, email_news from profiles where user_id in (${sql.join(ids.map((id) => sql`${id}`), sql`, `)})`
    );
    for (const r of consent ?? []) news.set(String(r.user_id), Boolean(r.email_news));
    if (!consent) ids.forEach((id) => news.delete(id));
  }
  return {
    users: (list.rows as Row[]).map((r) => ({
      id: String(r.id),
      email: String(r.email),
      name: String(r.name ?? ""),
      emailVerified: Boolean(r.verified),
      createdAt: iso(r.created),
      lastSeen: iso(r.last_seen),
      providers: Array.isArray(r.providers) ? (r.providers as string[]) : [],
      pins: Number(r.pins ?? 0),
      emailNews: news.has(String(r.id)) ? news.get(String(r.id))! : null,
    })),
    total: Number((totalResult.rows[0] as Row | undefined)?.n ?? 0),
    page,
    pageSize: USERS_PAGE_SIZE,
  };
}

export interface AdminUserDetail extends AdminUserRow {
  counts: Record<string, number | null>;
  emails: { kind: string; status: string; error: string | null; createdAt: string | null }[];
}

export async function adminUserDetail(userId: string): Promise<AdminUserDetail | null> {
  const base = await rows(sql`select id, email from "user" where id = ${userId}`);
  if (!base?.length) return null;
  const listed = await listAdminUsers({ query: String(base[0]!.email), page: 1 });
  const row = listed.users.find((u) => u.id === userId);
  if (!row) return null;
  const [favorites, history, vehicles, checklists, comments, borderReports, emails] = await Promise.all([
    count(sql`select (select count(*) from favorite_routes where user_id = ${userId}) + (select count(*) from favorite_places where user_id = ${userId})`),
    count(sql`select count(*) from route_history where user_id = ${userId}`),
    count(sql`select count(*) from user_vehicles where user_id = ${userId}`),
    count(sql`select count(*) from user_checklists where user_id = ${userId}`),
    count(sql`select count(*) from pin_comments where user_id = ${userId}`),
    count(sql`select count(*) from border_wait_reports where user_id = ${userId}`),
    rows(sql`select kind, status, error, created_at from email_log where user_id = ${userId} order by created_at desc limit 20`),
  ]);
  return {
    ...row,
    counts: { favorites, history, vehicles, checklists, comments, borderReports },
    emails: (emails ?? []).map((r) => ({
      kind: String(r.kind),
      status: String(r.status),
      error: r.error ? String(r.error) : null,
      createdAt: iso(r.created_at),
    })),
  };
}

export interface AdminPinRow {
  id: string;
  category: string;
  title: string;
  body: string | null;
  lat: number;
  lng: number;
  createdAt: string | null;
  hidden: boolean;
  expired: boolean;
  reports: number;
  reasons: string[];
  author: string | null;
}

export async function listAdminPins(filter: "reported" | "recent" | "hidden"): Promise<AdminPinRow[]> {
  const where =
    filter === "reported"
      ? sql`where exists (select 1 from community_pin_reports r where r.pin_id = p.id)`
      : filter === "hidden"
        ? sql`where p.hidden_at is not null`
        : sql``;
  const result = await rows(sql`
    select p.id, p.category, p.title, p.body, p.lat, p.lng, p.created_at, p.hidden_at, p.expires_at,
      (select count(*)::int from community_pin_reports r where r.pin_id = p.id) as reports,
      (select coalesce(array_agg(r.reason), '{}') from community_pin_reports r where r.pin_id = p.id) as reasons,
      u.email as author
    from community_pins p left join "user" u on u.id = p.user_id
    ${where}
    order by ${filter === "reported" ? sql`reports desc, p.created_at desc` : sql`p.created_at desc`}
    limit 100`);
  const now = Date.now();
  return (result ?? []).map((r) => ({
    id: String(r.id),
    category: String(r.category),
    title: String(r.title),
    body: r.body ? String(r.body) : null,
    lat: Number(r.lat),
    lng: Number(r.lng),
    createdAt: iso(r.created_at),
    hidden: r.hidden_at !== null && r.hidden_at !== undefined,
    expired: r.expires_at ? new Date(String(r.expires_at)).getTime() < now : false,
    reports: Number(r.reports ?? 0),
    reasons: Array.isArray(r.reasons) ? (r.reasons as string[]) : [],
    author: r.author ? String(r.author) : null,
  }));
}

export async function setPinHidden(pinId: string, hidden: boolean): Promise<boolean> {
  const result = await getDb().execute(
    sql`update community_pins set hidden_at = ${hidden ? sql`now()` : sql`null`} where id = ${pinId}`
  );
  return (result.rowCount ?? 0) > 0;
}

export async function deletePin(pinId: string): Promise<boolean> {
  const result = await getDb().execute(sql`delete from community_pins where id = ${pinId}`);
  return (result.rowCount ?? 0) > 0;
}
