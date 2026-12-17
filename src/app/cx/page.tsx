import Link from "next/link";
import { requireRole } from "@/lib/auth";
import { listCases } from "@/lib/cx/server";
import { CX_STATUS_LABEL, fmtWhen } from "@/lib/cx/constants";
import { DueBadge } from "@/components/cx/due-badge";

export const dynamic = "force-dynamic";

const TABS = [
  { key: "open", label: "Open" },
  { key: "with_advisor", label: "With advisor" },
  { key: "submitted", label: "To review" },
  { key: "closed", label: "Closed" },
  { key: "all", label: "All" },
];

export default async function CxListPage({ searchParams }: { searchParams: Promise<{ s?: string; q?: string }> }) {
  const user = await requireRole("complaints_team");
  const sp = await searchParams;
  const tab = TABS.some((t) => t.key === sp.s) ? sp.s! : "open";
  const { rows: all, error } = await listCases(user, { status: tab === "open" ? "all" : tab, q: sp.q });
  const rows = tab === "open" ? all.filter((r) => r.status !== "closed") : all;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold tracking-tight text-neutral-900">Customer complaints</h1>
        <Link href="/cx/new" className="rounded-xl bg-[#c4121a] px-4 py-2 text-sm font-bold text-white hover:bg-[#a50f16]">
          + New complaint
        </Link>
      </div>
      <form className="flex flex-wrap items-center gap-2">
        <input type="hidden" name="s" value={tab} />
        <input name="q" defaultValue={sp.q ?? ""} placeholder="Complaint no., ticket, VIN, plate, advisor" className="w-full max-w-sm rounded-lg border border-neutral-300 bg-white px-3 py-2 text-sm" />
        <button className="rounded-lg bg-white px-3 py-2 text-sm font-semibold ring-1 ring-neutral-300 hover:bg-neutral-50">Search</button>
      </form>
      <div className="flex flex-wrap gap-1.5">
        {TABS.map((t) => (
          <Link key={t.key} href={`/cx?s=${t.key}${sp.q ? `&q=${encodeURIComponent(sp.q)}` : ""}`} className={`rounded-full px-3 py-1.5 text-sm font-semibold ${t.key === tab ? "bg-neutral-900 text-white" : "bg-white text-neutral-700 ring-1 ring-neutral-300 hover:bg-neutral-50"}`}>
            {t.label}
          </Link>
        ))}
      </div>
      {error && <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900 ring-1 ring-amber-200">{error}</p>}
      {!error && rows.length === 0 && <p className="rounded-xl bg-white p-6 text-center text-sm text-neutral-500 ring-1 ring-black/[0.06]">No complaints here.</p>}
      <div className="space-y-2">
        {rows.map((r) => (
          <Link key={r.id} href={`/cx/${r.id}`} className="block rounded-xl bg-white p-4 ring-1 ring-black/[0.06] transition hover:ring-neutral-300">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="font-semibold text-neutral-900">
                {r.case_no}
                {r.ticket_no && <span className="ms-2 text-sm font-normal text-neutral-500">#{r.ticket_no}</span>}
              </div>
              <DueBadge dueAt={r.due_at} doneAt={r.closed_at} />
            </div>
            {r.title && (
              <div dir="auto" className="mt-1 truncate text-sm text-neutral-700">
                {r.title}
              </div>
            )}
            <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-neutral-500">
              <span className={r.status === "submitted" ? "font-bold text-[#c4121a]" : ""}>{CX_STATUS_LABEL[r.status]}</span>
              {r.returned_count > 0 && <span>Returned {r.returned_count}×</span>}
              <span>{r.branchName ?? "-"}</span>
              <span>{r.advisorName ?? r.advisor_text ?? "-"}</span>
              {r.plate && <span>{r.plate}</span>}
              <span>{r.files} file{r.files === 1 ? "" : "s"}</span>
              <span>Opened {fmtWhen(r.created_at)}</span>
            </div>
          </Link>
        ))}
      </div>
    </div>
  );
}
