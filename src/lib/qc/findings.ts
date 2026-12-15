import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import type { CurrentUser } from "@/lib/auth";
import { sameAdvisor } from "@/lib/reception";
import { effectiveQueueRole } from "@/lib/queue/server";
import { sectionsFor, type Checklist } from "./checklist";
import { FINDING_STATUSES, type FindingStatus, type QcFinding } from "./finding-labels";

export { FINDING_STATUSES, FINDING_STATUS_LABEL, type FindingStatus, type QcFinding } from "./finding-labels";

// QC findings (migration 0221): the items a QC marked "Repair / Replace". The WIP's service advisor agrees them with the
// customer (approved, rejected, or the customer comes back later for them). Pending ones are shown to the advisor on every
// page; the open ones (pending / later) show on the customer's queue ticket when the vehicle comes again.

type Row = {
  id: string;
  check_id: string;
  item_id: string;
  item_label: string;
  note: string | null;
  branch_id: string | null;
  qc_no: string | null;
  wip_no: string | null;
  vin: string | null;
  model: string | null;
  advisor_id: string | null;
  advisor_name: string | null;
  status: FindingStatus;
  status_note: string | null;
  status_by_name: string | null;
  status_at: string | null;
  created_at: string;
};

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const findings = () => (createAdminClient() as any).from("self_audit_qc_findings");

const toFinding = (r: Row): QcFinding => ({
  id: r.id,
  checkId: r.check_id,
  qcNo: r.qc_no,
  wip: r.wip_no,
  vin: r.vin,
  model: r.model,
  item: r.item_label,
  note: r.note,
  advisorName: r.advisor_name,
  status: r.status,
  statusNote: r.status_note,
  statusBy: r.status_by_name,
  statusAt: r.status_at,
  createdAt: r.created_at,
});

const digits = (w: string | null | undefined) => String(w ?? "").replace(/\D/g, "").replace(/^0+/, "");

/** The service advisor of a WIP: who completed its queue ticket, else the advisor named on the QC (from Open WIPs / invoicing). */
async function advisorOf(branchId: string, wip: string, name: string | null): Promise<{ id: string | null; name: string | null }> {
  const admin = createAdminClient();
  const w = digits(wip);
  if (w) {
    const { data: tk } = await admin
      .from("self_audit_queue_tickets")
      .select("advisor_id, advisor_name, wip_number")
      .eq("branch_id", branchId)
      .in("wip_number", [w, w.padStart(5, "0"), wip])
      .not("advisor_id", "is", null)
      .order("closed_at", { ascending: false, nullsFirst: false })
      .limit(1)
      .maybeSingle();
    if (tk?.advisor_id) return { id: tk.advisor_id, name: tk.advisor_name ?? name };
  }
  if (!name) return { id: null, name: null };
  const { data: users } = await admin.from("self_audit_users").select("id, full_name, email, role, queue_role").eq("branch_id", branchId);
  const advisor = (users ?? []).find((u) => (u.role === "service_advisor" || effectiveQueueRole(u as never) === "advisor" || effectiveQueueRole(u as never) === "manager") && sameAdvisor(name, u));
  return { id: advisor?.id ?? null, name };
}

/**
 * After a QC test is saved: its "Repair / Replace" items become findings for the WIP's advisor. An item already recorded for
 * this QC keeps its status. The items about the repair itself (complaint fixed, engine working after the repair) are left out:
 * they are the workshop's rework, not the customer's choice. Never throws.
 */
export async function recordQcFindings(checkId: string, sheet: Checklist | null): Promise<void> {
  try {
    if (!sheet) return;
    const items = sectionsFor(sheet.repairType, sheet.version ?? 1)
      .flatMap((s) => s.items)
      .filter((i) => sheet.answers[i.id] === "R" && !i.clarify);
    if (!items.length) return;
    const { data: check } = await createAdminClient().from("self_audit_qc_checks").select("id, qc_no, branch_id, wip_no, vin, model, service_advisor").eq("id", checkId).maybeSingle();
    if (!check?.branch_id) return;
    const advisor = await advisorOf(check.branch_id, check.wip_no, check.service_advisor);
    const rows = items.map((i) => ({
      check_id: check.id,
      item_id: i.id,
      item_label: i.label,
      note: (sheet.clarify?.[i.id] || "").slice(0, 500) || null,
      branch_id: check.branch_id,
      qc_no: check.qc_no,
      wip_no: digits(check.wip_no) || check.wip_no, // the number only ("RSS-43522" -> "43522"), as the queue and Open WIPs have it
      vin: check.vin,
      model: check.model,
      advisor_id: advisor.id,
      advisor_name: advisor.name,
    }));
    await findings().upsert(rows, { onConflict: "check_id,item_id", ignoreDuplicates: true });
  } catch {
    // before migration 0221, or a lookup failed: the QC itself is saved
  }
}

/** Can this person see / answer QC findings (service advisors and the queue's advisors and managers)? */
export function seesFindings(user: CurrentUser): boolean {
  if (user.role === "service_advisor") return true;
  const q = effectiveQueueRole(user as never);
  return q === "advisor" || q === "manager";
}

/**
 * The advisor's findings still waiting for the customer's answer. Findings of his branch without an advisor whose QC names
 * him are taken over first (the advisor became known after the QC).
 */
export async function myPendingFindings(user: CurrentUser): Promise<QcFinding[]> {
  if (!seesFindings(user) || !user.branch_id) return [];
  try {
    const { data: loose } = await findings().select("id, advisor_name, wip_no, check_id").eq("branch_id", user.branch_id).is("advisor_id", null).neq("status", "done").limit(200);
    const mine = ((loose ?? []) as Row[]).filter((r) => r.advisor_name && sameAdvisor(r.advisor_name, user)).map((r) => r.id);
    if (mine.length) await findings().update({ advisor_id: user.id }).in("id", mine).is("advisor_id", null);
    const { data } = await findings().select("*").eq("advisor_id", user.id).eq("status", "pending").order("created_at", { ascending: false }).limit(100);
    return ((data ?? []) as Row[]).map(toFinding);
  } catch {
    return [];
  }
}

/** The advisor's findings already answered (approved / rejected / comes later / done) in the last 60 days, newest answer first. */
export async function myAnsweredFindings(user: CurrentUser): Promise<QcFinding[]> {
  if (!seesFindings(user) || !user.branch_id) return [];
  try {
    const since = new Date(Date.now() - 60 * 86_400_000).toISOString();
    const { data } = await findings().select("*").eq("advisor_id", user.id).neq("status", "pending").gte("created_at", since).order("status_at", { ascending: false, nullsFirst: false }).limit(150);
    return ((data ?? []) as Row[]).map(toFinding);
  } catch {
    return [];
  }
}

/** The open findings (waiting, or the customer comes later) of a branch's vehicles, by WIP number or VIN. */
export async function vehicleFindings(branchId: string, wips: (string | null | undefined)[], vins: (string | null | undefined)[]): Promise<QcFinding[]> {
  const w = [...new Set(wips.map(digits).filter(Boolean))];
  const v = [...new Set(vins.map((x) => String(x ?? "").toUpperCase()).filter((x) => x.length === 17))];
  if (!w.length && !v.length) return [];
  const or = [w.length ? `wip_no.in.(${w.flatMap((x) => [x, x.padStart(5, "0")]).map((x) => `"${x}"`).join(",")})` : "", v.length ? `vin.in.(${v.map((x) => `"${x}"`).join(",")})` : ""].filter(Boolean).join(",");
  try {
    const { data } = await findings().select("*").eq("branch_id", branchId).in("status", ["pending", "later"]).or(or).order("created_at", { ascending: false }).limit(50);
    return ((data ?? []) as Row[]).map(toFinding);
  } catch {
    return [];
  }
}

/** The advisor answers for the customer. His own findings, or any of his branch for a queue manager. */
export async function updateFinding(user: CurrentUser, id: string, status: FindingStatus, note: string): Promise<{ error?: string }> {
  if (!FINDING_STATUSES.includes(status)) return { error: "Unknown status." };
  if (!seesFindings(user) || user.viewOnly) return { error: "Only the service advisor answers this." };
  const { data: row } = await findings().select("id, advisor_id, branch_id").eq("id", id).maybeSingle();
  if (!row) return { error: "Not found." };
  const manager = effectiveQueueRole(user as never) === "manager";
  if (row.advisor_id !== user.id && !(manager && row.branch_id === user.branch_id) && !(row.advisor_id === null && row.branch_id === user.branch_id)) return { error: "This is another advisor's customer." };
  const { error } = await findings()
    .update({ status, status_note: note.trim().slice(0, 300) || null, status_by_name: user.full_name || user.email, status_at: new Date().toISOString(), ...(row.advisor_id ? {} : { advisor_id: user.id }) })
    .eq("id", id);
  return error ? { error: error.message } : {};
}
