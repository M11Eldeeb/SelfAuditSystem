"use server";

// Customer queue: the advisor says "I have arrived" / "Break" / "I am back" / "I am leaving"; the reception manager sets
// it for any advisor of the branch.

import { canUseBranch, branchReceiving, getQueueAccess, type QueueAccess } from "@/lib/queue/server";
import { branchTeam, savePresence, withAdvisor, type QueueKind } from "@/lib/queue/presence-server";
import { SPARE_PARTS_OPEN } from "@/lib/queue/core";
import type { Presence } from "@/lib/queue/presence";

type Status = "available" | "break" | "off";
const STATUSES: Status[] = ["available", "break", "off"];
const meName = (a: QueueAccess) => a.user.full_name || a.user.email;

const kindOfRole = (a: QueueAccess): QueueKind | null => (a.role === "advisor" ? "service" : a.role === "parts_advisor" ? "parts" : null);

/** The signed-in advisor's own status (for the question on every page); null for anyone else, or when the branch is closed now. */
export async function myPresence(): Promise<{ presence: Presence; name: string } | null> {
  const a = await getQueueAccess();
  const kind = a && kindOfRole(a);
  if (!a || !kind || !a.branchId || a.user.viewOnly || (kind === "parts" && !SPARE_PARTS_OPEN)) return null;
  const [team, { receiving }] = await Promise.all([branchTeam(a.branchId, kind), branchReceiving(a.branchId)]);
  // Not asked on a day off, before the first customer time or after the last one.
  if (!receiving.open && receiving.why !== "break") return null;
  const me = team.find((m) => m.id === a.user.id);
  return me ? { presence: me.presence, name: meName(a) } : null;
}

export async function setMyPresence(status: string): Promise<{ error?: string; released?: number }> {
  const a = await getQueueAccess();
  const kind = a && kindOfRole(a);
  const next = STATUSES.find((s) => s === status);
  if (!a || !kind || !a.branchId || a.user.viewOnly || !next) return { error: "Only the branch's advisors do this." };
  if (next !== "available" && (await withAdvisor(a.user.id))) return { error: "Finish the customer with you first (Complete, To manager or Back to queue). · أنهِ خدمة العميل الحالي أولاً." };
  return savePresence({ userId: a.user.id, branchId: a.branchId, kind, status: next, by: { id: a.user.id, name: meName(a) } });
}

/** The reception manager (or head office) sets an advisor's status for today. */
export async function setAdvisorPresence(branchId: string, userId: string, kind: QueueKind, status: string): Promise<{ error?: string; released?: number; busy?: boolean }> {
  const a = await getQueueAccess();
  const next = STATUSES.find((s) => s === status);
  if (!a || a.role !== "manager" || a.user.viewOnly || !canUseBranch(a, branchId) || !next) return { error: "Only the queue manager sets who is available." };
  const r = await savePresence({ userId, branchId, kind: kind === "parts" ? "parts" : "service", status: next, by: { id: a.user.id, name: meName(a) } });
  if (r.error) return r;
  return { ...r, busy: next !== "available" && (await withAdvisor(userId)) > 0 };
}
