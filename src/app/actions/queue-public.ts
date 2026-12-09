"use server";

// The customer queue's public side (no sign-in): joining at the branch (QR / kiosk), the customer's ticket page,
// "find my ticket" by mobile and the branch TV. Each action reads or changes only what that page needs; the TV never
// gets customer names or mobiles.

import { headers } from "next/headers";
import { createAdminClient } from "@/lib/supabase/admin";
import { branchReceiving, branchSaysName, getQueueAccess, spokenAdvisor } from "@/lib/queue/server";
import { breakEndsAt, estimateWait, type Receiving } from "@/lib/queue/hours";
import { DAY_MS, createTicket, findAppointment, isUuid, openBranch, openBranchKept, wipDigits, type AppointmentInfo as Info, type AppointmentMatch, type JoinInput } from "@/lib/queue/join";
import { keepFor } from "@/lib/queue/short-cache";
import { normalizeMobile, startOfSaudiDay, type QueueTicket } from "@/lib/queue/core";

const ACTIVE = ["waiting", "called", "in_service"] as const;
export type AppointmentInfo = Info;

// The lookups by mobile or WIP number answer anyone on the internet, so one address may ask only so often: enough for a
// busy branch's Wi-Fi (each customer joining asks about 3 times), far too slow to go through mobile or WIP numbers one by
// one and collect customers' names. The reception desk (signed in) is not counted.
const LOOKUP_LIMIT = 90;
const LOOKUP_WINDOW_MS = 10 * 60_000;
const TOO_MANY = "Too many tries from this network - please wait a few minutes or ask the reception. · محاولات كثيرة، انتظر قليلًا أو اسأل الاستقبال.";

async function lookupAllowed(): Promise<boolean> {
  if (await getQueueAccess().catch(() => null)) return true;
  const h = await headers();
  const ip = (h.get("x-real-ip") ?? h.get("x-forwarded-for")?.split(",")[0] ?? "").trim();
  if (!ip) return true;
  const key = `queue-lookup:${ip}`;
  const admin = createAdminClient();
  const { count, error } = await admin
    .from("self_audit_login_failures")
    .select("id", { count: "exact", head: true })
    .eq("key", key)
    .gte("at", new Date(Date.now() - LOOKUP_WINDOW_MS).toISOString());
  if (!error && (count ?? 0) >= LOOKUP_LIMIT) return false; // the limit never blocks anyone because of its own error
  await admin.from("self_audit_login_failures").insert({ key }).then(
    () => undefined,
    () => undefined,
  );
  if (Math.random() < 0.02) await admin.from("self_audit_login_failures").delete().like("key", "queue-lookup:%").lt("at", new Date(Date.now() - 86_400_000).toISOString()).then(() => undefined, () => undefined);
  return true;
}

/** Before joining: a ticket this mobile already has in the branch (active, or held in the last 24 hours). */
export async function checkExistingTicket(branchId: string, mobileRaw: string): Promise<{ type: "active" | "held"; id: string; ticketNumber: string } | null> {
  const mobile = normalizeMobile(mobileRaw);
  if (!mobile || !(await openBranch(branchId)) || !(await lookupAllowed())) return null;
  const admin = createAdminClient();
  const { data: active } = await admin
    .from("self_audit_queue_tickets")
    .select("id, ticket_number")
    .eq("branch_id", branchId)
    .eq("mobile", mobile)
    .in("status", [...ACTIVE])
    .order("queue_entry_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (active) return { type: "active", id: active.id, ticketNumber: active.ticket_number ?? "" };
  const { data: held } = await admin
    .from("self_audit_queue_tickets")
    .select("id, ticket_number")
    .eq("branch_id", branchId)
    .eq("mobile", mobile)
    .eq("status", "held")
    .gte("held_at", new Date(Date.now() - DAY_MS).toISOString())
    .order("held_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  return held ? { type: "held", id: held.id, ticketNumber: held.ticket_number ?? "" } : null;
}

/** A returning customer: the name on their latest ticket (any branch, last year), to fill in at the kiosk. */
export async function knownCustomerName(mobileRaw: string): Promise<string | null> {
  const mobile = normalizeMobile(mobileRaw);
  if (!mobile || !(await lookupAllowed())) return null;
  const { data } = await createAdminClient()
    .from("self_audit_queue_tickets")
    .select("customer_name")
    .eq("mobile", mobile)
    .gte("queue_entry_at", new Date(Date.now() - 365 * DAY_MS).toISOString())
    .order("queue_entry_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  return data?.customer_name ?? null;
}

/** The kiosk, when "Appointment" is chosen: is there one today for this mobile (or this WIP number)? */
export async function lookupAppointment(branchId: string, mobileRaw: string, wipRaw?: string): Promise<AppointmentMatch> {
  if (!(await openBranch(branchId)) || !(await lookupAllowed())) return { status: "none" };
  return (await findAppointment(branchId, normalizeMobile(mobileRaw), wipDigits(wipRaw ?? ""))).match;
}

export async function joinQueue(input: JoinInput): Promise<{ id?: string; error?: string }> {
  const r = await createTicket(input, null);
  return r.id ? { id: r.id } : { error: r.error };
}

/** A held ticket (last 24 hours) back in the queue, ahead of new arrivals. */
export async function rejoinHeldTicket(ticketId: string): Promise<{ ok?: boolean; error?: string }> {
  if (!isUuid(ticketId)) return { error: "Ticket not found." };
  const { data, error } = await createAdminClient()
    .from("self_audit_queue_tickets")
    .update({ status: "waiting", was_held: true, advisor_id: null, advisor_name: null, served_at: null })
    .eq("id", ticketId)
    .eq("status", "held")
    .gte("held_at", new Date(Date.now() - DAY_MS).toISOString())
    .select("id");
  if (error || !data?.length) return { error: "This ticket can no longer be reactivated. · لا يمكن إعادة تنشيط هذه التذكرة." };
  return { ok: true };
}

export type TicketView = {
  ticket: Pick<QueueTicket, "id" | "ticket_number" | "status" | "service_mode" | "wip_service_type" | "services" | "advisor_name" | "served_at" | "queue_entry_at">;
  branch: { name: string; name_ar: string | null; queue_code: string | null };
  position: number | null; // people ahead + 1 while waiting
  /** Minutes until the customer is called (the break counted), while waiting. */
  etaMinutes: number | null;
  /** The branch is on its break now: it ends at this time ("13:00"). */
  breakUntil: string | null;
  /** The spoken call: with the advisor's name (said in Arabic as spokenAr) or the ticket number only. */
  call: { sayName: boolean; spokenAr: string | null };
};

/** The customer's ticket page: status, branch and place in line (same queue: service or spare parts). */
export async function getTicketView(ticketId: string): Promise<TicketView | null> {
  if (!isUuid(ticketId)) return null;
  const admin = createAdminClient();
  const { data: tk } = await admin
    .from("self_audit_queue_tickets")
    .select("id, branch_id, ticket_number, status, service_mode, wip_service_type, services, advisor_id, advisor_name, served_at, queue_entry_at")
    .eq("id", ticketId)
    .maybeSingle();
  if (!tk) return null;
  const branch = await keepFor(`queue-branch-name:${tk.branch_id}`, 60_000, async () => {
    const { data, error } = await admin.from("self_audit_branches").select("name, name_ar, queue_code").eq("id", tk.branch_id).maybeSingle();
    if (error) throw new Error(error.message);
    return data;
  }).catch(() => null);
  let position: number | null = null;
  if (tk.status === "waiting") {
    let q = admin
      .from("self_audit_queue_tickets")
      .select("id", { count: "exact", head: true })
      .eq("branch_id", tk.branch_id)
      .eq("status", "waiting")
      .lt("queue_entry_at", tk.queue_entry_at);
    q = tk.service_mode === "spare_parts" ? q.eq("service_mode", "spare_parts") : q.neq("service_mode", "spare_parts");
    const { count } = await q;
    position = (count ?? 0) + 1;
  }
  const { branch_id: _b, advisor_id: advisorId, ...ticket } = tk;
  void _b;
  const sayName = await branchSaysName(tk.branch_id);
  const call = { sayName, spokenAr: sayName ? await spokenAdvisor(tk.branch_id, advisorId, tk.advisor_name, true) : null };
  const hours = await branchReceiving(tk.branch_id);
  const etaMinutes = position != null ? estimateWait(hours.schedule, position - 1) : null;
  return { ticket, branch: branch ?? { name: "", name_ar: null, queue_code: null }, position, etaMinutes, breakUntil: breakEndsAt(hours.receiving), call };
}

/** "Find my ticket": the active tickets of this mobile, and the held ones (last 24 hours) that can be reactivated. */
export async function findTicketsByMobile(mobileRaw: string): Promise<{
  error?: string;
  active: { id: string; ticket_number: string | null; branch: string; branch_ar: string | null }[];
  held: { id: string; ticket_number: string | null; branch: string; branch_ar: string | null }[];
}> {
  const mobile = normalizeMobile(mobileRaw);
  if (!mobile) return { error: "Enter a Saudi mobile number (5X XXX XXXX). · أدخل رقم جوال صحيح.", active: [], held: [] };
  if (!(await lookupAllowed())) return { error: TOO_MANY, active: [], held: [] };
  const admin = createAdminClient();
  const [{ data: active }, { data: held }, { data: branches }] = await Promise.all([
    admin.from("self_audit_queue_tickets").select("id, ticket_number, branch_id").eq("mobile", mobile).in("status", [...ACTIVE]).order("queue_entry_at", { ascending: false }).limit(10),
    admin
      .from("self_audit_queue_tickets")
      .select("id, ticket_number, branch_id")
      .eq("mobile", mobile)
      .eq("status", "held")
      .gte("held_at", new Date(Date.now() - DAY_MS).toISOString())
      .order("held_at", { ascending: false })
      .limit(10),
    admin.from("self_audit_branches").select("id, name, name_ar"),
  ]);
  const b = new Map((branches ?? []).map((x) => [x.id, x]));
  const shape = (r: { id: string; ticket_number: string | null; branch_id: string }) => ({
    id: r.id,
    ticket_number: r.ticket_number,
    branch: b.get(r.branch_id)?.name ?? "",
    branch_ar: b.get(r.branch_id)?.name_ar ?? null,
  });
  return { active: (active ?? []).map(shape), held: (held ?? []).map(shape) };
}

export type DisplayCall = {
  id: string;
  ticket_number: string | null;
  advisor_name: string | null;
  status: string;
  served_at: string | null;
  parts: boolean;
  /** The call says the advisor's name (the branch's choice); spoken_ar is that name in Arabic. */
  say_name: boolean;
  spoken_ar: string | null;
};

/** The branch TV: today's latest calls (ticket number and advisor only) and how many are waiting. */
export async function getDisplayView(branchId: string): Promise<{ calls: DisplayCall[]; waiting: number; receiving: Receiving } | null> {
  if (!(await openBranchKept(branchId))) return null;
  const admin = createAdminClient();
  const [{ data, error }, { count }] = await Promise.all([
    admin
      .from("self_audit_queue_tickets")
      .select("id, ticket_number, advisor_id, advisor_name, status, served_at, service_mode")
      .eq("branch_id", branchId)
      .in("status", ["called", "in_service"])
      .gte("served_at", startOfSaudiDay())
      .order("served_at", { ascending: false })
      .limit(6),
    admin.from("self_audit_queue_tickets").select("id", { count: "exact", head: true }).eq("branch_id", branchId).eq("status", "waiting"),
  ]);
  if (error) return null; // the TV keeps what it shows
  const sayName = await branchSaysName(branchId);
  return {
    calls: await Promise.all(
      (data ?? []).map(async ({ service_mode, advisor_id, ...r }) => ({
        ...r,
        parts: service_mode === "spare_parts",
        say_name: sayName,
        spoken_ar: sayName ? await spokenAdvisor(branchId, advisor_id, r.advisor_name, true) : null,
      })),
    ),
    waiting: count ?? 0,
    receiving: (await branchReceiving(branchId)).receiving,
  };
}

/** This phone wants the "your turn" alert for this ticket. */
export async function saveQueuePush(ticketId: string, sub: { endpoint?: string; keys?: { p256dh?: string; auth?: string } }): Promise<{ ok: boolean }> {
  if (!isUuid(ticketId) || !sub?.endpoint || !sub.keys?.p256dh || !sub.keys?.auth) return { ok: false };
  if (!/^https:\/\//.test(sub.endpoint) || sub.endpoint.length > 1000) return { ok: false };
  const admin = createAdminClient();
  const { data: tk } = await admin.from("self_audit_queue_tickets").select("status").eq("id", ticketId).maybeSingle();
  if (!tk || !["waiting", "called", "held"].includes(tk.status)) return { ok: false };
  const { error } = await admin
    .from("self_audit_queue_push")
    .upsert({ ticket_id: ticketId, endpoint: sub.endpoint, p256dh: sub.keys.p256dh.slice(0, 200), auth: sub.keys.auth.slice(0, 100) }, { onConflict: "endpoint" });
  return { ok: !error };
}
