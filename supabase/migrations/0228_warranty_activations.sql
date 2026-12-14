-- Warranty Activation (the customer's form, in place of the Google Form "Warranty Activation / تفعيل الضمان"):
-- the customer fills it in on the portal's public page /activate (no sign-in); the branch's warranty admins get an
-- e-mail and mark it activated on Warranty Activations. The invoice and registration card photos are in Google Drive
-- (files: [{kind, id, name, mime}]). Read and written only by the server (service role) - no policies.

create table if not exists public.self_audit_warranty_activations (
  id uuid primary key default gen_random_uuid(),
  ref text not null unique,
  created_at timestamptz not null default now(),
  lang text not null default 'ar' check (lang in ('ar', 'en')),
  customer_name text not null,
  phone text not null,
  vin text not null,
  purchase_date date not null,
  from_jmm boolean not null,
  showroom text,
  model text,
  mileage text,
  region text,
  has_comment boolean not null default false,
  comment text,
  branch_id uuid not null references public.self_audit_branches(id),
  files jsonb not null default '[]'::jsonb,
  status text not null default 'new' check (status in ('new', 'activated', 'rejected')),
  staff_note text,
  handled_by uuid references public.self_audit_users(id) on delete set null,
  handled_at timestamptz
);

create index if not exists self_audit_warranty_activations_branch_idx on public.self_audit_warranty_activations (branch_id, created_at desc);
create index if not exists self_audit_warranty_activations_status_idx on public.self_audit_warranty_activations (status, created_at desc);
create index if not exists self_audit_warranty_activations_vin_idx on public.self_audit_warranty_activations (vin);

alter table public.self_audit_warranty_activations enable row level security;
