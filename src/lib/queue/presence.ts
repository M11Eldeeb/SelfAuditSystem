// Customer queue: is an advisor at the desk now. Shared by the browser and the server.

import { receivingNow, saudiNow, type Override, type Schedule } from "./hours";

/** "none" = has not said "I have arrived" today. */
export type PresenceStatus = "available" | "break" | "off" | "none";
export type PresenceRow = { user_id: string; status: "available" | "break" | "off"; at: string; quick_credit: number; set_by: string | null; set_by_name: string | null };

export type Presence = {
  status: PresenceStatus;
  /** Since when (the branch's break: since it started). */
  since: string | null;
  /** On the branch's own break (by the working hours), not a break of their own. */
  branchBreak: boolean;
  /** The branch's break is over: the advisor is asked whether they are back. */
  breakOver: boolean;
  quickCredit: number;
  /** The manager who set it (null = the advisor). */
  by: string | null;
};

export const PRESENCE_LABEL: Record<PresenceStatus, string> = { available: "Available", break: "On break", off: "Off", none: "Not arrived" };

/**
 * The status now, from the advisor's latest row of today. The branch's break counts by itself: someone available before it
 * started is on break until they say they are back (not when receiving is switched to "open" for today).
 */
export function presenceNow(row: PresenceRow | null | undefined, schedule: Schedule, override: Override, overrideDate: string | null, now = new Date()): Presence {
  if (!row) return { status: "none", since: null, branchBreak: false, breakOver: false, quickCredit: 0, by: null };
  const base: Presence = { status: row.status, since: row.at, branchBreak: false, breakOver: false, quickCredit: row.quick_credit, by: row.set_by && row.set_by !== row.user_id ? row.set_by_name : null };
  if (row.status !== "available") return base;
  const n = saudiNow(now);
  const today = schedule[n.day];
  const r = receivingNow(schedule, override, overrideDate, now);
  if (!today.open || !today.breakStart || !today.breakEnd || r.why === "manual") return base;
  const start = new Date(`${n.date}T${today.breakStart}:00+03:00`);
  if (now < start || new Date(row.at) >= start) return base;
  return { ...base, status: "break", since: start.toISOString(), branchBreak: true, breakOver: n.time >= today.breakEnd };
}

/**
 * The Quick Service count the sharing uses, for the advisors who are available now. Someone off, on a break or not arrived
 * is left out, so the others never wait for them - and, as always, someone who has had none yet.
 */
export function fairCounts(available: { id: string; credit: number }[], served: Record<string, number>): Record<string, number> {
  return Object.fromEntries(available.map((a) => [a.id, (served[a.id] ?? 0) + a.credit] as const).filter(([, n]) => n > 0));
}

/** The credit of someone who becomes available: never behind the one with the fewest at the desk now. */
export function arrivalCredit(own: number, credit: number, others: Record<string, number>): number {
  const counts = Object.values(others);
  return counts.length ? Math.max(credit, Math.min(...counts) - own, 0) : credit;
}
