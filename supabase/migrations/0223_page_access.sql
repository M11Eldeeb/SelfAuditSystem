-- Page access: the warranty officers decide, per role, which pages it sees and whether it may change things there
-- (lib/page-access). No row: the role keeps the page as it has it ("edit"). Warranty officers always have everything.
create table if not exists public.self_audit_page_access (
  role text not null,
  page text not null,
  level text not null check (level in ('hidden', 'view', 'edit')),
  updated_by_name text,
  updated_at timestamptz not null default now(),
  primary key (role, page)
);
alter table public.self_audit_page_access enable row level security;
