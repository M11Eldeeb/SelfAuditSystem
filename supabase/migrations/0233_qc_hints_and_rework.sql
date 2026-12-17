-- Quality control:
-- 1. Hints: the warranty officers pick which claimed parts (main part names from the claims batches) may be shown to the
--    quality controllers as "common items to check" for the vehicle model they select - hidden parts only, not the
--    visible / easily traced ones. Only the picked names are ever shown.
-- 2. The QC purpose gets "rework" (the form asks: Quality Control, Rework, Comeback).

create table if not exists self_audit_qc_hint_parts (
  part_name text primary key,
  -- What the controller reads (e.g. "Steering gear - noise / play"); empty: the part name.
  label text,
  added_by_name text,
  created_at timestamptz not null default now()
);
alter table self_audit_qc_hint_parts enable row level security;
-- Read and written only by the server (service role).

-- Every main part name with how often it was claimed, and on which model codes (for the officers' picker).
create or replace function self_audit_qc_part_name_counts()
returns table (part_name text, claims bigint, models text[])
language sql stable security definer set search_path = public as $$
  select upper(trim(mp.part_name)) as part_name, count(*) as claims,
         array_agg(distinct c.vehicle_model) filter (where c.vehicle_model is not null) as models
  from self_audit_claim_main_part mp
  join self_audit_claims c on c.id = mp.claim_id
  where coalesce(trim(mp.part_name), '') <> ''
  group by 1
  order by 2 desc;
$$;

-- The picked parts most claimed on the given model codes.
create or replace function self_audit_qc_hints(codes text[], lim int default 12)
returns table (part_name text, label text, claims bigint)
language sql stable security definer set search_path = public as $$
  select upper(trim(mp.part_name)) as part_name, max(h.label) as label, count(*) as claims
  from self_audit_claim_main_part mp
  join self_audit_claims c on c.id = mp.claim_id
  join self_audit_qc_hint_parts h on h.part_name = upper(trim(mp.part_name))
  where upper(trim(c.vehicle_model)) = any (codes)
  group by 1
  order by 2 desc
  limit lim;
$$;

revoke all on function self_audit_qc_part_name_counts() from public, anon, authenticated;
revoke all on function self_audit_qc_hints(text[], int) from public, anon, authenticated;

alter table self_audit_qc_checks drop constraint if exists self_audit_qc_checks_purpose_check;
alter table self_audit_qc_checks add constraint self_audit_qc_checks_purpose_check
  check (purpose in ('quality_control', 'rework', 'back_job', 'test_drive_customer', 'test_drive_pre_repair', 'test_drive_post_repair', 'comeback', 'diagnosis_verification'));
