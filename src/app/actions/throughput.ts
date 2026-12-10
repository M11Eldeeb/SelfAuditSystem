"use server";

import { refuseNonReception } from "@/lib/reception";
import { requireAnyViewer } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { JIAD_DEALER_CODE_SUFFIX_MAP } from "@/lib/parse-claims";

const VIEWERS = ["officer", "branch_admin", "workshop_supervisor", "team_leader", "service_advisor", "queue_user"] as const;
const NO_BRANCH = "00000000-0000-0000-0000-000000000000";
const DAYS = 90;
/**
 * The portal keeps every WIP the open-WIP report has shown from 9 Dec 2026 (migration 0221), so cars received are counted
 * from the next day on; before it a WIP opened and invoiced again is not known.
 */
const RECEIVED_FROM = "2026-12-10";
const todayKsa = () => new Date(Date.now() + 3 * 3_600_000).toISOString().slice(0, 10);
const internal = (saleType: string | null) => /internal/i.test(saleType ?? "");

export type ThroughputDay = {
  day: string;
  branch: string;
  /** Open WIPs at the day's last import; null when the report was not imported that day. */
  inWorkshop: number | null;
  /** Cars (VINs) whose WIP was received that day, internal WIPs left out; null before the portal kept every WIP. */
  received: number | null;
  /** Cars (VINs) that left: first cash invoice, or a warranty WIP closed with no cash part. */
  released: number;
  cash: number;
  warranty: number;
};
export type ThroughputData = {
  days: ThroughputDay[];
  /** Open WIPs already partly invoiced (warranty) with the customer's cash part still open, per branch. */
  partly: { branch: string; count: number }[];
  /** The first day with invoice lines. */
  since: string | null;
  /** The newest invoice day (the report comes the next morning): later days have no released count yet. */
  until: string | null;
  receivedFrom: string;
  today: string;
  error?: string;
};

type InvoiceRow = { branch: string; wip: string; vin: string | null; first_invoice: string; last_invoice: string; first_retail: string | null; has_warranty: boolean; has_customer: boolean };
type SeenRow = { key: string; dealer_code: string; received: string | null; sale_type: string | null; vin: string | null };

async function pages<T>(read: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>): Promise<T[]> {
  const rows: T[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await read(from, from + 999);
    if (error) throw new Error(error.message);
    rows.push(...(data ?? []));
    if ((data ?? []).length < 1000) break;
  }
  return rows;
}

/**
 * Cars in and out per day and branch, checked against Riyadh Al Saleh's gate passes (November 2026: 993 out, 988 here).
 * Released: from the KH9 / MG5 invoice lines - a car (VIN) is out on its first cash invoice day; a warranty WIP with no
 * cash part on its last invoice day once it has left the open-WIP report (a warranty invoice while the WIP is still open
 * is a partial invoice: the car is still in). Internal-only WIPs are not customer cars and are left out.
 * Received: the WIP's received date in the open-WIP report; a WIP opened and invoiced between two imports on its first
 * invoice day. In the workshop: the report's count at the day's last import.
 */
export async function getThroughput(): Promise<ThroughputData> {
  const user = await requireAnyViewer([...VIEWERS]);
  refuseNonReception(user);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const admin = createAdminClient() as any;
  const own = user.role === "officer" ? null : (user.branch_id ?? NO_BRANCH);
  const today = todayKsa();
  const since = new Date(Date.parse(today) - DAYS * 86_400_000).toISOString().slice(0, 10);
  const empty: ThroughputData = { days: [], partly: [], since: null, until: null, receivedFrom: RECEIVED_FROM, today };

  const { data: branches } = await admin.from("self_audit_branches").select("id, name, code");
  const byCode = new Map<string, { id: string; name: string }>(
    ((branches ?? []) as { id: string; name: string; code: string | null }[]).filter((b) => b.code).map((b) => [b.code!.toUpperCase(), b]),
  );
  // Dealer code (A7) -> branch name; only branches the user may see.
  const nameOf = new Map<string, string>();
  for (const [dealer, code] of Object.entries(JIAD_DEALER_CODE_SUFFIX_MAP)) {
    const b = byCode.get(code);
    if (b && (!own || b.id === own)) nameOf.set(dealer, b.name);
  }
  const dealers = [...nameOf.keys()];
  if (!dealers.length) return empty;

  let invoices: InvoiceRow[], open: SeenRow[], history: SeenRow[], daily: { day: string; dealer_code: string; count: number }[];
  try {
    [invoices, open, history, daily] = await Promise.all([
      pages<InvoiceRow>((a, b) => admin.rpc("workshop_throughput_wips", { p_since: since }).in("branch", dealers).range(a, b)).catch((e: Error) => {
        throw new Error(/function|does not exist|schema cache/i.test(e.message) ? "MIGRATION" : e.message);
      }),
      pages<SeenRow>((a, b) => admin.from("self_audit_open_wips").select("key, dealer_code, received, sale_type, vin").in("dealer_code", dealers).range(a, b)),
      pages<SeenRow>((a, b) =>
        admin.from("self_audit_wip_history").select("key, dealer_code, received, sale_type, vin").in("dealer_code", dealers).gte("last_seen", "2026-12-09").range(a, b),
      ).catch(() => [] as SeenRow[]),
      pages<{ day: string; dealer_code: string; count: number }>((a, b) =>
        admin.from("self_audit_open_wip_daily").select("day, dealer_code, count").gte("day", since).in("dealer_code", dealers).order("day").range(a, b),
      ),
    ]);
  } catch (e) {
    const m = e instanceof Error ? e.message : "";
    return { ...empty, error: m === "MIGRATION" ? "The daily in / out needs migration 0226 first." : "Could not read the invoices." };
  }

  const out = new Map<string, ThroughputDay>();
  const row = (day: string, dealer: string) => {
    const k = `${day}|${dealer}`;
    let r = out.get(k);
    if (!r) {
      r = { day, branch: nameOf.get(dealer) ?? dealer, inWorkshop: null, received: day >= RECEIVED_FROM ? 0 : null, released: 0, cash: 0, warranty: 0 };
      out.set(k, r);
    }
    return r;
  };
  for (const d of daily) {
    const r = row(d.day, d.dealer_code);
    r.inWorkshop = (r.inWorkshop ?? 0) + d.count;
  }

  // Each car once a day per branch (two WIPs of one car released / received together are one car).
  const counted = new Set<string>();
  const once = (what: string, day: string, dealer: string, car: string) => {
    const k = `${what}|${day}|${dealer}|${car}`;
    if (counted.has(k)) return false;
    counted.add(k);
    return true;
  };

  const openKeys = new Set(open.map((w) => w.key));
  const partly = new Map<string, number>();
  let first: string | null = null;
  let last: string | null = null;
  for (const inv of invoices) {
    if (!first || inv.first_invoice < first) first = inv.first_invoice;
    if (!last || inv.last_invoice > last) last = inv.last_invoice;
    if (!inv.has_customer) continue; // internal only
    const stillOpen = openKeys.has(`${inv.branch}|${inv.wip}`);
    const car = inv.vin ?? `wip ${inv.wip}`;
    let day: string | null = null;
    let kind: "cash" | "warranty" = "cash";
    if (inv.first_retail) {
      // The customer pays when he collects the car.
      day = inv.first_retail;
    } else if (!stillOpen) {
      day = inv.last_invoice;
      kind = "warranty";
    } else {
      const name = nameOf.get(inv.branch) ?? inv.branch;
      partly.set(name, (partly.get(name) ?? 0) + 1);
    }
    if (!day || day > today || !once("out", day, inv.branch, car)) continue;
    const r = row(day, inv.branch);
    r.released++;
    r[kind]++;
  }

  // Received: every WIP the report has shown, by its received date...
  const seen = new Map<string, SeenRow>();
  for (const w of [...history, ...open]) seen.set(w.key, w);
  for (const w of seen.values()) {
    if (!w.received || w.received < RECEIVED_FROM || w.received > today || internal(w.sale_type)) continue;
    if (once("in", w.received, w.dealer_code, w.vin ?? w.key)) row(w.received, w.dealer_code).received!++;
  }
  // ...and a customer WIP opened and invoiced between two imports (never in the report) on its first invoice day.
  if (history.length)
    for (const inv of invoices) {
      if (!inv.has_customer || inv.first_invoice < RECEIVED_FROM || inv.first_invoice > today || seen.has(`${inv.branch}|${inv.wip}`)) continue;
      if (once("in", inv.first_invoice, inv.branch, inv.vin ?? `wip ${inv.wip}`)) row(inv.first_invoice, inv.branch).received!++;
    }

  return {
    days: [...out.values()].sort((a, b) => a.day.localeCompare(b.day) || a.branch.localeCompare(b.branch)),
    partly: [...partly.entries()].map(([branch, count]) => ({ branch, count })),
    since: first,
    until: last,
    receivedFrom: RECEIVED_FROM,
    today,
  };
}
