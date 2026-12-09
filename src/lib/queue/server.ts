import "server-only";
import { redirect } from "next/navigation";
import webpush from "web-push";
import { getCurrentUser, homePathFor, type CurrentUser } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { refuseWhileViewing } from "@/lib/view-as";
import { DEFAULT_SETTINGS, fullOrder, type QueueSettings } from "@/lib/queue/core";
import { keepFor } from "@/lib/queue/short-cache";
import { cleanSchedule, receivingNow, saudiNow, type Override } from "@/lib/queue/hours";
import { guessSpokenName } from "@/lib/queue/spoken-name";

/**
 * Who may do what in the customer queue.
 * - role "advisor": calls service customers of his branch; "parts_advisor": spare parts customers of his branch;
 *   "manager": runs his branch's queue (both lists, assigning, settings, TV). A manager without a branch (head office),
 *   a warranty officer, a national manager or a manager account: every branch, as a manager.
 *   "receptionist": adds customers to his branch's queue (reception screen), calls no one.
 * - `admin`: the warranty officers - queue admin (branch codes, who has queue access, the account import, the team list).
 */
export type QueueAccess = {
  user: CurrentUser;
  role: "advisor" | "parts_advisor" | "manager" | "receptionist";
  allBranches: boolean;
  branchId: string | null;
  admin: boolean;
};

/** The person's part in the queue: set on the account, or else from the portal role (service advisor, service manager). */
export function effectiveQueueRole(u: { role: string; queue_role: QueueAccess["role"] | null }): QueueAccess["role"] | null {
  if (u.queue_role) return u.queue_role;
  if (u.role === "service_advisor") return "advisor";
  if (u.role === "service_manager") return "manager";
  return null;
}

export async function getQueueAccess(): Promise<QueueAccess | null> {
  const user = await getCurrentUser();
  if (!user || user.must_change_password) return null;
  const hq = user.role === "officer" || user.role === "national_manager" || user.role === "manager";
  if (hq) return { user, role: "manager", allBranches: true, branchId: user.branch_id, admin: user.role === "officer" };
  const role = effectiveQueueRole(user);
  if (!role) return null;
  const allBranches = role === "manager" && !user.branch_id;
  return { user, role, allBranches, branchId: user.branch_id, admin: false };
}

/**
 * For the queue pages: the person's access, or sent where they belong - the sign-in page, the first-password page (a
 * new account), or their own home when they have no queue access. Never back to /queue (that would loop).
 */
export async function requireQueueAccess(): Promise<QueueAccess> {
  const a = await getQueueAccess();
  if (a) return a;
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (user.must_change_password) redirect("/account/password?first=1");
  const home = homePathFor(user.role);
  redirect(home.startsWith("/queue") ? "/account/password" : home);
}

export type QueueBranch = { id: string; name: string; name_ar: string | null; queue_code: string; queue_status: "open" | "paused" | "closed" };

export async function queueBranches(): Promise<QueueBranch[]> {
  const { data } = await createAdminClient()
    .from("self_audit_branches")
    .select("id, name, name_ar, queue_code, queue_status")
    .eq("active", true)
    .not("queue_code", "is", null)
    .order("name");
  return (data ?? []) as QueueBranch[];
}

export async function branchByCode(code: string): Promise<QueueBranch | null> {
  const clean = String(code ?? "").trim().toUpperCase();
  if (!clean) return null;
  const { data } = await createAdminClient()
    .from("self_audit_branches")
    .select("id, name, name_ar, queue_code, queue_status, active")
    .ilike("queue_code", clean.replace(/[%_]/g, ""))
    .maybeSingle();
  return data && data.active && data.queue_code ? (data as QueueBranch) : null;
}

/** May this person work in this branch's queue? */
export const canUseBranch = (a: QueueAccess, branchId: string) => a.allBranches || a.branchId === branchId;

export const settingsKey = (branchId: string) => `queue-settings:${branchId}`;
/** The branch's queue settings row (kept 10 seconds). Throws when it cannot be read. */
const settingsRow = (branchId: string) =>
  keepFor(settingsKey(branchId), 10_000, async () => {
    const { data, error } = await createAdminClient().from("self_audit_queue_settings").select("*").eq("branch_id", branchId).maybeSingle();
    if (error) throw new Error(error.message);
    return data;
  });

/** The branch's working hours and the reception manager's switch, and whether new customers are taken now. */
export async function branchReceiving(branchId: string) {
  const data = await settingsRow(branchId).catch(() => null);
  const schedule = cleanSchedule(data?.schedule);
  const override = (data?.receiving_override ?? null) as Override;
  const overrideDate = data?.override_date ?? null;
  return { schedule, override: override && overrideDate === saudiNow().date ? override : null, receiving: receivingNow(schedule, override, overrideDate) };
}

export async function branchSettings(branchId: string): Promise<QueueSettings> {
  const data = await settingsRow(branchId).catch(() => null);
  if (!data) return DEFAULT_SETTINGS;
  return { priority_order: fullOrder(data.priority_order), fairness_enabled: data.fairness_enabled, fairness_override_minutes: data.fairness_override_minutes };
}

// ---------- the call: ticket number only, or with the advisor's name (migration 0224) ----------

export const spokenKey = (branchId: string) => `queue-spoken:${branchId}`;

/** Does the call say the advisor's name in this branch (the reception manager's choice; on until set)? */
export async function branchSaysName(branchId: string): Promise<boolean> {
  const data = (await settingsRow(branchId).catch(() => null)) as { announce_advisor?: boolean | null } | null;
  return data?.announce_advisor !== false;
}

/** The branch's people and the Arabic name the call says for each (set by the manager, else guessed). Kept 30 seconds. */
export async function spokenNames(branchId: string): Promise<Map<string, string>> {
  const rows = await keepFor(spokenKey(branchId), 30_000, async () => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const admin = createAdminClient() as any;
    const first = await admin.from("self_audit_users").select("id, full_name, queue_spoken_name").eq("branch_id", branchId);
    const data = first.error ? (await admin.from("self_audit_users").select("id, full_name").eq("branch_id", branchId)).data : first.data; // before 0224
    return (data ?? []) as { id: string; full_name: string | null; queue_spoken_name?: string | null }[];
  }).catch(() => []);
  return new Map(rows.map((r) => [r.id, r.queue_spoken_name?.trim() || guessSpokenName(r.full_name)]));
}

export type CallPerson = { id: string; name: string; spoken: string; guess: string };

/** Queue > Settings: the branch's choice and its advisors / managers with the Arabic name the call says. */
export async function callSettings(branchId: string): Promise<{ sayName: boolean; people: CallPerson[]; ready: boolean }> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const admin = createAdminClient() as any;
  let ready = true;
  const first = await admin.from("self_audit_users").select("id, full_name, email, role, queue_role, queue_spoken_name").eq("branch_id", branchId);
  let data = first.data;
  if (first.error) {
    ready = false; // before migration 0224
    data = (await admin.from("self_audit_users").select("id, full_name, email, role, queue_role").eq("branch_id", branchId)).data;
  }
  const people = ((data ?? []) as { id: string; full_name: string | null; email: string; role: string; queue_role: QueueAccess["role"] | null; queue_spoken_name?: string | null }[])
    .filter((u) => {
      const q = effectiveQueueRole(u);
      return q === "advisor" || q === "manager";
    })
    .map((u) => ({ id: u.id, name: u.full_name || u.email, spoken: u.queue_spoken_name?.trim() ?? "", guess: guessSpokenName(u.full_name) }))
    .sort((a, b) => a.name.localeCompare(b.name));
  return { sayName: await branchSaysName(branchId), people, ready };
}

/** What the TV / the customer's phone says for a call: the advisor's name in Arabic, or null (ticket number only). */
export async function spokenAdvisor(branchId: string, advisorId: string | null, advisorName: string | null, sayName?: boolean): Promise<string | null> {
  if (!advisorName || !(sayName ?? (await branchSaysName(branchId)))) return null;
  return (advisorId && (await spokenNames(branchId)).get(advisorId)) || guessSpokenName(advisorName) || null;
}

// ---------- the customer's "your turn" alert (browser push) ----------

export const vapidPublicKey = () => process.env.VAPID_PUBLIC_KEY ?? "";

let vapidReady: boolean | null = null;
function vapid(): boolean {
  if (vapidReady != null) return vapidReady;
  const pub = process.env.VAPID_PUBLIC_KEY;
  const priv = process.env.VAPID_PRIVATE_KEY;
  if (!pub || !priv) return (vapidReady = false);
  webpush.setVapidDetails(process.env.VAPID_SUBJECT || "mailto:warranty@jiadmotors.com", pub, priv);
  return (vapidReady = true);
}

/** Sends "It's your turn" to every phone that asked for alerts on this ticket. Never throws. */
export async function pushTurnAlert(ticketId: string): Promise<void> {
  try {
    if (!vapid()) return;
    await refuseWhileViewing();
    const admin = createAdminClient();
    const [{ data: tk }, { data: subs }] = await Promise.all([
      admin.from("self_audit_queue_tickets").select("ticket_number, advisor_name").eq("id", ticketId).maybeSingle(),
      admin.from("self_audit_queue_push").select("id, endpoint, p256dh, auth").eq("ticket_id", ticketId),
    ]);
    if (!tk || !subs?.length) return;
    const payload = JSON.stringify({
      title: "It's your turn! · حان دورك!",
      body: `Ticket number ${tk.ticket_number ?? ""} · التذكرة رقم ${tk.ticket_number ?? ""}${tk.advisor_name ? ` - ${tk.advisor_name}` : ""}`,
      url: `/q/t/${ticketId}`,
      tag: `queue-${ticketId}`,
    });
    await Promise.all(
      subs.map(async (s) => {
        try {
          await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, payload, { TTL: 600, urgency: "high" });
        } catch (e) {
          const code = (e as { statusCode?: number }).statusCode;
          if (code === 404 || code === 410) await admin.from("self_audit_queue_push").delete().eq("id", s.id);
        }
      })
    );
  } catch {
    // an alert that could not be sent never blocks calling the customer
  }
}
