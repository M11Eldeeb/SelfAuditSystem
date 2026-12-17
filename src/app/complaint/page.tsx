import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentUser, homePathFor } from "@/lib/auth";
import { NavBar } from "@/components/nav-bar";
import { portalNavFor } from "@/lib/portal-nav";
import { listCases } from "@/lib/cx/server";
import { CX_STATUS_LABEL, fmtWhen } from "@/lib/cx/constants";
import { DueBadge } from "@/components/cx/due-badge";

export const dynamic = "force-dynamic";

/** The complaints sent to this service advisor (the e-mails link to each one). */
export default async function MyComplaintsPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login?next=/complaint");
  if (user.role === "complaints_team") redirect("/cx");
  const { rows } = await listCases(user);
  const nav = await portalNavFor(user);
  return (
    <div className="app-shell-bg flex min-h-screen flex-col">
      <NavBar user={user} links={nav?.links ?? [{ href: homePathFor(user.role), label: "Home" }]} notifications={nav?.notifications} kpis={nav?.kpis} roleDetail={nav?.roleDetail} />
      <main className="mx-auto w-full max-w-4xl flex-1 space-y-3 px-4 py-6">
        <h1 className="text-2xl font-bold tracking-tight text-neutral-900">Customer complaints sent to me</h1>
        {rows.length === 0 && <p className="rounded-xl bg-white p-6 text-center text-sm text-neutral-500 ring-1 ring-black/[0.06]">No complaints.</p>}
        {rows.map((r) => (
          <Link key={r.id} href={`/complaint/${r.id}`} className="block rounded-xl bg-white p-4 ring-1 ring-black/[0.06] hover:ring-neutral-300">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-semibold">{r.case_no}</span>
              <DueBadge dueAt={r.due_at} doneAt={r.closed_at} />
            </div>
            <div className="mt-1 text-xs text-neutral-500">
              {CX_STATUS_LABEL[r.status]} · {r.plate ?? "-"} · {fmtWhen(r.created_at)}
            </div>
          </Link>
        ))}
      </main>
    </div>
  );
}
