-- Customer queue: who is at the desk today, and the receptionist.
-- 1. Presence: one row each time an advisor arrives, goes on a break, comes back or leaves, or the reception manager sets
--    it. The latest row of the (Saudi) day is the advisor's status; no row today = not arrived yet, so it starts again
--    every morning by itself. Read and written by the server only (service role): RLS on, no policies.
create table if not exists self_audit_queue_presence (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references self_audit_users (id) on delete cascade,
  branch_id uuid not null references self_audit_branches (id) on delete cascade,
  day date not null default (now() at time zone 'Asia/Riyadh')::date,
  status text not null check (status in ('available', 'break', 'off')),
  -- Quick Service customers counted for someone who came later / was away, so the sharing goes on from the others' count.
  quick_credit integer not null default 0 check (quick_credit >= 0),
  at timestamptz not null default now(),
  set_by uuid references self_audit_users (id) on delete set null, -- the advisor, or the manager who set it
  set_by_name text
);
create index if not exists self_audit_queue_presence_idx on self_audit_queue_presence (branch_id, day, user_id, at desc);
alter table self_audit_queue_presence enable row level security;

-- 2. The receptionist adds customers who cannot join by themselves; the ticket says who added it.
alter table self_audit_users drop constraint if exists self_audit_users_queue_role_check;
alter table self_audit_users add constraint self_audit_users_queue_role_check
  check (queue_role in ('advisor', 'parts_advisor', 'manager', 'receptionist'));
alter table self_audit_queue_tickets add column if not exists added_by uuid references self_audit_users (id) on delete set null;
alter table self_audit_queue_tickets add column if not exists added_by_name text;
