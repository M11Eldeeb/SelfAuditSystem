-- "View as": a warranty officer looks at the portal as another account (nothing can be changed meanwhile). Every time is
-- kept here. Read and written by the server only (service role): RLS on, no policies.
create table if not exists self_audit_view_as_log (
  id uuid primary key default gen_random_uuid(),
  officer_id uuid references self_audit_users (id) on delete set null,
  officer_name text not null,
  target_id uuid references self_audit_users (id) on delete set null,
  target_name text not null,
  target_role text not null,
  started_at timestamptz not null default now(),
  ended_at timestamptz -- empty: the hour ran out, or still looking
);
create index if not exists self_audit_view_as_log_idx on self_audit_view_as_log (started_at desc);
alter table self_audit_view_as_log enable row level security;
