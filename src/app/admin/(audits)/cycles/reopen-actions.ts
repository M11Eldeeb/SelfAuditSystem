"use server";

import { revalidatePath } from "next/cache";
import { requireRole } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { isPastDeadline } from "@/lib/cycle";
import { expireOverdueAssignments } from "@/lib/expire-assignments";
import { reopeningsTable, type Reopening } from "@/lib/reopenings";

const MAX_HOURS = 168;

function refresh(cycleId: string, branchId: string) {
  revalidatePath("/admin/cycles");
  revalidatePath(`/admin/review/${cycleId}`);
  revalidatePath(`/admin/review/${cycleId}/${branchId}`);
  revalidatePath("/audit");
}

/** Reopens a cycle for one branch for `hours` from now. Already open: the time is set to `hours` from now. */
export async function reopenForBranch(cycleId: string, branchId: string, hours: number): Promise<{ error?: string }> {
  const officer = await requireRole("officer");
  if (!Number.isFinite(hours) || hours < 0.5 || hours > MAX_HOURS) return { error: `Choose between half an hour and ${MAX_HOURS} hours.` };
  const admin = createAdminClient();
  const [{ data: cycle }, { data: assignments }, { data: ops }] = await Promise.all([
    admin.from("self_audit_audit_cycles").select("deadline_at").eq("id", cycleId).maybeSingle(),
    admin.from("self_audit_audit_assignments").select("id, status").eq("cycle_id", cycleId).eq("branch_id", branchId),
    admin.from("self_audit_branch_operation_progress").select("status, submitted_at").eq("cycle_id", cycleId).eq("branch_id", branchId).maybeSingle(),
  ]);
  if (!cycle || !assignments?.length) return { error: "This branch has no claims in this cycle." };
  if (!isPastDeadline(cycle.deadline_at)) return { error: "The deadline has not passed yet - the branch can still submit." };
  const missed = assignments.filter((a) => ["expired", "not_started", "in_progress"].includes(a.status));
  const opsMissed = !ops?.submitted_at;
  if (!missed.length && !opsMissed) return { error: "This branch has submitted everything." };

  // The reopening first: from here on the expiry leaves this branch alone.
  const closesAt = new Date(Date.now() + hours * 3_600_000).toISOString();
  const { data: running } = await reopeningsTable().select("id").eq("cycle_id", cycleId).eq("branch_id", branchId).is("closed_at", null).gt("closes_at", new Date().toISOString()).limit(1);
  const { error } = running?.length
    ? await reopeningsTable().update({ closes_at: closesAt }).eq("id", running[0].id)
    : await reopeningsTable().insert({ cycle_id: cycleId, branch_id: branchId, closes_at: closesAt, opened_by: officer.id, opened_by_name: officer.full_name ?? officer.email });
  if (error) return { error: error.message };

  // Expired claims go back to the branch: in progress when something was answered, with every saved answer and photo.
  const expired = missed.filter((a) => a.status === "expired").map((a) => a.id);
  if (expired.length) {
    const { data: answers } = await admin.from("self_audit_audit_answers").select("assignment_id").in("assignment_id", expired);
    const started = new Set((answers ?? []).map((a) => a.assignment_id));
    for (const [status, ids] of [["in_progress", expired.filter((id) => started.has(id))], ["not_started", expired.filter((id) => !started.has(id))]] as const) {
      if (!ids.length) continue;
      const { error: e } = await admin.from("self_audit_audit_assignments").update({ status }).in("id", [...ids]).eq("status", "expired");
      if (e) return { error: e.message };
    }
  }
  // Branch operations marked reviewed by a force finalize, but never submitted: open again.
  if (ops && opsMissed && ops.status !== "not_started") {
    const { error: e } = await admin.from("self_audit_branch_operation_progress").update({ status: "not_started", reviewed_at: null, reviewed_by: null }).eq("cycle_id", cycleId).eq("branch_id", branchId).is("submitted_at", null);
    if (e) return { error: e.message };
  }
  refresh(cycleId, branchId);
  return {};
}

/** Ends a running reopening now: what was not submitted is locked again. */
export async function closeReopening(id: string): Promise<{ error?: string }> {
  await requireRole("officer");
  const { data, error } = await reopeningsTable().update({ closed_at: new Date().toISOString() }).eq("id", id).is("closed_at", null).select("cycle_id, branch_id").maybeSingle();
  if (error) return { error: error.message };
  await expireOverdueAssignments();
  if (data) refresh((data as Reopening).cycle_id, (data as Reopening).branch_id);
  return {};
}
