import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";

// Untyped handle: the table and its functions (migration 0204) are not in the generated types.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const db = () => createAdminClient() as any;

/** Seen within this time = online (an open page reports every 4 minutes while it is on screen). */
export const ONLINE_MS = 6 * 60_000;
const KEEP_DAYS = 180;

export type VisitStats = {
  since: string | null;
  last: { user_id: string; last_at: string; page: string }[];
  users: { user_id: string; visits: number; days: number }[];
  pages: { user_id: string; page: string; visits: number }[];
};

export async function recordVisit(userId: string, page: string, open: boolean): Promise<void> {
  const { error } = await db().rpc("self_audit_record_visit", { p_user: userId, p_page: page, p_open: open });
  if (error) console.error("[visits]", error.message);
}

/** How many accounts are online now; null when it could not be read. */
export async function onlineCount(): Promise<number | null> {
  const { data, error } = await db().from("self_audit_page_visits").select("user_id").gte("last_at", new Date(Date.now() - ONLINE_MS).toISOString()).limit(1000);
  return error ? null : new Set((data as { user_id: string }[]).map((r) => r.user_id)).size;
}

/** The figures of the last `days` days (1 = today); null when they could not be read. */
export async function visitStats(days: number): Promise<VisitStats | null> {
  const { data, error } = await db().rpc("self_audit_visit_stats", { p_days: days });
  if (error) console.error("[visits]", error.message);
  return error ? null : (data as VisitStats);
}

/** Old rows go (daily housekeeping). */
export async function cleanupVisits(): Promise<{ deleted: number }> {
  const before = new Date(Date.now() - KEEP_DAYS * 86_400_000).toISOString().slice(0, 10);
  const { count, error } = await db().from("self_audit_page_visits").delete({ count: "exact" }).lt("day", before);
  if (error) throw new Error(error.message);
  return { deleted: count ?? 0 };
}
