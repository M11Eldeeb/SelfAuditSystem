-- Workshop KPI: technicians' efficiency, productivity and utilisation.
-- The DMS "Technicians Activity Report" (from the daily e-mail, or uploaded): per technician and period, the sold (invoiced),
-- taken (worked), attended and clocked hours. A period of one day is that day; a period from the 1st is month to date.
create table if not exists self_audit_tech_activity (
  branch_id uuid not null references self_audit_branches (id) on delete cascade,
  tech_code text not null,
  period_from date not null,
  period_to date not null,
  tech_name text,
  team text,
  sold numeric not null default 0,
  taken numeric not null default 0,
  attended numeric not null default 0,
  to_jobs numeric not null default 0,
  to_idle numeric not null default 0,
  derived boolean not null default false, -- a day worked out from two month-to-date reports (no daily report for it)
  imported_at timestamptz not null default now(),
  primary key (branch_id, tech_code, period_from, period_to)
);
create index if not exists self_audit_tech_activity_to_idx on self_audit_tech_activity (period_to, branch_id);
alter table self_audit_tech_activity enable row level security;

create table if not exists self_audit_tech_imports (
  id uuid primary key default gen_random_uuid(),
  source text not null check (source in ('mail', 'upload')),
  gmail_message_id text,
  subject text,
  file_name text,
  received_at timestamptz,
  periods text,
  rows int not null default 0,
  imported_by uuid references self_audit_users (id) on delete set null,
  imported_by_name text,
  imported_at timestamptz not null default now()
);
create index if not exists self_audit_tech_imports_at_idx on self_audit_tech_imports (imported_at desc);
alter table self_audit_tech_imports enable row level security;

-- The workshop supervisor's list: who counts, their normal hours per weekday (Sunday first), when they started / left.
create table if not exists self_audit_technicians (
  branch_id uuid not null references self_audit_branches (id) on delete cascade,
  tech_code text not null,
  name text not null,
  counted boolean not null default true,
  week_hours numeric[] not null default '{8.5,8.5,8.5,8.5,5.5,0,8.5}',
  starts date,
  ends date,
  updated_by_name text,
  updated_at timestamptz not null default now(),
  primary key (branch_id, tech_code)
);
alter table self_audit_technicians enable row level security;

-- A day that differs from the normal hours: leave, sick, training, half day, overtime...
create table if not exists self_audit_tech_day_hours (
  branch_id uuid not null references self_audit_branches (id) on delete cascade,
  tech_code text not null,
  day date not null,
  hours numeric not null check (hours >= 0 and hours <= 24),
  reason text,
  set_by_name text,
  set_at timestamptz not null default now(),
  primary key (branch_id, tech_code, day)
);
alter table self_audit_tech_day_hours enable row level security;

-- The daily e-mail is read every hour in the morning (Saudi 07:20 - 12:20).
select cron.schedule('self-audit-workshop-kpi', '20 4-9 * * *', $$select public.call_cron_route('/api/cron/workshop-kpi')$$);
