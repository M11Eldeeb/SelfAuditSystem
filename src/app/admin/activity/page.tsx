import { redirect } from "next/navigation";
import { requireRole } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { ONLINE_MS, visitStats } from "@/lib/visits/server";
import { pageLabel } from "@/lib/visits/pages";
import { ROLE_OPTIONS } from "../branches/roles";
import { ActivityView, type ActivityUser } from "./activity-view";

export const metadata = { title: "User activity" };
export const dynamic = "force-dynamic";

const PERIODS = [1, 7, 30, 90];
const ksaDay = (ms: number) => new Date(ms + 3 * 3_600_000).toISOString().slice(0, 10);
const roleName = (r: string) => (ROLE_OPTIONS.find((o) => o.value === r)?.label ?? r).replace(/ \(.*\)$/, "");

function stateOf(at: number | null, now: number): ActivityUser["state"] {
  if (at === null) return "never";
  if (now - at < ONLINE_MS) return "online";
  if (ksaDay(at) === ksaDay(now)) return "today";
  return now - at < 7 * 86_400_000 ? "week" : "away";
}

/** Warranty officers only: who visits the portal, when, and which pages. */
export default async function ActivityPage({ searchParams }: { searchParams: Promise<{ days?: string }> }) {
  const officer = await requireRole("officer");
  if (officer.viewOnly) redirect("/admin/home");
  const asked = Number((await searchParams).days);
  const days = PERIODS.includes(asked) ? asked : 7;
  const admin = createAdminClient();
  const [stats, { data: users }, { data: branches }] = await Promise.all([
    visitStats(days),
    admin.from("self_audit_users").select("id, email, full_name, role, branch_id").order("email").limit(1000),
    admin.from("self_audit_branches").select("id, name"),
  ]);
  if (!stats) return <p className="rounded-xl bg-red-50 p-4 text-sm text-red-700 ring-1 ring-red-200">The activity figures could not be loaded. Try again.</p>;

  // eslint-disable-next-line react-hooks/purity -- drawn on the server for each request
  const now = Date.now();
  const branchName = new Map((branches ?? []).map((b) => [b.id, b.name]));
  const last = new Map(stats.last.map((l) => [l.user_id, l]));
  const sums = new Map(stats.users.map((u) => [u.user_id, u]));
  // The same page of several areas (/admin/open-wips, /audit/open-wips) is one line.
  const pagesOf = new Map<string, Map<string, number>>();
  const totals = new Map<string, { visits: number; users: Set<string> }>();
  for (const p of stats.pages) {
    if (!p.visits) continue;
    const label = pageLabel(p.page);
    const mine = pagesOf.get(p.user_id) ?? new Map<string, number>();
    mine.set(label, (mine.get(label) ?? 0) + p.visits);
    pagesOf.set(p.user_id, mine);
    const t = totals.get(label) ?? { visits: 0, users: new Set<string>() };
    t.visits += p.visits;
    t.users.add(p.user_id);
    totals.set(label, t);
  }

  const rows: ActivityUser[] = (users ?? []).map((u) => {
    const l = last.get(u.id);
    return {
      id: u.id,
      name: u.full_name ?? u.email,
      email: u.email,
      role: roleName(u.role),
      branch: u.branch_id ? (branchName.get(u.branch_id) ?? "") : "",
      lastAt: l?.last_at ?? null,
      lastPage: l ? pageLabel(l.page) : null,
      state: stateOf(l ? Date.parse(l.last_at) : null, now),
      visits: sums.get(u.id)?.visits ?? 0,
      days: sums.get(u.id)?.days ?? 0,
      pages: [...(pagesOf.get(u.id) ?? [])].map(([label, visits]) => ({ label, visits })).sort((a, b) => b.visits - a.visits),
    };
  });
  rows.sort((a, b) => (b.lastAt ?? "").localeCompare(a.lastAt ?? "") || a.name.localeCompare(b.name));
  const top = [...totals].map(([label, t]) => ({ label, visits: t.visits, users: t.users.size })).sort((a, b) => b.visits - a.visits);

  return <ActivityView users={rows} pages={top} days={days} periods={PERIODS} since={stats.since} />;
}
