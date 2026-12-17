-- Complaint cases: the MG complaints team (role complaints_team) opens a case from the screenshot of the complaints
-- system (MOC), asks the service advisor for documents of one or more WIPs, and the advisor answers in the portal with
-- the documents (saved in Google Drive under Warranty Documents / <Branch> / <WIP> / Complaint-<no.>). The team closes the
-- case or returns it. A case should be answered within 24 hours (due_at). Read and written only by the server.

create table if not exists self_audit_cx_cases (
  id uuid primary key default gen_random_uuid(),
  case_no text not null,                 -- the complaints system's number (e.g. 114590966), else a portal number
  ticket_no text,                        -- the internal ticket (e.g. 81341)
  title text,                            -- the complaint category / subject
  description text not null default '',
  branch_id uuid references self_audit_branches(id),
  branch_text text,                      -- as written in the complaints system
  advisor_id uuid references self_audit_users(id),
  advisor_text text,
  vin text,
  plate text,
  model text,
  model_year text,
  validity text,
  requests jsonb not null default '[]',  -- [{ wip, docs: [key], note }]
  team_note text,                        -- what the team asks the advisor
  advisor_note text,                     -- the advisor's answer
  status text not null default 'with_advisor' check (status in ('with_advisor', 'submitted', 'closed')),
  returned_count int not null default 0,
  events jsonb not null default '[]',    -- [{ at, by, kind, note }]
  created_by uuid references self_audit_users(id),
  created_by_name text,
  created_by_email text,
  created_at timestamptz not null default now(),
  sent_at timestamptz not null default now(),
  due_at timestamptz not null default (now() + interval '24 hours'),
  submitted_at timestamptz,
  closed_at timestamptz,
  closed_by_name text
);
create index if not exists self_audit_cx_cases_advisor_idx on self_audit_cx_cases (advisor_id, status);
create index if not exists self_audit_cx_cases_status_idx on self_audit_cx_cases (status, created_at desc);
alter table self_audit_cx_cases enable row level security;

create table if not exists self_audit_cx_files (
  id uuid primary key default gen_random_uuid(),
  case_id uuid not null references self_audit_cx_cases(id) on delete cascade,
  wip text not null,
  doc_key text not null,
  drive_file_id text not null unique,
  name text not null,
  mime_type text not null,
  size_bytes bigint not null default 0,
  uploaded_by uuid references self_audit_users(id),
  uploaded_by_name text,
  created_at timestamptz not null default now()
);
create index if not exists self_audit_cx_files_case_idx on self_audit_cx_files (case_id, wip, doc_key);
alter table self_audit_cx_files enable row level security;
