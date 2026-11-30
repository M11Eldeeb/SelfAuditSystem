-- Customer queue appointments: the reception managers and service managers upload the sheet too (their branch's rows only),
-- and the latest file is kept - one for all branches (e-mail / warranty officer) and one per branch.
-- The files hold customers' names and mobiles: a private bucket, read and written by the server only.
insert into storage.buckets (id, name, public, file_size_limit) values ('queue-appointments', 'queue-appointments', false, 10485760) on conflict (id) do nothing;
alter table self_audit_queue_appointment_imports add column if not exists branch_id uuid references self_audit_branches (id) on delete set null; -- empty: every branch
alter table self_audit_queue_appointment_imports add column if not exists storage_path text; -- the file kept (the latest one is at this path)
alter table self_audit_queue_appointment_imports add column if not exists imported_by_name text;
