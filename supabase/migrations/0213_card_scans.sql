-- Card reader: the registration cards a service advisor reads with the phone, shown on the same person's PC to copy.
-- Personal data (owner's name and ID): read and written by the server only, for the person who scanned, and deleted after 24 hours.
create table if not exists self_audit_card_scans (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references self_audit_users (id) on delete cascade,
  fields jsonb not null default '{}'::jsonb,
  photo text, -- the card (small JPEG, base64), to check the reading against
  created_at timestamptz not null default now()
);
create index if not exists self_audit_card_scans_user_idx on self_audit_card_scans (user_id, created_at desc);
create index if not exists self_audit_card_scans_created_idx on self_audit_card_scans (created_at);
alter table self_audit_card_scans enable row level security; -- no policies: the server only
