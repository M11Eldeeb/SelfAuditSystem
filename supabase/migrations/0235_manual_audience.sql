-- Warranty Manual: who sees each guide. only_for = the manual roles (lib/manual/roles MANUAL_ROLES keys) that see the
-- guide; empty = everyone the manual is open to (Page access). The people who write the manual always see every guide.
alter table public.self_audit_manuals add column if not exists only_for jsonb not null default '[]'::jsonb;
