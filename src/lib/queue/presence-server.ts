import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { branchReceiving, effectiveQueueRole } from "@/lib/queue/server";
import { keepFor } from "@/lib/queue/short-cache";
import { saudiNow } from "@/lib/queue/hours";
import { startOfSaudiDay } from "@/lib/queue/core";
import { arrivalCredit, fairCounts, presenceNow, type Presence, type PresenceRow } from "@/lib/queue/presence";

// Untyped handle: the table is not in the generated types.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const presenceTable = () => (createAdminClient() as any).from("self_audit_queue_presence");

export type QueueKind = "service" | "parts";
export type TeamMember = { id: string; name: string; presence: Presence };

/** The branch's advisors (service or spare parts) with their status now. Throws when it cannot be read. */
export async function branchTeam(branchId: string, kind: QueueKind): Promise<TeamMember[]> {
  const [users, { data: rows, error }, hours] = await Promise.all([
    keepFor(`queue-users:${branchId}`, 30_000, async () => {
      const { data, error } = await createAdminClient().from("self_audit_users").select("id, full_name, email, role, queue_role").eq("branch_id", branchId).order("full_name");
      if (error) throw new Error(error.message);
      return data ?? [];
    }),
    presenceTable().select("user_id, status, at, quick_credit, set_by, set_by_name").eq("branch_id", branchId).eq("day", saudiNow().date).order("at", { ascending: false }),
    branchReceiving(branchId),
  ]);
  if (error) throw new Error(error.message);
  const latest = new Map<string, PresenceRow>();
  for (const r of (rows ?? []) as PresenceRow[]) if (!latest.has(r.user_id)) latest.set(r.user_id, r);
  const date = hours.override ? saudiNow().date : null;
  return users
    .filter((u) => effectiveQueueRole(u) === (kind === "parts" ? "parts_advisor" : "advisor"))
    .map((u) => ({ id: u.id, name: u.full_name || u.email, presence: presenceNow(latest.get(u.id), hours.schedule, hours.override, date) }));
}

/** Quick Service customers called today, by advisor. */
export async function quickServiceToday(branchId: string): Promise<Record<string, number>> {
  const { data } = await createAdminClient()
    .from("self_audit_queue_tickets")
    .select("advisor_id")
    .eq("branch_id", branchId)
    .eq("wip_service_type", "quick_service")
    .gte("served_at", startOfSaudiDay());
  const out: Record<string, number> = {};
  for (const r of data ?? []) if (r.advisor_id) out[r.advisor_id] = (out[r.advisor_id] ?? 0) + 1;
  return out;
}

const atDesk = (team: TeamMember[]) => team.filter((m) => m.presence.status === "available").map((m) => ({ id: m.id, credit: m.presence.quickCredit }));

/** The counts "Call next customer" shares Quick Service by: the advisors at the desk now only. */
export async function quickShare(branchId: string): Promise<Record<string, number>> {
  const [team, served] = await Promise.all([branchTeam(branchId, "service"), quickServiceToday(branchId)]);
  return fairCounts(atDesk(team), served);
}

/** Customers with this advisor now. */
export async function withAdvisor(userId: string): Promise<number> {
  const { count } = await createAdminClient().from("self_audit_queue_tickets").select("id", { count: "exact", head: true }).eq("advisor_id", userId).in("status", ["called", "in_service"]).gte("served_at", startOfSaudiDay());
  return count ?? 0;
}

/**
 * Saves an advisor's status. Going off gives the customers reserved for them back to everyone. `credit`: see arrivalCredit.
 */
export async function savePresence(input: { userId: string; branchId: string; kind: QueueKind; status: "available" | "break" | "off"; by: { id: string; name: string } }): Promise<{ error?: string; released?: number }> {
  const [team, served] = await Promise.all([branchTeam(input.branchId, input.kind), input.kind === "service" ? quickServiceToday(input.branchId) : Promise.resolve({} as Record<string, number>)]);
  const me = team.find((m) => m.id === input.userId);
  if (!me) return { error: "This person is not an advisor of this branch." };
  let credit = me.presence.quickCredit;
  if (input.kind === "service" && input.status === "available" && me.presence.status !== "available")
    credit = arrivalCredit(served[me.id] ?? 0, credit, fairCounts(atDesk(team.filter((m) => m.id !== me.id)), served));
  const { error } = await presenceTable().insert({ user_id: input.userId, branch_id: input.branchId, day: saudiNow().date, status: input.status, quick_credit: credit, set_by: input.by.id, set_by_name: input.by.name });
  if (error) return { error: error.message };
  if (input.status !== "off") return {};
  const { data } = await createAdminClient()
    .from("self_audit_queue_tickets")
    .update({ preassigned_advisor_id: null, preassigned_advisor_name: null, preassign_urgent: false })
    .eq("branch_id", input.branchId)
    .eq("preassigned_advisor_id", input.userId)
    .eq("status", "waiting")
    .select("id");
  return { released: data?.length ?? 0 };
}
