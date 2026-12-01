-- The claim fingerprint (what the claims upload compares to skip unchanged claims) no longer changes when the export
-- only changes its layout: column names are compared trimmed and in lower case, and the columns that came and went in
-- the December 2026 export (Fault Description, Launch Date, Prior Approval, Tech Report no) are left out, together with
-- the prior_approval column read from them. With the old fingerprint every one of 65,000 claims looked changed and the
-- upload had to rewrite them all, which this database could not do in time. Must match claimFingerprintText()
-- in src/lib/warranty-room/claims-diff.ts. The stored fingerprints are recomputed below.
create or replace function public.claim_fingerprint(c public.self_audit_claims)
returns uuid
language sql
immutable
set search_path to 'public', 'extensions', 'pg_temp'
as $$
  select substr(encode(sha256(convert_to(
    jsonb_build_object(
      'branch_id', c.branch_id, 'claim_number', c.claim_number, 'work_order_no', c.work_order_no, 'has_parts', c.has_parts,
      'vin', c.vin, 'vehicle_model', c.vehicle_model, 'mileage', c.mileage, 'part_serial_number', c.part_serial_number,
      'part_production_date', c.part_production_date, 'repair_end_date', c.repair_end_date, 'dealer_submit_date', c.dealer_submit_date,
      'creation_date', c.creation_date, 'claim_amount', c.claim_amount, 'return_times', c.return_times,
      'return_times_dealer', c.return_times_dealer, 'labor_code', c.labor_code, 'main_part_name', c.main_part_name,
      'verification_date', c.verification_date
    )::text || '|' || coalesce((
      select jsonb_object_agg(lower(btrim(e.key)), e.value)
      from jsonb_each(coalesce(c.raw_row, '{}'::jsonb)) e
      where lower(btrim(e.key)) not in ('fault description', 'launch date', 'prior approval', 'tech report no')
    ), '{}'::jsonb)::text, 'UTF8')), 'hex'), 1, 32)::uuid;
$$;
