-- Maintenance Schedule and Oil Specification: a photo per vehicle model, and who sees / edits what (set by the warranty
-- officers, per role).

-- The model's photo (in the private bucket below; shown through short-lived signed links).
alter table public.self_audit_maint_models add column if not exists photo_path text;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('maintenance-photos', 'maintenance-photos', false, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

-- One row per role. A role without a row keeps the defaults: sees the page and the part numbers; only warranty officers and
-- the technical team edit. Warranty officers always see and edit everything.
create table if not exists public.self_audit_maint_access (
  role text primary key,
  can_view boolean not null default true,
  see_parts boolean not null default true,
  can_edit boolean not null default false,
  updated_by_name text,
  updated_at timestamptz not null default now()
);
alter table public.self_audit_maint_access enable row level security;
