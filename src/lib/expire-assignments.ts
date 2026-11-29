import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { activeReopenings } from "@/lib/reopenings";

/**
 * There's no scheduled job in this app (keeps it on Vercel's free tier), so
 * the submission deadline (AUDIT_CYCLE_DEADLINE_DAYS from cycle creation) is
 * enforced lazily: called from the pages
 * officers and branch admins actually visit, it flips any claim assignment
 * still not_started/in_progress on a cycle whose deadline has passed to
 * 'expired'. Scoring treats 'expired' as a flat 0% (see finalizeBranchAudit)
 * and the officer review queue skips it entirely - there's nothing to review
 * since the branch admin never submitted it. A branch the cycle is reopened for (lib/reopenings) is left alone until
 * its time is over.
 */
export async function expireOverdueAssignments(): Promise<void> {
  const supabase = createAdminClient();

  const { data: overdueCycles } = await supabase
    .from("self_audit_audit_cycles")
    .select("id")
    .not("deadline_at", "is", null)
    .lt("deadline_at", new Date().toISOString());

  if (!overdueCycles || overdueCycles.length === 0) return;

  const { data: late } = await supabase
    .from("self_audit_audit_assignments")
    .select("id, cycle_id, branch_id")
    .in(
      "cycle_id",
      overdueCycles.map((c) => c.id)
    )
    .in("status", ["not_started", "in_progress"]);
  if (!late?.length) return;

  const open = new Set((await activeReopenings()).map((r) => `${r.cycle_id}:${r.branch_id}`));
  const ids = late.filter((a) => !open.has(`${a.cycle_id}:${a.branch_id}`)).map((a) => a.id);
  for (let i = 0; i < ids.length; i += 150) {
    await supabase
      .from("self_audit_audit_assignments")
      .update({ status: "expired" })
      .in("id", ids.slice(i, i + 150))
      .in("status", ["not_started", "in_progress"]);
  }
}
