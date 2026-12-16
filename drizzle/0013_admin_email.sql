-- Admin panel and e-mail: newsletter consent on the profile, a log of every
-- e-mail sent (kept 180 days) and the announcements sent from /admin.
-- Apply after drizzle/0012_pin_segment.sql. Safe to run twice.

alter table profiles add column if not exists email_news boolean not null default false;
alter table profiles add column if not exists email_news_at timestamptz;
-- The language the driver used when the profile was made or consent was given,
-- so announcements can use the right footer language.
alter table profiles add column if not exists locale text;

create table if not exists email_campaigns (
  id uuid primary key default gen_random_uuid(),
  subject text not null,
  body text not null,
  button_label text,
  button_url text,
  -- news: drivers who opted in; service: every confirmed address (important notices only)
  audience text not null check (audience in ('news', 'service')),
  status text not null default 'sending' check (status in ('sending', 'done', 'failed')),
  recipient_count integer not null default 0,
  sent_count integer not null default 0,
  failed_count integer not null default 0,
  created_by text not null,
  error text,
  created_at timestamptz not null default now(),
  finished_at timestamptz
);

create index if not exists email_campaigns_created_idx on email_campaigns (created_at desc);

create table if not exists email_log (
  id uuid primary key default gen_random_uuid(),
  user_id text references "user" (id) on delete set null,
  email text not null,
  -- verify | reset | changed | welcome | campaign | test
  kind text not null,
  campaign_id uuid references email_campaigns (id) on delete set null,
  -- sent | failed | skipped
  status text not null,
  provider_id text,
  error text,
  created_at timestamptz not null default now()
);

create index if not exists email_log_created_idx on email_log (created_at desc);
create index if not exists email_log_campaign_idx on email_log (campaign_id);
create index if not exists email_log_user_idx on email_log (user_id);
