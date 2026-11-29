import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { isPastDeadline } from "@/lib/cycle";

/**
 * Self audit reopenings (migration 0205): a cycle reopened for one branch after the deadline, for a limited time.
 * The claims the branch had not submitted can be submitted while it is open; a result that was already finalized stays
 * in force until the branch submits something and the officer finalizes again.
 */

// Untyped handle: the table is not in the generated types.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const reopeningsTable = () => (createAdminClient() as any).from("self_audit_cycle_reopenings");

export type Reopening = {
  id: string;
  cycle_id: string;
  branch_id: string;
  opened_at: string;
  closes_at: string;
  closed_at: string | null;
  opened_by_name: string | null;
};
const FIELDS = "id, cycle_id, branch_id, opened_at, closes_at, closed_at, opened_by_name";

/** The reopenings running now (of one branch, when given). Throws when they cannot be read. */
export async function activeReopenings(branchId?: string | null): Promise<Reopening[]> {
  let q = reopeningsTable().select(FIELDS).is("closed_at", null).gt("closes_at", new Date().toISOString());
  if (branchId) q = q.eq("branch_id", branchId);
  const { data, error } = await q.order("closes_at");
  if (error) throw new Error(error.message);
  return (data ?? []) as Reopening[];
}

export const isActive = (r: Reopening) => !r.closed_at && new Date(r.closes_at).getTime() > Date.now();

/** May this branch submit in this cycle now: before the deadline, or while it is reopened for it. */
export async function canSubmit(cycleId: string, branchId: string): Promise<boolean> {
  const { data: cycle } = await createAdminClient().from("self_audit_audit_cycles").select("deadline_at").eq("id", cycleId).maybeSingle();
  if (!cycle) return false;
  if (!isPastDeadline(cycle.deadline_at)) return true;
  return (await activeReopenings(branchId)).some((r) => r.cycle_id === cycleId);
}

/**
 * Branches whose finalized result has to be finalized again ("cycleId:branchId"): reopened after it was finalized, and
 * still open or with something submitted since. A branch that used the time for nothing keeps its result.
 */
export async function branchesToRefinalize(cycleId?: string): Promise<Set<string>> {
  let q = reopeningsTable().select(FIELDS).order("opened_at", { ascending: false }).limit(500);
  if (cycleId) q = q.eq("cycle_id", cycleId);
  const { data, error } = await q;
  if (error) throw new Error(error.message);
  const rows = (data ?? []) as Reopening[];
  const out = new Set<string>();
  if (!rows.length) return out;
  const admin = createAdminClient();
  const cycleIds = [...new Set(rows.map((r) => r.cycle_id))];
  const branchIds = [...new Set(rows.map((r) => r.branch_id))];
  const [{ data: results }, { data: claims }, { data: ops }] = await Promise.all([
    admin.from("self_audit_audit_results").select("cycle_id, branch_id, finalized_at").in("cycle_id", cycleIds).in("branch_id", branchIds),
    admin.from("self_audit_audit_assignments").select("cycle_id, branch_id, submitted_at").in("cycle_id", cycleIds).in("branch_id", branchIds).not("submitted_at", "is", null),
    admin.from("self_audit_branch_operation_progress").select("cycle_id, branch_id, submitted_at").in("cycle_id", cycleIds).in("branch_id", branchIds).not("submitted_at", "is", null),
  ]);
  for (const r of rows) {
    const same = (x: { cycle_id: string; branch_id: string }) => x.cycle_id === r.cycle_id && x.branch_id === r.branch_id;
    const result = (results ?? []).find(same);
    const opened = Date.parse(r.opened_at);
    if (!result || Date.parse(result.finalized_at) > opened) continue;
    const submitted = [...(claims ?? []), ...(ops ?? [])].some((x) => same(x) && Date.parse(x.submitted_at!) >= opened);
    if (submitted || isActive(r)) out.add(`${r.cycle_id}:${r.branch_id}`);
  }
  return out;
}

/** The result is being finalized: the branch cannot submit any more. */
export async function closeReopenings(cycleId: string, branchId: string): Promise<void> {
  await reopeningsTable().update({ closed_at: new Date().toISOString() }).eq("cycle_id", cycleId).eq("branch_id", branchId).is("closed_at", null).gt("closes_at", new Date().toISOString());
}
