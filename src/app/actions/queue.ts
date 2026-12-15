"use server";

// The customer queue's staff side: the service and spare parts desks, queue settings. Every action checks the person's
// queue access (lib/queue/server) and that the ticket is in a branch they may work in.

import { revalidatePath } from "next/cache";
import { createAdminClient } from "@/lib/supabase/admin";
import { cleanSchedule, saudiNow, type Receiving } from "@/lib/queue/hours";
import { branchReceiving, settingsKey, spokenKey, getQueueAccess, canUseBranch, branchSettings, pushTurnAlert, effectiveQueueRole, type QueueAccess } from "@/lib/queue/server";
import { forget, keepFor } from "@/lib/queue/short-cache";
import { branchTeam, quickShare, withAdvisor, type TeamMember } from "@/lib/queue/presence-server";
import { modelOfVin } from "@/lib/queue/join";
import { customerOpenWips, type OpenWip } from "@/lib/queue/open-wips";
import { vehicleFindings, type QcFinding } from "@/lib/qc/findings";
import { RECEPTION_BOOKED, ALL_TIERS, callOrder, fullOrder, pickNext, tierOf, startOfSaudiDay, type QueueTicket, type QueueSettings, type Tier, type TicketStatus } from "@/lib/queue/core";
import type { Database } from "@/lib/supabase/types";
import { sendMail } from "@/lib/gmail";
import { siteOrigin } from "@/lib/site-origin";
import { receptionManagerEmails } from "@/lib/courtesy/fleet-server";

type Kind = "service" | "parts";
const DAY_MS = 24 * 3600_000;
// Completing without the WIP (added later on the desk) started on this day; older tickets without one are not asked for it.
const WIP_LATER_FROM = "2026-12-08T00:00:00+03:00";

async function access(): Promise<QueueAccess> {
  const a = await getQueueAccess();
  if (!a) throw new Error("No queue access.");
  return a;
}

/** May this person use this desk (service / parts) in this branch? */
function canUseDesk(a: QueueAccess, branchId: string, kind: Kind) {
  if (!canUseBranch(a, branchId)) return false;
  if (a.role === "manager") return true;
  return kind === "parts" ? a.role === "parts_advisor" : a.role === "advisor";
}

const kindOf = (tk: { service_mode: string }): Kind => (tk.service_mode === "spare_parts" ? "parts" : "service");

async function ticketFor(a: QueueAccess, ticketId: string) {
  const { data } = await createAdminClient().from("self_audit_queue_tickets").select("*").eq("id", ticketId).maybeSingle();
  if (!data || !canUseDesk(a, data.branch_id, kindOf(data))) return null;
  return data as QueueTicket;
}

const meName = (a: QueueAccess) => a.user.full_name || a.user.email;

export type DeskAdvisor = TeamMember & { quickToday: number };
/** Today's Quick Service customers served out of the fair-share turn. */
export type OutOfTurn = { ticketNumber: string | null; by: string | null; byId: string | null; turnOf: { id: string; name: string }[]; note: string | null; at: string };
export type DeskBoard = {
  me: { id: string; name: string; role: QueueAccess["role"] };
  waiting: QueueTicket[];
  /** Tickets called / in service right now (mine first). */
  active: QueueTicket[];
  /** The advisors with a customer now (for the transfer: "with a customer - next for them"). */
  withCustomer: string[];
  noShows: QueueTicket[];
  held: QueueTicket[];
  /** Finished with the advisor and waiting in the lounge for the car: the advisor's own; the manager every one. */
  lounge: QueueTicket[];
  /** Service customers completed without the WIP number (last 14 days) - the advisor adds it once the job card is opened. */
  wipPending: QueueTicket[];
  advisors: DeskAdvisor[];
  settings: QueueSettings;
  servedToday: number;
  /** The reception manager: all of today's; an advisor: those that were their turn or that they served. */
  outOfTurn: OutOfTurn[];
  receiving: Receiving;
  /** A manager who may change things (not view only). */
  canManage: boolean;
};

/** Everything a desk shows, read again every few seconds. */
export async function getDeskBoard(branchId: string, kind: Kind): Promise<DeskBoard | { error: string }> {
  const a = await access();
  if (!canUseDesk(a, branchId, kind)) return { error: "You do not work in this queue." };
  const admin = createAdminClient();
  const parts = (q: ReturnType<ReturnType<typeof admin.from>["select"]>) => (kind === "parts" ? q.eq("service_mode", "spare_parts") : q.neq("service_mode", "spare_parts"));
  const today = startOfSaudiDay();
  // Every desk asks every few seconds: one read for all its lists; today's counts are kept for some seconds.
  const [lists, done, settings, team, skipped, noWip] = await Promise.all([
    parts(admin.from("self_audit_queue_tickets").select("*").eq("branch_id", branchId))
      .or(`status.in.(waiting,called,in_service),and(status.eq.held,held_at.gte."${new Date(Date.now() - DAY_MS).toISOString()}"),and(status.eq.no_show,queue_entry_at.gte."${today}"),and(status.eq.completed,lounge_at.gte."${new Date(Date.now() - DAY_MS).toISOString()}",lounge_left_at.is.null)`)
      .order("queue_entry_at", { ascending: true }),
    keepFor(`queue-done:${branchId}`, 10_000, async () => {
      const { data, error } = await admin.from("self_audit_queue_tickets").select("advisor_id, status, service_mode, wip_service_type, served_at, closed_at").eq("branch_id", branchId).gte("served_at", today);
      if (error) throw new Error(error.message);
      return data ?? [];
    }).catch(() => []),
    branchSettings(branchId),
    branchTeam(branchId, kind),
    kind === "service"
      ? keepFor(`queue-out-of-turn:${branchId}`, 10_000, async () => {
          const { data, error } = await admin
            .from("self_audit_queue_tickets")
            .select("ticket_number, advisor_id, advisor_name, out_of_turn_by_name, out_of_turn_for, out_of_turn_note, out_of_turn_at")
            .eq("branch_id", branchId)
            .gte("out_of_turn_at", today)
            .order("out_of_turn_at", { ascending: false })
            .limit(30);
          if (error) throw new Error(error.message);
          return data ?? [];
        }).catch(() => [])
      : Promise.resolve([]),
    kind === "service"
      ? keepFor(`queue-no-wip:${branchId}`, 10_000, async () => {
          const { data, error } = await admin
            .from("self_audit_queue_tickets")
            .select("*")
            .eq("branch_id", branchId)
            .eq("status", "completed")
            .neq("service_mode", "spare_parts")
            .is("wip_number", null)
            .gte("closed_at", new Date(Math.max(Date.now() - 14 * DAY_MS, Date.parse(WIP_LATER_FROM))).toISOString())
            .order("closed_at", { ascending: false })
            .limit(200);
          if (error) throw new Error(error.message);
          return (data ?? []) as QueueTicket[];
        }).catch(() => [] as QueueTicket[])
      : Promise.resolve([] as QueueTicket[]),
  ]);
  if (lists.error) return { error: "The queue could not be read - trying again." };
  const all = (lists.data ?? []) as QueueTicket[];
  const rows = all.filter((tk) => tk.status === "waiting" || tk.status === "called" || tk.status === "in_service");
  const noShows = all.filter((tk) => tk.status === "no_show").reverse().slice(0, 10);
  // In the lounge (since the last 24 hours, the car not handed over yet): the advisor's own; the manager every one.
  const lounge = all.filter((tk) => tk.status === "completed" && tk.lounge_at && (a.role === "manager" || tk.advisor_id === a.user.id)).sort((x, y) => (x.lounge_at ?? "").localeCompare(y.lounge_at ?? ""));
  // On hold: the manager sees every one; an advisor their own (to call them back).
  const held = all.filter((tk) => tk.status === "held" && (a.role === "manager" || tk.advisor_id === a.user.id)).sort((x, y) => (y.held_at ?? "").localeCompare(x.held_at ?? ""));
  const served = done.filter((d) => d.status === "completed" && (d.service_mode === "spare_parts") === (kind === "parts") && Date.parse(d.closed_at ?? "") >= Date.parse(today)).length;
  const quick: Record<string, number> = {};
  if (kind === "service") for (const d of done) if (d.wip_service_type === "quick_service" && d.advisor_id) quick[d.advisor_id] = (quick[d.advisor_id] ?? 0) + 1;
  const active = rows.filter((tk) => tk.status !== "waiting").sort((x, y) => Number(y.advisor_id === a.user.id) - Number(x.advisor_id === a.user.id));
  return {
    me: { id: a.user.id, name: meName(a), role: a.role },
    waiting: rows.filter((tk) => tk.status === "waiting"),
    active: a.role === "manager" ? active : active.filter((tk) => tk.advisor_id === a.user.id),
    withCustomer: [...new Set(active.map((tk) => tk.advisor_id).filter((id): id is string => !!id))],
    noShows,
    held,
    lounge,
    wipPending: noWip.filter((tk) => a.role === "manager" || tk.advisor_id === a.user.id),
    advisors: team.map((m) => ({ ...m, quickToday: quick[m.id] ?? 0 })),
    settings,
    servedToday: served,
    outOfTurn: skipped
      .map((s) => ({ ticketNumber: s.ticket_number, by: s.out_of_turn_by_name, byId: s.advisor_id, turnOf: s.out_of_turn_for ?? [], note: s.out_of_turn_note, at: s.out_of_turn_at! }))
      .filter((s) => a.role === "manager" || s.byId === a.user.id || s.turnOf.some((t) => t.id === a.user.id)),
    receiving: (await branchReceiving(branchId)).receiving,
    canManage: a.role === "manager" && !a.user.viewOnly,
  };
}

/** An advisor calls customers only while available (arrived, not on a break, not left). A manager always may. */
async function notAvailable(a: QueueAccess, branchId: string, kind: Kind): Promise<string | null> {
  if (a.role === "manager") return null;
  const me = (await branchTeam(branchId, kind)).find((m) => m.id === a.user.id);
  if (!me || me.presence.status === "available") return null;
  return me.presence.status === "break" ? "You are on break - press I am back first. · اضغط عدت من الاستراحة أولاً." : "Press I have arrived first. · اضغط وصلت أولاً.";
}

/** Marks a waiting ticket as called by me - only if nobody took it a moment earlier. */
async function claim(a: QueueAccess, ticketId: string): Promise<boolean> {
  const { data } = await createAdminClient()
    .from("self_audit_queue_tickets")
    .update({
      status: "called",
      served_at: new Date().toISOString(),
      advisor_id: a.user.id,
      advisor_name: meName(a),
      preassigned_advisor_id: null,
      preassigned_advisor_name: null,
      preassign_urgent: false,
      was_held: false,
      pinned_at: null,
    })
    .eq("id", ticketId)
    .eq("status", "waiting")
    .select("id");
  if (!data?.length) return false;
  void pushTurnAlert(ticketId);
  return true;
}

const ONE_AT_A_TIME = "Finish the customer with you first (Complete, Transfer or Back to queue). · أنهِ خدمة العميل الحالي أولاً.";

/** A Quick Service customer this advisor may not take now: it is another advisor's fair-share turn. */
export type HeldQuick = { ticketId: string; ticketNumber: string | null; customer: string; mine: number; turnOf: { id: string; name: string; count: number }[] };

/**
 * "Call next customer": the ranking of the branch settings; a ticket someone else took first is skipped. When the only
 * customer left is a Quick Service one that is another advisor's fair-share turn, it says whose (`held`); the advisor may
 * then serve them anyway (`outOfTurn`), confirming that advisor is not available - recorded, and shown to the reception
 * manager and to that advisor.
 */
export async function callNextCustomer(branchId: string, kind: Kind, outOfTurn?: { ticketId: string; note: string }): Promise<{ ticketId?: string; error?: string; held?: HeldQuick }> {
  const a = await access();
  if (!canUseDesk(a, branchId, kind)) return { error: "You do not work in this queue." };
  const away = await notAvailable(a, branchId, kind);
  if (away) return { error: away };
  // Everyone at a desk (advisor or manager) serves one customer at a time.
  if (await withAdvisor(a.user.id)) return { error: ONE_AT_A_TIME };
  const admin = createAdminClient();
  // Quick Service is shared between the advisors at the desk now: nobody waits for one who is off or on a break.
  const [settings, counts] = await Promise.all([branchSettings(branchId), kind === "service" ? quickShare(branchId) : Promise.resolve({})]);
  for (let attempt = 0; attempt < 3; attempt++) {
    let q = admin.from("self_audit_queue_tickets").select("*").eq("branch_id", branchId).eq("status", "waiting");
    q = kind === "parts" ? q.eq("service_mode", "spare_parts") : q.neq("service_mode", "spare_parts");
    const { data } = await q.order("queue_entry_at", { ascending: true });
    const waiting = (data ?? []) as QueueTicket[];
    const mine = waiting.filter((tk) => !tk.preassigned_advisor_id || tk.preassigned_advisor_id === a.user.id);
    const next =
      kind === "parts"
        ? waiting.find((tk) => tk.preassigned_advisor_id === a.user.id && tk.preassign_urgent) ?? callOrder(mine, settings)[0] ?? null
        : pickNext(waiting, a.user.id, counts, settings);
    if (!next) {
      // The Quick Service customer waiting for another advisor's turn (the advisors with fewer today, at the desk now).
      const open = waiting.filter((tk) => !tk.preassigned_advisor_id || tk.preassigned_advisor_id === a.user.id);
      const quick = kind === "service" ? callOrder(open, settings).find((tk) => tierOf(tk) === "quick_service") : undefined;
      const mineCount = (counts as Record<string, number>)[a.user.id] ?? 0;
      if (quick) {
        const team = await branchTeam(branchId, "service");
        // Whose turn it really is: the advisors at the desk with the fewest (the ones Call next would give it to) - not
        // everyone with fewer than me, who may be waiting for their own turn too.
        const all = Object.values(counts as Record<string, number>);
        const fewest = all.length ? Math.min(...all) : 0;
        const turnOf = team
          .filter((m) => {
            const n = (counts as Record<string, number>)[m.id] ?? 0;
            return m.id !== a.user.id && m.presence.status === "available" && n < mineCount && n <= fewest;
          })
          .map((m) => ({ id: m.id, name: m.name, count: (counts as Record<string, number>)[m.id] ?? 0 }));
        if (outOfTurn?.ticketId === quick.id) {
          const { data } = await admin
            .from("self_audit_queue_tickets")
            .update({ out_of_turn_by_name: meName(a), out_of_turn_for: turnOf.map(({ id, name }) => ({ id, name })), out_of_turn_note: String(outOfTurn.note ?? "").trim().slice(0, 300) || null, out_of_turn_at: new Date().toISOString() })
            .eq("id", quick.id)
            .eq("status", "waiting")
            .select("id");
          if (data?.length && (await claim(a, quick.id))) return { ticketId: quick.id };
          continue;
        }
        if (turnOf.length) {
          // The only customer waiting, and everyone whose turn it is has a customer now: no need to wait for them.
          if (waiting.length === 1) {
            const { data: busy } = await admin
              .from("self_audit_queue_tickets")
              .select("advisor_id")
              .in("advisor_id", turnOf.map((t) => t.id))
              .in("status", ["called", "in_service"])
              .gte("served_at", startOfSaudiDay());
            const withCustomer = new Set((busy ?? []).map((b) => b.advisor_id));
            if (turnOf.every((t) => withCustomer.has(t.id))) {
              if (await claim(a, quick.id)) return { ticketId: quick.id };
              continue;
            }
          }
          return { held: { ticketId: quick.id, ticketNumber: quick.ticket_number, customer: quick.customer_name, mine: mineCount, turnOf } };
        }
      }
      return { error: "No customer for you right now. · لا يوجد عميل متاح لك الآن." };
    }
    if (await claim(a, next.id)) return { ticketId: next.id };
  }
  return { error: "The queue is busy - try again. · حاول مرة أخرى." };
}

/**
 * A customer another advisor handed to me while I was with a customer: I may take them now, next to the one with me
 * (both at once), instead of finishing first.
 */
export async function takeHandedOver(ticketId: string): Promise<{ error?: string }> {
  const a = await access();
  if (a.user.viewOnly) return { error: "View only." };
  const tk = await ticketFor(a, ticketId);
  if (!tk || tk.status !== "waiting" || tk.preassigned_advisor_id !== a.user.id || !tk.transferred_from_id) return { error: "This customer is not waiting for you." };
  const away = await notAvailable(a, tk.branch_id, kindOf(tk));
  if (away) return { error: away };
  return (await claim(a, ticketId)) ? {} : { error: "This ticket has already moved on." };
}

/** "Serve now" on one waiting ticket (managers, and the spare parts desk). */
export async function serveTicket(ticketId: string): Promise<{ error?: string }> {
  const a = await access();
  const tk = await ticketFor(a, ticketId);
  if (!tk) return { error: "Ticket not found." };
  if (a.role === "advisor") return { error: "Use Call next customer." };
  const away = await notAvailable(a, tk.branch_id, kindOf(tk));
  if (away) return { error: away };
  if (await withAdvisor(a.user.id)) return { error: ONE_AT_A_TIME };
  return (await claim(a, ticketId)) ? {} : { error: "Someone else called this customer." };
}

type TicketUpdate = Database["public"]["Tables"]["self_audit_queue_tickets"]["Update"];

async function update(a: QueueAccess, ticketId: string, from: TicketStatus[], values: TicketUpdate): Promise<{ error?: string }> {
  const tk = await ticketFor(a, ticketId);
  if (!tk) return { error: "Ticket not found." };
  // A called customer belongs to the advisor who called first: another advisor cannot change the ticket (a manager may).
  const taken = a.role !== "manager" && (tk.status === "called" || tk.status === "in_service");
  if (taken && tk.advisor_id && tk.advisor_id !== a.user.id) return { error: `${tk.advisor_name ?? "Another advisor"} has this customer. · العميل لدى ${tk.advisor_name ?? "مستشار آخر"}.` };
  let q = createAdminClient().from("self_audit_queue_tickets").update(values).eq("id", ticketId).in("status", from);
  if (taken && tk.advisor_id) q = q.eq("advisor_id", a.user.id);
  const { data, error } = await q.select("id");
  if (error) return { error: error.message };
  return data?.length ? {} : { error: "This ticket has already moved on." };
}

export async function completeTicket(ticketId: string, wipNumber: string, lounge = false): Promise<{ error?: string }> {
  const a = await access();
  const wip = String(wipNumber ?? "").trim().slice(0, 30);
  // A service customer is completed only with the WIP number of the job (the spare parts desk has none).
  const tk = await ticketFor(a, ticketId);
  if (!tk) return { error: "Ticket not found." };
  // The WIP may come later (the job card is not opened yet): the ticket then waits on the desk under "WIP number to add".
  if (kindOf(tk) !== "parts" && wip && !/^\d{5}$/.test(wip)) return { error: "The WIP number has 5 digits. · رقم أمر العمل 5 أرقام." };
  const now = new Date().toISOString();
  return update(a, ticketId, ["called", "in_service"], { status: "completed", closed_at: now, ...(lounge ? { lounge_at: now } : {}), ...(wip ? { wip_number: wip } : {}) });
}

/**
 * The customer cancelled and nothing was done (no job card, so no WIP number): the ticket is closed as cancelled - from
 * the advisor's desk while with them, or from "WIP number to add" after it was completed without one.
 */
export async function cancelByCustomer(ticketId: string, reason: string): Promise<{ error?: string }> {
  const a = await access();
  if (a.user.viewOnly) return { error: "View only." };
  const tk = await ticketFor(a, ticketId);
  if (!tk) return { error: "Ticket not found." };
  const why = String(reason ?? "").trim().slice(0, 300);
  const notes = [tk.notes?.trim(), `Cancelled by the customer${why ? `: ${why}` : ""} (${meName(a)})`].filter(Boolean).join("\n");
  if (tk.status === "completed") {
    if (tk.wip_number) return { error: "This customer has a WIP number - the job was opened." };
    if (a.role !== "manager" && tk.advisor_id !== a.user.id) return { error: "Only their advisor or the manager can change this." };
    const { data, error } = await createAdminClient().from("self_audit_queue_tickets").update({ status: "cancelled", lounge_left_at: tk.lounge_at ? new Date().toISOString() : tk.lounge_left_at, notes }).eq("id", ticketId).eq("status", "completed").is("wip_number", null).select("id");
    if (error) return { error: error.message };
    return data?.length ? {} : { error: "This ticket has already moved on." };
  }
  return update(a, ticketId, ["called", "in_service"], { status: "cancelled", closed_at: new Date().toISOString(), notes });
}

/** The WIP number of a service customer completed without it, once the job card is opened. Their advisor or a manager. */
export async function setTicketWip(ticketId: string, wipNumber: string): Promise<{ error?: string }> {
  const a = await access();
  if (a.user.viewOnly) return { error: "View only." };
  const wip = String(wipNumber ?? "").trim();
  if (!/^\d{5}$/.test(wip)) return { error: "The WIP number has 5 digits. · رقم أمر العمل 5 أرقام." };
  const tk = await ticketFor(a, ticketId);
  if (!tk || tk.status !== "completed" || kindOf(tk) === "parts") return { error: "Ticket not found." };
  if (a.role !== "manager" && tk.advisor_id !== a.user.id) return { error: "Only the customer's advisor or the manager does this." };
  const { error } = await createAdminClient().from("self_audit_queue_tickets").update({ wip_number: wip }).eq("id", ticketId).is("wip_number", null);
  if (error) return { error: error.message };
  forget(`queue-no-wip:${tk.branch_id}`);
  return {};
}

/** The lounge customer's car is handed over (or they left): off the lounge list. Their advisor or a manager. */
export async function leaveLounge(ticketId: string): Promise<{ error?: string }> {
  const a = await access();
  if (a.user.viewOnly) return { error: "View only." };
  const tk = await ticketFor(a, ticketId);
  if (!tk || tk.status !== "completed" || !tk.lounge_at || tk.lounge_left_at) return { error: "This customer is not in the lounge." };
  if (a.role !== "manager" && tk.advisor_id !== a.user.id) return { error: "Only the customer's advisor or the manager does this." };
  const { error } = await createAdminClient().from("self_audit_queue_tickets").update({ lounge_left_at: new Date().toISOString(), lounge_left_by_name: meName(a) }).eq("id", ticketId).is("lounge_left_at", null);
  return error ? { error: error.message } : {};
}

export async function saveTicketNotes(ticketId: string, notes: string): Promise<{ error?: string }> {
  const a = await access();
  return update(a, ticketId, ["waiting", "called", "in_service", "held"], { notes: String(notes ?? "").trim().slice(0, 2000) || null });
}

export async function startService(ticketId: string): Promise<{ error?: string }> {
  return update(await access(), ticketId, ["called"], { status: "in_service" });
}

export async function markNoShow(ticketId: string): Promise<{ error?: string }> {
  return update(await access(), ticketId, ["called", "in_service"], { status: "no_show" });
}

/**
 * On hold for 24 hours: the customer (or the desk) can bring it back with priority, and the advisor who held it can call
 * them back any time. An advisor with more than 2 customers on hold: the branch's reception managers get an e-mail.
 */
export async function holdTicket(ticketId: string): Promise<{ error?: string }> {
  const a = await access();
  const r = await update(a, ticketId, ["called", "in_service"], { status: "held", held_at: new Date().toISOString() });
  if (!r.error) await mailIfManyHeld(a, ticketId).catch(() => undefined);
  return r;
}

const MAX_HELD = 2;
const NL = String.fromCharCode(10);

async function mailIfManyHeld(a: QueueAccess, ticketId: string) {
  const admin = createAdminClient();
  const { data: tk } = await admin.from("self_audit_queue_tickets").select("branch_id, advisor_id, advisor_name").eq("id", ticketId).maybeSingle();
  if (!tk?.advisor_id) return;
  const { data: held } = await admin
    .from("self_audit_queue_tickets")
    .select("ticket_number, customer_name, held_at")
    .eq("branch_id", tk.branch_id)
    .eq("advisor_id", tk.advisor_id)
    .eq("status", "held")
    .gte("held_at", new Date(Date.now() - DAY_MS).toISOString())
    .order("held_at");
  const list = held ?? [];
  if (list.length <= MAX_HELD) return;
  const [to, { data: branch }] = await Promise.all([receptionManagerEmails(tk.branch_id), admin.from("self_audit_branches").select("name, queue_code").eq("id", tk.branch_id).maybeSingle()]);
  if (!to.length) return;
  const who = tk.advisor_name ?? meName(a);
  const at = (iso: string | null) => (iso ? new Date(iso).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Riyadh" }) : "");
  await sendMail({
    kind: "queue-many-held",
    to,
    subject: `Customer queue: ${who} has ${list.length} customers on hold${branch ? ` (${branch.name})` : ""}`,
    text: [
      `${who} has ${list.length} customers on hold now${branch ? ` at ${branch.name}` : ""} (more than ${MAX_HELD}):`,
      "",
      ...list.map((h) => `- ${h.ticket_number ?? ""} ${h.customer_name ?? ""} - on hold since ${at(h.held_at)}`),
      "",
      "Please follow up with the advisor.",
      ...(branch?.queue_code ? ["", `${await siteOrigin()}/queue/${branch.queue_code}`] : []),
      "",
      "Warranty Department - Jiad Modern Motors",
    ].join(NL),
    dedupeKey: `queue-many-held:${tk.advisor_id}:${startOfSaudiDay()}:${list.length}`,
  });
}

/** The advisor who held a customer calls them back (one customer at a time); a manager may call back anyone's. */
export async function callBackHeld(ticketId: string): Promise<{ error?: string }> {
  const a = await access();
  if (a.user.viewOnly) return { error: "View only." };
  const tk = await ticketFor(a, ticketId);
  if (!tk || tk.status !== "held") return { error: "This customer is not on hold." };
  if (a.role !== "manager" && tk.advisor_id !== a.user.id) return { error: "Only the advisor who held this customer calls them back." };
  const away = await notAvailable(a, tk.branch_id, kindOf(tk));
  if (away) return { error: away };
  if (await withAdvisor(a.user.id)) return { error: ONE_AT_A_TIME };
  const { data, error } = await createAdminClient()
    .from("self_audit_queue_tickets")
    .update({ status: "called", advisor_id: a.user.id, advisor_name: meName(a), served_at: new Date().toISOString() })
    .eq("id", ticketId)
    .eq("status", "held")
    .select("id");
  if (error) return { error: error.message };
  if (!data?.length) return { error: "This ticket has already moved on." };
  void pushTurnAlert(ticketId);
  return {};
}

export async function reactivateTicket(ticketId: string): Promise<{ error?: string }> {
  return update(await access(), ticketId, ["held"], { status: "waiting", was_held: true, advisor_id: null, advisor_name: null, served_at: null });
}

/** A no-show back at the end of the line. */
export async function returnToQueue(ticketId: string): Promise<{ error?: string }> {
  return update(await access(), ticketId, ["no_show", "called"], {
    status: "waiting",
    queue_entry_at: new Date().toISOString(),
    advisor_id: null,
    advisor_name: null,
    served_at: null,
  });
}

/** A manager reserves a waiting customer for one advisor (urgent = served next by that advisor); null clears it. */
export async function assignTicket(ticketId: string, advisorId: string | null, urgent: boolean): Promise<{ error?: string }> {
  const a = await access();
  if (a.role !== "manager") return { error: "Only the queue manager assigns customers." };
  const tk = await ticketFor(a, ticketId);
  if (!tk) return { error: "Ticket not found." };
  if (!advisorId) return update(a, ticketId, ["waiting"], { preassigned_advisor_id: null, preassigned_advisor_name: null, preassign_urgent: false });
  const { data: adv } = await createAdminClient().from("self_audit_users").select("id, full_name, email, branch_id, queue_role, role").eq("id", advisorId).maybeSingle();
  if (!adv || adv.branch_id !== tk.branch_id || !effectiveQueueRole(adv)) return { error: "That advisor is not in this branch's queue." };
  const there = (await branchTeam(tk.branch_id, kindOf(tk))).find((m) => m.id === adv.id)?.presence.status;
  if (there === "off" || there === "none") return { error: "That advisor is not at the branch now." };
  return update(a, ticketId, ["waiting"], { preassigned_advisor_id: adv.id, preassigned_advisor_name: adv.full_name || adv.email, preassign_urgent: !!urgent });
}

/** The reception manager moves a waiting customer to the front (on), or back to the normal order (off). */
export async function pinTicket(ticketId: string, on: boolean): Promise<{ error?: string }> {
  const a = await access();
  if (a.role !== "manager" || a.user.viewOnly) return { error: "Only the queue manager changes the order." };
  return update(a, ticketId, ["waiting"], { pinned_at: on ? new Date().toISOString() : null });
}

export type TicketAppointment = {
  date: string;
  time: string | null;
  wip: string | null;
  name: string | null;
  mobile: string | null;
  vin: string | null;
  model: string | null;
  registration: string | null;
  mileage: string | null;
  description: string | null;
  advisor: string | null;
  code: string | null;
  status: string | null;
  source: "mail" | "upload" | "manual";
  addedBy: string | null;
  /** The receptionist booked it (by hand, e.g. on the phone). */
  byReception: boolean;
};

/** The appointment a ticket came for (as booked), with the vehicle from Open WIPs: for the advisor serving the customer. */
export async function ticketAppointment(ticketId: string): Promise<TicketAppointment | null> {
  const tk = await ticketFor(await access(), ticketId);
  if (!tk?.appointment_id) return null;
  const admin = createAdminClient();
  const { data: a } = await admin.from("self_audit_queue_appointments").select("*").eq("id", tk.appointment_id).eq("branch_id", tk.branch_id).maybeSingle();
  if (!a) return null;
  const [{ data: w }, model] = await Promise.all([
    a.wip_no || tk.wip_number
      ? admin.from("self_audit_open_wips").select("model, registration, mileage, vin").eq("branch_id", tk.branch_id).eq("wip_no", (a.wip_no || tk.wip_number)!).limit(1).maybeSingle()
      : Promise.resolve({ data: null as { model: string | null; registration: string | null; mileage: number | null; vin: string | null } | null }),
    modelOfVin(a.vin),
  ]);
  return {
    date: a.appt_date,
    time: a.appt_time ? a.appt_time.slice(0, 5) : null,
    wip: a.wip_no,
    name: a.customer_name,
    mobile: a.mobile,
    vin: a.vin ?? w?.vin ?? null,
    model: model ?? w?.model ?? null,
    registration: w?.registration ?? null,
    mileage: w?.mileage != null ? String(w.mileage) : null,
    description: a.description,
    advisor: a.service_reception,
    code: a.appointment_code,
    status: a.status_text,
    source: a.source,
    addedBy: a.created_by_name,
    byReception: a.source === "manual" && a.status_text === RECEPTION_BOOKED,
  };
}

/** The appointment the customer says they have: verified by the advisor (or manager), or not there - then a walk-in. */
export async function checkAppointment(ticketId: string, ok: boolean): Promise<{ error?: string }> {
  const a = await access();
  if (a.user.viewOnly) return { error: "View only." };
  const tk = await ticketFor(a, ticketId);
  if (!tk?.appointment_unverified) return { error: "Already checked." };
  return update(a, ticketId, ["waiting", "called", "in_service", "held"], {
    appointment_unverified: false,
    appointment_checked_at: new Date().toISOString(),
    appointment_checked_by: meName(a),
    ...(ok ? {} : { service_mode: "walk_in", appointment_at: null }),
  });
}

/** A customer left with an advisor who went on a break or off: the manager puts them back in front. */
export async function takeBack(ticketId: string): Promise<{ error?: string }> {
  const a = await access();
  if (a.role !== "manager" || a.user.viewOnly) return { error: "Only the queue manager does this." };
  return update(a, ticketId, ["called", "in_service"], { status: "waiting", pinned_at: new Date().toISOString(), advisor_id: null, advisor_name: null, served_at: null });
}

/** The customer's open WIPs at the branch now (the DMS report of today), for the advisor serving them. */
/**
 * The QC items still open for this customer's vehicles (waiting for an answer, or "comes later"): found through the ticket's
 * WIP numbers and the customer's open WIPs / vehicles.
 */
export async function ticketQcFindings(ticketId: string): Promise<QcFinding[]> {
  const tk = await ticketFor(await access(), ticketId);
  if (!tk) return [];
  const wips = [tk.wip_number, ...(tk.open_wips ?? []).map((w) => w.wip)];
  const open = await customerOpenWips(tk.branch_id, tk.mobile, { wips }).catch(() => [] as OpenWip[]);
  return vehicleFindings(tk.branch_id, [...wips, ...open.map((w) => w.wip)], open.map((w) => w.vin));
}

export async function ticketOpenWips(ticketId: string): Promise<OpenWip[]> {
  const tk = await ticketFor(await access(), ticketId);
  if (!tk) return [];
  return customerOpenWips(tk.branch_id, tk.mobile, { wips: [tk.wip_number, ...(tk.open_wips ?? []).map((w) => w.wip)] });
}

/**
 * The advisor hands the customer to another advisor of the branch (with a note): at once when that advisor is free, else the
 * customer waits for that advisor only, first in their line. The other advisor sees who handed it over.
 */
export async function transferToAdvisor(ticketId: string, toId: string, note: string): Promise<{ error?: string; name?: string; waiting?: boolean }> {
  const a = await access();
  if (a.user.viewOnly) return { error: "View only." };
  const tk = await ticketFor(a, ticketId);
  if (!tk || !["called", "in_service"].includes(tk.status)) return { error: "This customer is not with an advisor now." };
  if (a.role !== "manager" && tk.advisor_id !== a.user.id) return { error: "Only the advisor serving this customer hands them over." };
  if (toId === tk.advisor_id) return { error: "The customer is already with this advisor." };
  const to = (await branchTeam(tk.branch_id, kindOf(tk))).find((m) => m.id === toId);
  if (!to) return { error: "That advisor is not in this branch's queue." };
  if (to.presence.status === "off" || to.presence.status === "none") return { error: `${to.name} is not at the branch now.` };
  const now = new Date().toISOString();
  const from = { transferred_from_id: a.user.id, transferred_from_name: meName(a), transferred_at: now, transfer_note: String(note ?? "").trim().slice(0, 300) || null };
  const free = to.presence.status === "available" && !(await withAdvisor(to.id));
  const values: TicketUpdate = free
    ? { ...from, status: "called", advisor_id: to.id, advisor_name: to.name, served_at: now, preassigned_advisor_id: null, preassigned_advisor_name: null, preassign_urgent: false }
    : { ...from, status: "waiting", advisor_id: null, advisor_name: null, served_at: null, preassigned_advisor_id: to.id, preassigned_advisor_name: to.name, preassign_urgent: true };
  const { data, error } = await createAdminClient().from("self_audit_queue_tickets").update(values).eq("id", ticketId).in("status", ["called", "in_service"]).select("id");
  if (error) return { error: error.message };
  if (!data?.length) return { error: "This ticket has already moved on." };
  if (free) void pushTurnAlert(ticketId); // the customer's phone: go to the new advisor
  return { name: to.name, waiting: !free };
}

/** The customer is handed to the branch's queue manager (or else its service manager). */
export async function transferToManager(ticketId: string): Promise<{ error?: string; name?: string }> {
  const a = await access();
  const tk = await ticketFor(a, ticketId);
  if (!tk) return { error: "Ticket not found." };
  const admin = createAdminClient();
  const { data: managers } = await admin
    .from("self_audit_users")
    .select("id, full_name, email, queue_role, role")
    .eq("branch_id", tk.branch_id)
    .or("queue_role.eq.manager,role.eq.service_manager");
  const m = (managers ?? []).filter((u) => u.id !== a.user.id).sort((x, y) => Number(y.queue_role === "manager") - Number(x.queue_role === "manager"))[0];
  if (!m) return { error: "No queue manager is set for this branch." };
  const name = m.full_name || m.email;
  const from = { transferred_from_id: a.user.id, transferred_from_name: meName(a), transferred_at: new Date().toISOString(), transfer_note: null };
  // The manager serves one customer at a time too: busy, the customer waits for the manager, first in line.
  const busy = (await withAdvisor(m.id)) > 0;
  const r = await update(
    a,
    ticketId,
    ["called", "in_service"],
    busy
      ? { ...from, status: "waiting", advisor_id: null, advisor_name: null, served_at: null, preassigned_advisor_id: m.id, preassigned_advisor_name: name, preassign_urgent: true }
      : { ...from, advisor_id: m.id, advisor_name: name },
  );
  return r.error ? r : { name };
}

/** Working hours of the branch (one entry per weekday, 0 = Sunday). */
export async function saveWorkingHours(branchId: string, schedule: unknown): Promise<{ error?: string }> {
  const a = await access();
  if (a.role !== "manager" || !canUseBranch(a, branchId) || a.user.viewOnly) return { error: "Only the queue manager changes the working hours." };
  const clean = cleanSchedule(schedule);
  const { error } = await createAdminClient()
    .from("self_audit_queue_settings")
    .upsert({ branch_id: branchId, schedule: clean, updated_by: meName(a), updated_at: new Date().toISOString() });
  if (error) return { error: error.message };
  forget(settingsKey(branchId));
  revalidatePath("/queue", "layout");
  return {};
}

/** Receiving now: follow the hours ("auto"), or open / closed for the rest of today. */
export async function setReceiving(branchId: string, mode: "auto" | "open" | "closed"): Promise<{ error?: string }> {
  const a = await access();
  if (a.role !== "manager" || !canUseBranch(a, branchId) || a.user.viewOnly) return { error: "Only the queue manager opens or closes receiving." };
  const { error } = await createAdminClient()
    .from("self_audit_queue_settings")
    .upsert({
      branch_id: branchId,
      receiving_override: mode === "auto" ? null : mode,
      override_date: mode === "auto" ? null : saudiNow().date,
      updated_by: meName(a),
      updated_at: new Date().toISOString(),
    });
  if (error) return { error: error.message };
  forget(settingsKey(branchId));
  revalidatePath("/queue", "layout");
  return {};
}

export async function saveQueueSettings(branchId: string, order: string[], fairnessEnabled: boolean, overrideMinutes: number): Promise<{ error?: string }> {
  const a = await access();
  if (a.role !== "manager" || !canUseBranch(a, branchId) || a.user.viewOnly) return { error: "Only the queue manager changes the settings." };
  const minutes = Math.round(Number(overrideMinutes));
  if (!Number.isFinite(minutes) || minutes < 0 || minutes > 240) return { error: "The fairness window is 0 to 240 minutes." };
  const clean = fullOrder(order.filter((t): t is Tier => ALL_TIERS.includes(t as Tier)));
  const { error } = await createAdminClient()
    .from("self_audit_queue_settings")
    .upsert({ branch_id: branchId, priority_order: clean, fairness_enabled: !!fairnessEnabled, fairness_override_minutes: minutes, updated_by: meName(a), updated_at: new Date().toISOString() });
  if (error) return { error: error.message };
  forget(settingsKey(branchId));
  revalidatePath("/queue", "layout");
  return {};
}

/**
 * The spoken call in this branch: the ticket number only, or with the advisor's name - and each advisor's name as the
 * call says it in Arabic (empty: guessed from the English name). Needs migration 0224.
 */
export async function saveCallSettings(branchId: string, sayName: boolean, names: { id: string; spoken: string }[]): Promise<{ error?: string }> {
  const a = await access();
  if (a.role !== "manager" || !canUseBranch(a, branchId) || a.user.viewOnly) return { error: "Only the queue manager changes the call." };
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const admin = createAdminClient() as any;
  const { error } = await admin
    .from("self_audit_queue_settings")
    .upsert({ branch_id: branchId, announce_advisor: !!sayName, updated_by: meName(a), updated_at: new Date().toISOString() });
  if (error) return { error: /announce_advisor/.test(error.message) ? "Not ready yet (migration 0224)." : error.message };
  const ids = [...new Set(names.map((n) => n.id))].slice(0, 200);
  if (ids.length) {
    const { data: inBranch } = await admin.from("self_audit_users").select("id").eq("branch_id", branchId).in("id", ids);
    const ok = new Set(((inBranch ?? []) as { id: string }[]).map((u) => u.id));
    for (const n of names) {
      if (!ok.has(n.id)) continue;
      const spoken = n.spoken.replace(/\s+/g, " ").trim().slice(0, 60) || null;
      const { error: e } = await admin.from("self_audit_users").update({ queue_spoken_name: spoken }).eq("id", n.id);
      if (e) return { error: e.message };
    }
  }
  forget(settingsKey(branchId));
  forget(spokenKey(branchId));
  revalidatePath("/queue", "layout");
  return {};
}
