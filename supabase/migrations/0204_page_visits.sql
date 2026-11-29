-- User activity: which pages each account opens (one row per account, day and page; Saudi days) and when it was last seen.
-- Page names only (no ids, no search words). Written and read by the server only (service role): RLS on, no policies.
create table if not exists self_audit_page_visits (
  user_id uuid not null references self_audit_users (id) on delete cascade,
  day date not null,
  page text not null check (length(page) <= 200),
  visits integer not null default 0,
  first_at timestamptz not null default now(),
  last_at timestamptz not null default now(),
  primary key (user_id, day, page)
);
create index if not exists self_audit_page_visits_day_idx on self_audit_page_visits (day);
create index if not exists self_audit_page_visits_last_idx on self_audit_page_visits (last_at);
alter table self_audit_page_visits enable row level security;

-- A page was opened (p_open) or is still on screen (not p_open: only the last-seen time moves).
create or replace function self_audit_record_visit(p_user uuid, p_page text, p_open boolean)
returns void language sql set search_path = public as $$
  insert into self_audit_page_visits (user_id, day, page, visits)
  values (p_user, (now() at time zone 'Asia/Riyadh')::date, p_page, case when p_open then 1 else 0 end)
  on conflict (user_id, day, page) do update
    set visits = self_audit_page_visits.visits + excluded.visits, last_at = now();
$$;

-- The activity page's figures for the last p_days days (1 = today), as one JSON value.
create or replace function self_audit_visit_stats(p_days integer)
returns jsonb language sql stable set search_path = public as $$
  with v as (
    select * from self_audit_page_visits
    where day > (now() at time zone 'Asia/Riyadh')::date - p_days
  )
  select jsonb_build_object(
    'since', (select min(first_at) from self_audit_page_visits),
    'last', coalesce((select jsonb_agg(x) from (
      select distinct on (user_id) user_id, last_at, page from self_audit_page_visits order by user_id, last_at desc) x), '[]'::jsonb),
    'users', coalesce((select jsonb_agg(x) from (
      select user_id, sum(visits)::int as visits, count(distinct day)::int as days from v group by user_id) x), '[]'::jsonb),
    'pages', coalesce((select jsonb_agg(x) from (
      select user_id, page, sum(visits)::int as visits from v group by user_id, page) x), '[]'::jsonb)
  );
$$;

revoke all on function self_audit_record_visit(uuid, text, boolean) from public, anon, authenticated;
revoke all on function self_audit_visit_stats(integer) from public, anon, authenticated;
grant execute on function self_audit_record_visit(uuid, text, boolean) to service_role;
grant execute on function self_audit_visit_stats(integer) to service_role;
