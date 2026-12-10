-- Daily throughput (Open WIPs > Daily in / out): every vehicle WIP invoiced since p_since, one row per branch + WIP, from the
-- KH9 / MG5 lines of the daily invoicing report. Parts counter, wholesale and affiliate sales are not vehicles and are left out.
-- A WIP can be invoiced in parts (warranty first, the customer's cash part when he collects the car), so the days of each
-- kind are kept: the portal decides the day the car left.
create or replace function public.workshop_throughput_invoices(p_since date)
returns table (
  branch text,
  wip text,
  first_invoice date,
  last_invoice date,
  last_retail date,
  has_warranty boolean,
  has_internal boolean
)
language sql stable security definer set search_path = public
as $$
  select branch, wip,
         min(invoice_date),
         max(invoice_date),
         max(invoice_date) filter (where sales_type = 'Retail'),
         bool_or(sales_type = 'Warranty'),
         bool_or(sales_type = 'Internal')
  from self_audit_invoicing_detail
  where invoice_date >= p_since
    and wip <> ''
    and department not in ('Parts Counter', 'Wholesale', 'Affiliates')
  group by branch, wip
$$;
revoke all on function public.workshop_throughput_invoices(date) from public, anon, authenticated;
grant execute on function public.workshop_throughput_invoices(date) to service_role;
