-- Warranty Activation: the old Google Form's answers (sheet "Warranty Activation Responses", tab "Form Responses 1") are
-- copied into the same table, so the portal shows both. Cars not sold yet still carry the old QR code.
--   source     'portal' (the portal's form) or 'google_form' (copied from the sheet)
--   sheet_key  the sheet row (timestamp + VIN), so a row is copied once and its status is kept
--   file_links the old form's Google Drive links (invoice, registration card): [{kind, url}]
-- The old form did not check its answers: purchase date, branch and "bought from Jiad" may be missing.

alter table public.self_audit_warranty_activations
  add column if not exists source text not null default 'portal' check (source in ('portal', 'google_form')),
  add column if not exists sheet_key text unique,
  add column if not exists file_links jsonb not null default '[]'::jsonb;

alter table public.self_audit_warranty_activations alter column purchase_date drop not null;
alter table public.self_audit_warranty_activations alter column from_jmm drop not null;
alter table public.self_audit_warranty_activations alter column branch_id drop not null;
