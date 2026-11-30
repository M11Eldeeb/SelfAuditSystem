-- Server-only functions: only the portal's server (service role) and pg_cron may call them. Their own migrations revoked
-- them from signed-in users, but the grants came back (the schema's default privileges give EXECUTE to authenticated on
-- every function that is re-created), so any signed-in account - a technician included - could call them through the
-- public API: start the site's scheduled jobs (call_cron_route) or read every branch's claim amounts and payments.
revoke all on function public.call_cron_route(text) from public, anon, authenticated;
revoke all on function public.claims_month_series(uuid[], date, date) from public, anon, authenticated;
revoke all on function public.payment_order_breakdown() from public, anon, authenticated;
revoke all on function public.pending_settlement_by_month() from public, anon, authenticated;
revoke all on function public.get_orphan_feedback_files(interval) from public, anon, authenticated;
revoke all on function public.get_orphan_rejected_claim_files(interval) from public, anon, authenticated;

grant execute on function public.claims_month_series(uuid[], date, date) to service_role;
grant execute on function public.payment_order_breakdown() to service_role;
grant execute on function public.pending_settlement_by_month() to service_role;
grant execute on function public.get_orphan_feedback_files(interval) to service_role;
grant execute on function public.get_orphan_rejected_claim_files(interval) to service_role;
