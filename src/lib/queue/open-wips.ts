import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { normalizeMobile } from "@/lib/queue/core";
import { sameAdvisor } from "@/lib/reception";
import type { TeamMember } from "@/lib/queue/presence-server";

// A customer's open WIPs at the branch. Open WIPs (the DMS report) carry no mobile number, so the customer's WIPs and
// vehicles are found through what the portal has with their mobile: the appointments sheet, their earlier queue tickets and
// courtesy car agreements; then the branch's open WIPs with those WIP numbers or vehicles.

export type OpenWip = {
  wip: string;
  advisor: string | null;
  received: string | null;
  dueOut: string | null;
  status: string | null;
  partsStatus: string | null;
  saleType: string | null;
  model: string | null;
  registration: string | null;
  vin: string | null;
  mileage: number | null;
  notes: string[];
  /**
   * A warranty WIP to look at: the customer has an appointment or the WIP is older than 6 days, and the customer has no
   * courtesy car. The reasons, for the advisor.
   */
  attention?: string[];
};
/** What a ticket keeps from the moment the customer joined. */
export type JoinWip = { wip: string; advisor: string | null; advisor_id: string | null };

const DAY_MS = 24 * 3600_000;

export async function customerOpenWips(branchId: string, mobileRaw: string, extra: { wips?: (string | null | undefined)[]; vins?: (string | null | undefined)[] } = {}): Promise<OpenWip[]> {
  const mobile = normalizeMobile(mobileRaw);
  const wips = new Set((extra.wips ?? []).map((w) => String(w ?? "").replace(/\D/g, "").replace(/^0+/, "")).filter(Boolean));
  const vins = new Set((extra.vins ?? []).map((v) => String(v ?? "").toUpperCase()).filter((v) => v.length === 17));
  const admin = createAdminClient();
  if (mobile) {
    const local = `0${mobile.slice(4)}`;
    const since = (days: number) => new Date(Date.now() - days * DAY_MS).toISOString();
    const [{ data: appts }, { data: tickets }, { data: loans }] = await Promise.all([
      admin.from("self_audit_queue_appointments").select("wip_no, vin").eq("branch_id", branchId).eq("mobile", mobile).gte("appt_date", since(180).slice(0, 10)).limit(50),
      admin.from("self_audit_queue_tickets").select("wip_number").eq("branch_id", branchId).eq("mobile", mobile).not("wip_number", "is", null).gte("queue_entry_at", since(180)).limit(50),
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (admin as any).from("self_audit_courtesy_agreements").select("wip_no, customer_vin").eq("branch_id", branchId).in("phone", [local, mobile]).gte("requested_at", since(180)).limit(20),
    ]);
    for (const a of appts ?? []) {
      if (a.wip_no) wips.add(String(a.wip_no).replace(/^0+/, ""));
      if (a.vin && a.vin.length === 17) vins.add(a.vin.toUpperCase());
    }
    for (const t of tickets ?? []) if (t.wip_number) wips.add(String(t.wip_number).replace(/\D/g, "").replace(/^0+/, ""));
    for (const l of (loans ?? []) as { wip_no: string | null; customer_vin: string | null }[]) {
      if (l.wip_no) wips.add(String(l.wip_no).replace(/\D/g, "").replace(/^0+/, ""));
      if (l.customer_vin && l.customer_vin.length === 17) vins.add(l.customer_vin.toUpperCase());
    }
  }
  wips.delete("");
  if (!wips.size && !vins.size) return [];
  const or = [wips.size ? `wip_no.in.(${[...wips].map((w) => `"${w}"`).join(",")})` : "", vins.size ? `vin.in.(${[...vins].map((v) => `"${v}"`).join(",")})` : ""].filter(Boolean).join(",");
  const { data } = await admin
    .from("self_audit_open_wips")
    .select("wip_no, operator, received, due_out, wip_status, parts_status, sale_type, model, registration, vin, mileage, note1, note2, note3, note4")
    .eq("branch_id", branchId)
    .or(or)
    .order("received", { ascending: false })
    .limit(10);
  return (data ?? []).map((w) => ({
    wip: w.wip_no,
    advisor: w.operator,
    received: w.received,
    dueOut: w.due_out,
    status: w.wip_status,
    partsStatus: w.parts_status,
    saleType: w.sale_type,
    model: w.model,
    registration: w.registration,
    vin: w.vin,
    mileage: w.mileage == null ? null : Number(w.mileage),
    notes: [w.note1, w.note2, w.note3, w.note4].filter((n): n is string => !!n && !!n.trim()),
  }));
}

/** Days since a WIP was received (Saudi calendar days). */
export function wipAgeDays(received: string | null, now = new Date()): number | null {
  if (!received) return null;
  const start = Date.parse(`${received.slice(0, 10)}T00:00:00+03:00`);
  if (Number.isNaN(start)) return null;
  const today = Date.parse(`${new Date(now.getTime() + 3 * 3600_000).toISOString().slice(0, 10)}T00:00:00+03:00`);
  return Math.floor((today - start) / DAY_MS);
}

/**
 * Marks the warranty WIPs to look at: the customer has an appointment, or the WIP is older than 6 days - both only when the
 * customer has no courtesy car with them now (an open agreement for their mobile, one of these WIPs or vehicles).
 */
export async function markWarrantyWips(branchId: string, mobileRaw: string, hasAppointment: boolean, list: OpenWip[]): Promise<OpenWip[]> {
  const warranty = list.filter((w) => /warranty/i.test(w.saleType ?? ""));
  if (!warranty.length) return list;
  const mobile = normalizeMobile(mobileRaw);
  const or = [
    mobile ? `phone.in.("0${mobile.slice(4)}","${mobile}")` : "",
    `wip_no.in.(${list.map((w) => `"${w.wip}"`).join(",")})`,
    list.some((w) => w.vin) ? `customer_vin.in.(${list.filter((w) => w.vin).map((w) => `"${w.vin}"`).join(",")})` : "",
  ].filter(Boolean).join(",");
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data: loans } = await (createAdminClient() as any).from("self_audit_courtesy_agreements").select("id").eq("branch_id", branchId).eq("status", "open").or(or).limit(1);
  if ((loans ?? []).length) return list; // the customer has a courtesy car
  return list.map((w) => {
    if (!warranty.includes(w)) return w;
    const age = wipAgeDays(w.received);
    const why = [hasAppointment ? "Customer has an appointment" : "", age != null && age > 6 ? `Open ${age} days` : ""].filter(Boolean);
    return why.length ? { ...w, attention: why } : w;
  });
}

/** The branch advisor a DMS advisor name ("Ammar Tawfik") is, when there is exactly one. */
export function advisorOf(name: string | null, team: TeamMember[]): TeamMember | null {
  if (!name) return null;
  const found = team.filter((m) => sameAdvisor(name, { full_name: m.name, email: "" }));
  return found.length === 1 ? found[0] : null;
}
