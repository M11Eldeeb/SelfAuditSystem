import { redirect } from "next/navigation";
import { requireRole } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { canBeViewed } from "@/lib/view-as";
import { recentViews } from "@/lib/view-as-session";
import { ROLE_OPTIONS } from "../branches/roles";
import { ViewAsList, type ViewPerson } from "./view-as-list";

export const metadata = { title: "View as" };
export const dynamic = "force-dynamic";

const roleName = (r: string) => (ROLE_OPTIONS.find((o) => o.value === r)?.label ?? r).replace(/ \(.*\)$/, "");
const QUEUE: Record<string, string> = { advisor: "Queue: service advisor", parts_advisor: "Queue: spare parts advisor", manager: "Queue: reception manager", receptionist: "Queue: receptionist" };
const stamp = (iso: string) => new Date(iso).toLocaleString("en-GB", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Riyadh" });

/** Warranty officers only: look at the portal as another account. */
export default async function ViewAsPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const officer = await requireRole("officer");
  if (officer.viewOnly) redirect("/admin/home");
  const admin = createAdminClient();
  const [{ data: users }, { data: branches }, log, { error }] = await Promise.all([
    admin.from("self_audit_users").select("id, full_name, email, role, branch_id, queue_role").order("full_name"),
    admin.from("self_audit_branches").select("id, name"),
    recentViews(),
    searchParams,
  ]);
  const branchName = new Map((branches ?? []).map((b) => [b.id, b.name]));
  const order = ROLE_OPTIONS.map((o) => o.value as string);
  const people: ViewPerson[] = (users ?? [])
    .filter(canBeViewed)
    .map((u) => ({
      id: u.id,
      name: u.full_name || u.email,
      branch: u.branch_id ? (branchName.get(u.branch_id) ?? "") : "",
      // Queue-only accounts are told apart by what they do in the queue.
      role: u.role === "queue_user" ? (QUEUE[u.queue_role ?? ""] ?? "Queue") : roleName(u.role),
      rank: u.role === "queue_user" ? 100 : order.indexOf(u.role),
    }))
    .sort((a, b) => a.rank - b.rank || a.role.localeCompare(b.role) || a.branch.localeCompare(b.branch) || a.name.localeCompare(b.name));
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-neutral-900">View as</h1>
        <p className="mt-1 text-sm text-neutral-500">See the portal as another role: choose the role, then a person. You see what that person sees, for up to an hour, and nothing can be changed. Every time is listed below.</p>
      </div>
      {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error.slice(0, 200)}</p>}
      <ViewAsList people={people} />
      {log.length > 0 && (
        <section className="rounded-xl border border-neutral-200/70 bg-white p-4 shadow-sm">
          <h2 className="mb-2 text-sm font-semibold text-neutral-900">Last views</h2>
          <ul className="divide-y divide-neutral-100 text-sm">
            {log.map((l) => (
              <li key={l.id} className="flex flex-wrap justify-between gap-x-4 py-2">
                <span className="text-neutral-700">
                  <b>{l.officer_name}</b> viewed as <b>{l.target_name}</b> <span className="text-neutral-500">({roleName(l.target_role)})</span>
                </span>
                <span className="text-neutral-500">
                  {stamp(l.started_at)}
                  {l.ended_at && ` - ${stamp(l.ended_at)}`}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
