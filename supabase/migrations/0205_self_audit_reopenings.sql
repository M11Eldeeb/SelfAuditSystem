-- Self audit: a warranty officer reopens a cycle for ONE branch after the deadline, for a limited time. While it is open
-- the branch can submit the claims it missed; when the time is over they are locked again. Read and written by the
-- server only (service role): RLS on, no policies.
create table if not exists self_audit_cycle_reopenings (
  id uuid primary key default gen_random_uuid(),
  cycle_id uuid not null references self_audit_audit_cycles (id) on delete cascade,
  branch_id uuid not null references self_audit_branches (id) on delete cascade,
  opened_at timestamptz not null default now(),
  closes_at timestamptz not null,
  -- Closed early by an officer (or because the result was finalized); empty = it ran, or still runs, to closes_at.
  closed_at timestamptz,
  opened_by uuid references self_audit_users (id) on delete set null,
  opened_by_name text,
  check (closes_at > opened_at)
);
create index if not exists self_audit_cycle_reopenings_idx on self_audit_cycle_reopenings (cycle_id, branch_id, opened_at desc);
alter table self_audit_cycle_reopenings enable row level security;
