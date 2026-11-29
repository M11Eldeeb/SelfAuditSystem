"use server";

// Customer queue: the reception screen. The receptionist (or the reception manager) adds customers who cannot join by
// themselves, and sees today's line.

import { createAdminClient } from "@/lib/supabase/admin";
import { branchReceiving, branchSettings, canUseBranch, getQueueAccess } from "@/lib/queue/server";
import { branchTeam } from "@/lib/queue/presence-server";
import { createTicket, isUuid, type JoinInput } from "@/lib/queue/join";
import { callOrder, startOfSaudiDay, type QueueTicket } from "@/lib/queue/core";
import type { Receiving } from "@/lib/queue/hours";

async function access(branchId: string) {
  const a = await getQueueAccess();
  return a && isUuid(branchId) && (a.role === "receptionist" || a.role === "manager") && canUseBranch(a, branchId) ? a : null;
}

export type ReceptionBoard = {
  service: QueueTicket[]; // waiting, in the order they are called
  parts: QueueTicket[];
  serving: QueueTicket[];
  available: { service: number; parts: number };
  receiving: Receiving;
};

export async function getReceptionBoard(branchId: string): Promise<ReceptionBoard | { error: string }> {
  if (!(await access(branchId))) return { error: "Only the reception team uses this page." };
  const [{ data }, settings, { receiving }, service, parts] = await Promise.all([
    createAdminClient().from("self_audit_queue_tickets").select("*").eq("branch_id", branchId).in("status", ["waiting", "called", "in_service"]).order("queue_entry_at", { ascending: true }),
    branchSettings(branchId),
    branchReceiving(branchId),
    branchTeam(branchId, "service"),
    branchTeam(branchId, "parts"),
  ]);
  const rows = (data ?? []) as QueueTicket[];
  const waiting = rows.filter((tk) => tk.status === "waiting");
  const today = startOfSaudiDay();
  const there = (team: typeof service) => team.filter((m) => m.presence.status === "available").length;
  return {
    service: callOrder(waiting.filter((tk) => tk.service_mode !== "spare_parts"), settings),
    parts: waiting.filter((tk) => tk.service_mode === "spare_parts"),
    serving: rows.filter((tk) => tk.status !== "waiting" && (tk.served_at ?? "") >= today),
    available: { service: there(service), parts: there(parts) },
    receiving,
  };
}

export async function addCustomer(input: JoinInput): Promise<{ id?: string; ticketNumber?: string; error?: string }> {
  const a = await access(input.branchId);
  if (!a || a.user.viewOnly) return { error: "Only the reception team adds customers." };
  return createTicket(input, { id: a.user.id, name: a.user.full_name || a.user.email });
}

/** A ticket added by mistake at the reception, while it is still waiting. */
export async function cancelAdded(branchId: string, ticketId: string): Promise<{ error?: string }> {
  const a = await access(branchId);
  if (!a || a.user.viewOnly || !isUuid(ticketId)) return { error: "Only the reception team does this." };
  const { data, error } = await createAdminClient()
    .from("self_audit_queue_tickets")
    .update({ status: "cancelled", closed_at: new Date().toISOString() })
    .eq("id", ticketId)
    .eq("branch_id", branchId)
    .eq("status", "waiting")
    .not("added_by", "is", null)
    .select("id");
  if (error) return { error: error.message };
  return data?.length ? {} : { error: "This customer was already called." };
}
