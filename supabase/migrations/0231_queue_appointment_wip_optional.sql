-- Customer queue: an appointment added by hand (the receptionist books it on the phone) may have no WIP number yet.
-- The kiosk finds it by mobile. Sheet appointments always have a WIP; unique (branch, WIP, day) still holds for them.
alter table self_audit_queue_appointments alter column wip_no drop not null;
