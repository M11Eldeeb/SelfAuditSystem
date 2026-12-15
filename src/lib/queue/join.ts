import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { modelFromText, modelName } from "@/lib/qc/constants";
import { branchReceiving } from "@/lib/queue/server";
import { keepFor } from "@/lib/queue/short-cache";
import { advisorOf, customerOpenWips, type JoinWip } from "@/lib/queue/open-wips";
import { branchTeam } from "@/lib/queue/presence-server";
import { canJoin, receivingText } from "@/lib/queue/hours";
import { SPARE_PARTS_OPEN, isQuickOnly, normalizeMobile, quickOnlyServices, saudiDate, startOfSaudiDay, type ServiceMode, type WipServiceType } from "@/lib/queue/core";

// Joining the queue: the customer's appointment and the new ticket. Used by the public pages (kiosk / QR) and by the
// reception screen (with who added it).

const MODES: ServiceMode[] = ["appointment", "walk_in", "inquiry", "spare_parts"];
const WIPS: WipServiceType[] = ["general_repair", "quick_service", "vehicle_delivery"];
export const DAY_MS = 24 * 3600_000;


export const isUuid = (v: unknown): v is string => typeof v === "string" && /^[0-9a-f-]{36}$/i.test(v);

export async function openBranch(branchId: string) {
  if (!isUuid(branchId)) return null;
  const { data } = await createAdminClient()
    .from("self_audit_branches")
    .select("id, active, queue_code, queue_status")
    .eq("id", branchId)
    .maybeSingle();
  return data && data.active && data.queue_code ? data : null;
}

/** The same for the screens that ask every few seconds (kept 15 seconds). */
export const openBranchKept = (branchId: string) => keepFor(`queue-branch:${branchId}`, 15_000, () => openBranch(branchId));

/** What the kiosk shows the customer to confirm: the vehicle (model when known, the VIN's last 6) and the service. */
export type AppointmentInfo = {
  date: string;
  time: string | null;
  /** Empty for an appointment booked by hand without a WIP. */
  wip: string | null;
  name: string | null;
  model: string | null;
  vinTail: string | null;
  /** From the sheet's description: Quick Service, General Repair, or both. */
  services: WipServiceType[];
  description: string | null;
};
export type AppointmentMatch = ({ status: "today" } & AppointmentInfo) | ({ status: "other_day" } & AppointmentInfo) | { status: "none" };

/** WIP as typed ("HER-30142", "030142") -> "30142". */
export const wipDigits = (v: string) => String(v ?? "").replace(/\D/g, "").replace(/^0+/, "").slice(0, 20);

type ApptRow = { id: string; wip_no: string | null; appt_date: string; appt_time: string | null; customer_name: string | null; vin: string | null; description: string | null };

/** The sheet's free-text description to a service: "q.s 60 k", "Quick" -> Quick Service; "repair", "Repair+ Quick" -> General Repair. */
function servicesOf(description: string | null): WipServiceType[] {
  const d = ` ${(description ?? "").split(" - ")[0].toLowerCase()} `;
  // "q.s 60 k", "QS", "q s", "Quick", "service", "Examination 1000K" = Quick Service; "repair" / "repier" = General Repair.
  const quick = /(^|[^a-z])q\s*\.?\s*s([^a-z]|$)|quick|service|صيانة|سريع|examination|\d+\s*k([^a-z]|$)/.test(d);
  const repair = /rep(a|ie)i?r|اصلاح|إصلاح|تصليح/.test(d);
  const out: WipServiceType[] = [];
  if (quick) out.push("quick_service");
  if (repair) out.push("general_repair");
  return out.length ? out : ["general_repair"];
}

/** "Mr. Nawaf  Talal" -> "Nawaf Talal" (the sheet's title is dropped). */
const cleanName = (n: string | null) => (n ?? "").replace(/^(mr|mrs|miss|ms|messrs|dr)\.?\s+/i, "").replace(/\s+/g, " ").trim() || null;

/** The vehicle's model from the portal's own data (Open WIPs, then warranty claims), when the VIN is there. */
export async function modelOfVin(vin: string | null): Promise<string | null> {
  if (!vin || vin.length < 11) return null;
  const admin = createAdminClient();
  const [{ data: w }, { data: c }] = await Promise.all([
    admin.from("self_audit_open_wips").select("model").eq("vin", vin).not("model", "is", null).limit(1).maybeSingle(),
    admin.from("self_audit_claims").select("vehicle_model").eq("vin", vin).not("vehicle_model", "is", null).limit(1).maybeSingle(),
  ]);
  return modelFromText(w?.model) ?? (c?.vehicle_model ? modelName(c.vehicle_model) : null);
}

/**
 * The customer's appointment at this branch (from the daily DMS appointments sheet): by mobile, or else by the WIP
 * number they typed. Today's wins; otherwise the nearest other day (last 30 days to next 60) is reported.
 */
export async function findAppointment(branchId: string, mobile: string | null, wip: string): Promise<{ match: AppointmentMatch; row: ApptRow | null }> {
  const today = saudiDate(new Date().toISOString());
  const from = saudiDate(new Date(Date.now() - 30 * DAY_MS).toISOString());
  const to = saudiDate(new Date(Date.now() + 60 * DAY_MS).toISOString());
  const admin = createAdminClient();
  const base = () => admin.from("self_audit_queue_appointments").select("id, wip_no, appt_date, appt_time, customer_name, vin, description").eq("branch_id", branchId).gte("appt_date", from).lte("appt_date", to);
  let rows: ApptRow[] = [];
  if (mobile) rows = ((await base().eq("mobile", mobile)).data ?? []) as ApptRow[];
  if (!rows.length && wip) rows = ((await base().eq("wip_no", wip)).data ?? []) as ApptRow[];
  if (!rows.length) return { match: { status: "none" }, row: null };
  const away = (d: string) => Math.abs(new Date(d).getTime() - new Date(today).getTime());
  const best = rows.find((x) => x.appt_date === today) ?? [...rows].sort((a, b) => away(a.appt_date) - away(b.appt_date))[0];
  const time = best.appt_time ? best.appt_time.slice(0, 5) : null;
  const info: AppointmentInfo = {
    date: best.appt_date,
    time,
    wip: best.wip_no,
    name: cleanName(best.customer_name),
    model: await modelOfVin(best.vin),
    vinTail: best.vin ? best.vin.slice(-6) : null,
    services: servicesOf(best.description),
    description: best.description,
  };
  return { match: { status: best.appt_date === today ? "today" : "other_day", ...info }, row: best };
}

export type JoinInput = {
  branchId: string;
  name: string;
  mobile: string;
  mode: string;
  /** One or more: Quick Service and General Repair may go together; vehicle delivery is on its own. */
  services?: string[];
  wipNumber?: string | null;
  /** "HH:MM": an appointment today that the sheet does not have (yet), as the customer says it - to be verified. */
  appointmentTime?: string | null;
  /** Anything the customer added for the advisor. */
  note?: string | null;
};

/**
 * The customer's open ticket of today in this queue (service or spare parts): the same mobile or the same appointment.
 * The earliest one, so two sent at the same moment agree on which stays.
 */
async function openTicketToday(branchId: string, parts: boolean, mobile: string, appointmentId: string | null): Promise<{ id: string; ticket_number: string | null } | null> {
  let q = createAdminClient()
    .from("self_audit_queue_tickets")
    .select("id, ticket_number")
    .eq("branch_id", branchId)
    .in("status", ["waiting", "called", "in_service"])
    .gte("created_at", startOfSaudiDay());
  q = parts ? q.eq("service_mode", "spare_parts") : q.neq("service_mode", "spare_parts");
  q = appointmentId ? q.or(`mobile.eq.${mobile},appointment_id.eq.${appointmentId}`) : q.eq("mobile", mobile);
  const { data } = await q.order("created_at", { ascending: true }).order("id", { ascending: true }).limit(1).maybeSingle();
  return data ?? null;
}

/** `addedBy`: the receptionist (or manager) who adds the customer; null when the customer joins by themselves. */
export async function createTicket(input: JoinInput, addedBy: { id: string; name: string } | null): Promise<{ id?: string; ticketNumber?: string; error?: string }> {
  const branch = await openBranch(input.branchId);
  if (!branch) return { error: "Branch not found. · الفرع غير موجود." };
  if (branch.queue_status !== "open") return { error: "The queue is not taking new customers right now. · الطابور لا يستقبل عملاء جدد حالياً." };
  const { receiving } = await branchReceiving(branch.id);
  // During the break the customer may still join (and waits until it ends); otherwise only while receiving.
  if (!canJoin(receiving)) return { error: `${receivingText(receiving, "en")} · ${receivingText(receiving, "ar")}` };
  const name = String(input.name ?? "").replace(/\s+/g, " ").trim().slice(0, 80);
  const mobile = normalizeMobile(input.mobile);
  let mode = MODES.find((m) => m === input.mode);
  if (!name || !mobile || !mode) return { error: "Enter your name, a Saudi mobile number (5X XXX XXXX) and the service. · أدخل الاسم ورقم الجوال والخدمة." };
  if (mode === "spare_parts" && !SPARE_PARTS_OPEN) return { error: "The spare parts queue is not available now - please ask at the reception. · طابور قطع الغيار غير متاح حالياً - يرجى سؤال الاستقبال." };
  const needsWip = mode === "appointment" || mode === "walk_in";
  const services = needsWip ? quickOnlyServices(WIPS.filter((w) => (input.services ?? []).includes(w)), isQuickOnly(branch.queue_code)) : [];
  if (needsWip && !services.length) return { error: "Choose what you need. · اختر الخدمة المطلوبة." };
  // The queue order uses one service: General Repair when it is there, else the one chosen.
  const wip: WipServiceType | null = services.includes("general_repair") ? "general_repair" : services[0] ?? null;
  const note = String(input.note ?? "").replace(/\s+/g, " ").trim().slice(0, 500) || null;
  // An appointment counts when the sheet has one today for this mobile / WIP. Not in the sheet at all (it is a day old): the
  // customer joins with the time they say, marked to be verified by the advisor. On another day: a walk-in.
  const manualTime = /^([01]\d|2[0-3]):[0-5]\d$/.test(input.appointmentTime ?? "") ? input.appointmentTime! : null;
  let unverified = false;
  let appointment: { id: string; at: string | null; wip: string | null } | null = null;
  const { match, row } = await findAppointment(branch.id, mobile, wipDigits(input.wipNumber ?? ""));
  if (mode === "appointment") {
    if (match.status === "today" && row)
      appointment = { id: row.id, wip: row.wip_no, at: row.appt_time ? new Date(`${row.appt_date}T${row.appt_time.slice(0, 5)}:00+03:00`).toISOString() : null };
    else if (match.status === "none" && manualTime) {
      // Without the sheet the WIP is what the advisor verifies the appointment by: mandatory, 5 digits.
      if (!/^\d{5}$/.test(String(input.wipNumber ?? "").trim())) return { error: "Enter the WIP number of your appointment (5 digits). · أدخل رقم WIP الخاص بموعدك (5 أرقام)." };
      unverified = true;
    }
    else mode = "walk_in";
  }
  // What the customer changed from the appointment sheet (the advisor sees it).
  const changes: Record<string, { from: unknown; to: unknown }> = {};
  if (match.status !== "none") {
    if (match.name && match.name.toLowerCase() !== name.toLowerCase()) changes.name = { from: match.name, to: name };
    const same = match.services.length === services.length && match.services.every((s) => services.includes(s));
    if (needsWip && !same) changes.services = { from: match.services, to: services };
  }

  // One ticket per customer: the join sent twice (a second tap, a refresh, a second phone) opens the ticket already there -
  // otherwise two advisors call the same customer.
  const parts = mode === "spare_parts";
  const open = await openTicketToday(branch.id, parts, mobile, appointment?.id ?? null);
  if (open) return { id: open.id, ticketNumber: open.ticket_number ?? "" };

  // The customer's open WIPs at the branch: served by the advisor of the newest one, when that advisor is at the branch today
  // (a manager may still assign someone else; an advisor who leaves gives the customer back to everyone).
  let openWips: JoinWip[] | null = null;
  let ownAdvisor: { id: string; name: string } | null = null;
  if (!parts) {
    try {
      const [found, team] = await Promise.all([customerOpenWips(branch.id, mobile, { wips: [appointment?.wip, input.wipNumber] }), branchTeam(branch.id, "service")]);
      if (found.length) {
        openWips = found.slice(0, 5).map((w) => {
          const m = advisorOf(w.advisor, team);
          return { wip: w.wip, advisor: m?.name ?? w.advisor, advisor_id: m?.id ?? null };
        });
        const m = advisorOf(found[0].advisor, team);
        if (m && (m.presence.status === "available" || m.presence.status === "break")) ownAdvisor = { id: m.id, name: m.name };
      }
    } catch {
      // The customer joins without it.
    }
  }

  const { data, error } = await createAdminClient()
    .from("self_audit_queue_tickets")
    .insert({
      branch_id: branch.id,
      customer_name: name,
      mobile,
      service_mode: mode,
      wip_service_type: wip,
      services: services.length ? services : null,
      customer_note: note,
      customer_changes: Object.keys(changes).length ? changes : null,
      wip_number: appointment?.wip || (appointment || unverified ? wipDigits(input.wipNumber ?? "") || null : null),
      appointment_id: appointment?.id ?? null,
      appointment_at: appointment?.at ?? (unverified ? new Date(`${saudiDate(new Date().toISOString())}T${manualTime}:00+03:00`).toISOString() : null),
      ...(unverified ? { appointment_unverified: true } : {}),
      ...(openWips ? { open_wips: openWips } : {}),
      ...(ownAdvisor ? { preassigned_advisor_id: ownAdvisor.id, preassigned_advisor_name: ownAdvisor.name } : {}),
      status: "waiting",
      ...(addedBy ? { added_by: addedBy.id, added_by_name: addedBy.name } : {}),
    })
    .select("id, ticket_number")
    .single();
  if (error || !data) return { error: "Something went wrong. Please try again. · حدث خطأ، حاول مرة أخرى." };
  // Two joins at the very same moment both passed the check above: the earlier ticket stays, this one is cancelled.
  const first = await openTicketToday(branch.id, parts, mobile, appointment?.id ?? null);
  if (first && first.id !== data.id) {
    const { data: gone } = await createAdminClient()
      .from("self_audit_queue_tickets")
      .update({ status: "cancelled", closed_at: new Date().toISOString() })
      .eq("id", data.id)
      .eq("status", "waiting")
      .select("id");
    if (gone?.length) return { id: first.id, ticketNumber: first.ticket_number ?? "" };
  }
  return { id: data.id, ticketNumber: data.ticket_number ?? "" };
}
