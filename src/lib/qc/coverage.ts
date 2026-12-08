import "server-only";
import type { CurrentUser } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { qcBranchScope } from "./server";
import { ksaDay, qcRangeStart, type QcRangeKey } from "./range";

// QC coverage: of the vehicles that went through the workshop in the period, how many had a QC. Counted two ways:
// - "queue": the service customers the advisors completed in the Customer Queue (each with its WIP number);
// - "wips": the WIPs received in the period, from the Open WIPs report (kept after they are invoiced, migration 0221).
// A vehicle had a QC when a QC of the same branch has its WIP number (whenever the QC was done).

export type CoverageSource = "queue" | "wips";
export type CoverageGroup = { name: string; total: number; withQc: number };
export type CoverageMissing = { wip: string; branch: string; day: string; who: string | null; model: string | null };
export type QcCoverage = {
  source: CoverageSource;
  /** False when the source has no data yet (the WIP history before migration 0221). */
  ready: boolean;
  total: number;
  withQc: number;
  /** Queue: completed service customers without a WIP number (before it was required) - not counted. */
  noWip: number;
  branches: CoverageGroup[];
  /** WIPs: by sale type (Retail, Warranty, Insurance ...). */
  saleTypes: CoverageGroup[];
  /** The vehicles without a QC, latest first (the page shows 100, the Excel file all). */
  missing: CoverageMissing[];
  /** Branches with vehicles in the period but no QC at all yet: not counted. */
  noQcBranches: string[];
};

/** Both counts (the page switches between them). */
export async function getQcCoverageBoth(user: CurrentUser, opts: { range: QcRangeKey; branchId?: string; branchIds?: string[] }): Promise<Record<CoverageSource, QcCoverage>> {
  const [queue, wips] = await Promise.all([getQcCoverage(user, { ...opts, source: "queue" }), getQcCoverage(user, { ...opts, source: "wips" })]);
  return { queue, wips };
}

// The QC form saves the WIP with the branch's prefix ("RSS-43522"), the queue and Open WIPs the number only ("43522"):
// compared by their digits.
const wipKey = (branchId: string | null, wip: string | null | undefined) => `${branchId ?? ""}|${String(wip ?? "").replace(/\D/g, "").replace(/^0+/, "")}`;

type Vehicle = { key: string; branchId: string | null; wip: string; day: string; who: string | null; model: string | null; saleType: string | null };

export async function getQcCoverage(user: CurrentUser, opts: { range: QcRangeKey; branchId?: string; branchIds?: string[]; source: CoverageSource }): Promise<QcCoverage> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const admin = createAdminClient() as any;
  const scope = qcBranchScope(user) ?? opts.branchId ?? null;
  const among = !scope && opts.branchIds?.length ? opts.branchIds : null;
  const start = qcRangeStart(opts.range);
  const empty: QcCoverage = { source: opts.source, ready: true, total: 0, withQc: 0, noWip: 0, branches: [], saleTypes: [], missing: [], noQcBranches: [] };

  // Every QC of the branches (any time): which WIPs had one, and the day each branch started QC. A branch's vehicles count
  // only from its first QC day (before it the branch had no quality controller).
  const checked = new Set<string>();
  const qcStart = new Map<string, string>();
  const qcRows: { branch_id: string | null; wip_no: string | null; created_at: string; model: string | null }[] = [];
  for (let page = 0; ; page++) {
    let q = admin.from("self_audit_qc_checks").select("branch_id, wip_no, created_at, model");
    if (scope) q = q.eq("branch_id", scope);
    else if (among) q = q.in("branch_id", among);
    const { data } = await q.order("created_at").range(page * 1000, page * 1000 + 999);
    qcRows.push(...((data ?? []) as typeof qcRows));
    if (!data || data.length < 1000) break;
  }
  for (const c of qcRows) {
    checked.add(wipKey(c.branch_id, c.wip_no));
    const day = ksaDay(Date.parse(c.created_at));
    if (c.branch_id && (!qcStart.has(c.branch_id) || day < qcStart.get(c.branch_id)!)) qcStart.set(c.branch_id, day);
  }
  const noQc = new Set<string>();

  const vehicles = new Map<string, Vehicle>();
  let noWip = 0;
  for (let page = 0; ; page++) {
    let q =
      opts.source === "queue"
        ? admin.from("self_audit_queue_tickets").select("branch_id, wip_number, closed_at, advisor_name").eq("status", "completed").neq("service_mode", "spare_parts")
        : admin.from("self_audit_wip_history").select("branch_id, wip_no, received, first_seen, operator, model, sale_type");
    if (start) q = opts.source === "queue" ? q.gte("closed_at", start.toISOString()) : q.gte("received", ksaDay(start.getTime()));
    if (scope) q = q.eq("branch_id", scope);
    else if (among) q = q.in("branch_id", among);
    const { data, error } = await q.order(opts.source === "queue" ? "closed_at" : "received", { ascending: false }).range(page * 1000, page * 1000 + 999);
    if (error) return opts.source === "wips" ? { ...empty, ready: false } : empty;
    for (const r of (data ?? []) as Record<string, string | null>[]) {
      const wip = opts.source === "queue" ? r.wip_number : r.wip_no;
      if (!wip || !/\d/.test(wip)) {
        noWip++;
        continue;
      }
      const key = wipKey(r.branch_id, wip);
      if (vehicles.has(key)) continue;
      const day = opts.source === "queue" ? (r.closed_at ? ksaDay(Date.parse(r.closed_at)) : "") : (r.received ?? r.first_seen ?? "");
      const from = qcStart.get(r.branch_id ?? "");
      if (!from) {
        if (r.branch_id) noQc.add(r.branch_id);
        continue;
      }
      if (day < from) continue;
      vehicles.set(key, {
        key,
        branchId: r.branch_id,
        wip: String(wip).trim(),
        day,
        who: opts.source === "queue" ? r.advisor_name : r.operator,
        model: r.model ?? null,
        saleType: r.sale_type ?? null,
      });
    }
    if (!data || data.length < 1000) break;
  }

  // Open WIPs: a WIP invoiced before the report's WIPs were kept (migration 0221) is no longer there, though it went
  // through the workshop - its QC in the period counts it.
  if (opts.source === "wips") {
    const startDay = start ? ksaDay(start.getTime()) : "";
    for (const c of qcRows) {
      const key = wipKey(c.branch_id, c.wip_no);
      const day = ksaDay(Date.parse(c.created_at));
      if (vehicles.has(key) || day < startDay) continue;
      vehicles.set(key, { key, branchId: c.branch_id, wip: String(c.wip_no ?? "").replace(/\D/g, ""), day, who: null, model: c.model, saleType: "Invoiced (QC day)" });
    }
  }

  const { data: branchRows } = await admin.from("self_audit_branches").select("id, name");
  const branchName = new Map<string, string>(((branchRows ?? []) as { id: string; name: string }[]).map((b) => [b.id, b.name]));
  const group = (name: (v: Vehicle) => string) => {
    const m = new Map<string, CoverageGroup>();
    for (const v of vehicles.values()) {
      const n = name(v);
      const g = m.get(n) ?? { name: n, total: 0, withQc: 0 };
      g.total++;
      if (checked.has(v.key)) g.withQc++;
      m.set(n, g);
    }
    return [...m.values()].sort((a, b) => b.total - a.total);
  };
  const all = [...vehicles.values()];
  return {
    source: opts.source,
    ready: true,
    total: all.length,
    withQc: all.filter((v) => checked.has(v.key)).length,
    noWip: opts.source === "queue" ? noWip : 0,
    noQcBranches: [...noQc].map((id) => branchName.get(id) ?? "—").sort(),
    branches: group((v) => branchName.get(v.branchId ?? "") ?? "No branch"),
    saleTypes: opts.source === "wips" ? group((v) => v.saleType || "Not given") : [],
    missing: all
      .filter((v) => !checked.has(v.key))
      .sort((a, b) => b.day.localeCompare(a.day))
      .slice(0, 5000)
      .map((v) => ({ wip: v.wip, branch: branchName.get(v.branchId ?? "") ?? "—", day: v.day, who: v.who, model: v.model })),
  };
}
