-- Complaints team accounts have no branch (all MG branches): allow the role in the branch check of self_audit_users.
alter table self_audit_users drop constraint if exists branch_admin_requires_branch;
alter table self_audit_users add constraint branch_admin_requires_branch check (
  ((role)::text = any (array['branch_admin', 'workshop_supervisor', 'team_leader', 'service_manager', 'technician', 'claims_reviewer', 'service_advisor', 'quality_controller']) and branch_id is not null)
  or (role)::text = any (array['officer', 'finance', 'technical', 'manager', 'national_manager', 'data_analyst', 'queue_user', 'quality_supervisor', 'complaints_team'])
);
