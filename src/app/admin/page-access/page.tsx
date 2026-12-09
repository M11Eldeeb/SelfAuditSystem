import { requireRole } from "@/lib/auth";
import { USER_KEY, pageAccessTable } from "@/lib/page-access-server";
import { createAdminClient } from "@/lib/supabase/admin";
import type { PageLevel } from "@/lib/page-access";
import { PageAccessEditor } from "./page-access-editor";
import { UserExceptions, type AccessUser } from "./user-exceptions";

/** Warranty officers: per role, which pages it sees and whether it may change things there. */
export default async function PageAccessPage() {
  const user = await requireRole("officer");
  const [{ data, error }, { data: people }, { data: branches }] = await Promise.all([
    pageAccessTable().select("role, page, level"),
    createAdminClient().from("self_audit_users").select("id, full_name, email, role, branch_id").neq("role", "officer").order("full_name"),
    createAdminClient().from("self_audit_branches").select("id, name"),
  ]);
  // The roles' rules, and each person's exceptions (kept as the "role" user:<id>).
  const rules: Record<string, Record<string, PageLevel>> = {};
  const personal: Record<string, Record<string, PageLevel>> = {};
  for (const r of (data ?? []) as { role: string; page: string; level: PageLevel }[]) {
    const into = r.role.startsWith(USER_KEY) ? personal : rules;
    const key = r.role.startsWith(USER_KEY) ? r.role.slice(USER_KEY.length) : r.role;
    into[key] = { ...(into[key] ?? {}), [r.page]: r.level };
  }
  const branchName = new Map((branches ?? []).map((b) => [b.id, b.name]));
  const users: AccessUser[] = (people ?? []).map((u) => ({ id: u.id, name: u.full_name || u.email, email: u.email, role: u.role, branch: u.branch_id ? (branchName.get(u.branch_id) ?? null) : null }));
  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-bold tracking-tight text-neutral-900">Page access</h1>
        <p className="text-sm text-neutral-500">Choose a role, then for each of its pages: hidden, view only, or view &amp; edit. Warranty officers always have every page. Home and Feedback stay open to everyone.</p>
      </div>
      {error && <p className="rounded-xl bg-amber-50 p-4 text-sm text-amber-900 ring-1 ring-amber-200">This needs migration 0223 first.</p>}
      <PageAccessEditor initial={rules} canSave={!user.viewOnly && !user.managerKind} />
      <UserExceptions users={users} roleRules={rules} initial={personal} canSave={!user.viewOnly && !user.managerKind} />
    </div>
  );
}
