import { requireRole } from "@/lib/auth";
import { pageAccessTable } from "@/lib/page-access-server";
import type { PageLevel } from "@/lib/page-access";
import { PageAccessEditor } from "./page-access-editor";

/** Warranty officers: per role, which pages it sees and whether it may change things there. */
export default async function PageAccessPage() {
  const user = await requireRole("officer");
  const { data, error } = await pageAccessTable().select("role, page, level");
  const rules: Record<string, Record<string, PageLevel>> = {};
  for (const r of (data ?? []) as { role: string; page: string; level: PageLevel }[]) rules[r.role] = { ...(rules[r.role] ?? {}), [r.page]: r.level };
  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-bold tracking-tight text-neutral-900">Page access</h1>
        <p className="text-sm text-neutral-500">Choose a role, then for each of its pages: hidden, view only, or view &amp; edit. Warranty officers always have every page. Home and Feedback stay open to everyone.</p>
      </div>
      {error && <p className="rounded-xl bg-amber-50 p-4 text-sm text-amber-900 ring-1 ring-amber-200">This needs migration 0223 first.</p>}
      <PageAccessEditor initial={rules} canSave={!user.viewOnly && !user.managerKind} />
    </div>
  );
}
