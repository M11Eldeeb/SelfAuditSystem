"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { Fragment, useEffect, useState } from "react";

export type ActivityUser = {
  id: string;
  name: string;
  email: string;
  role: string;
  branch: string;
  lastAt: string | null;
  lastPage: string | null;
  state: "online" | "today" | "week" | "away" | "never";
  visits: number;
  days: number;
  pages: { label: string; visits: number }[];
};

const STATES: Record<ActivityUser["state"], { label: string; dot: string }> = {
  online: { label: "Online now", dot: "bg-emerald-500" },
  today: { label: "Earlier today", dot: "bg-sky-500" },
  week: { label: "Last 7 days", dot: "bg-amber-500" },
  away: { label: "Over 7 days ago", dot: "bg-red-500" },
  never: { label: "No visit yet", dot: "bg-neutral-300" },
};
const stamp = (iso: string) => new Date(iso).toLocaleString("en-GB", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Riyadh" });
const periodLabel = (d: number) => (d === 1 ? "Today" : `${d} days`);
const field = "rounded-xl border border-neutral-300 bg-white px-3 py-2.5 text-sm shadow-sm focus:border-brand focus:outline-none";

export function ActivityView({
  users,
  pages,
  days,
  periods,
  since,
}: {
  users: ActivityUser[];
  pages: { label: string; visits: number; users: number }[];
  days: number;
  periods: number[];
  since: string | null;
}) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [state, setState] = useState("");
  const [role, setRole] = useState("");
  const [branch, setBranch] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  const [allPages, setAllPages] = useState(false);

  // Kept fresh while it is on screen.
  useEffect(() => {
    const t = setInterval(() => {
      if (document.visibilityState === "visible") router.refresh();
    }, 60_000);
    return () => clearInterval(t);
  }, [router]);

  const q = query.trim().toLowerCase();
  const shown = users.filter(
    (u) => (!state || u.state === state) && (!role || u.role === role) && (!branch || u.branch === branch) && (!q || `${u.name} ${u.email}`.toLowerCase().includes(q)),
  );
  const count = (s: ActivityUser["state"]) => users.filter((u) => u.state === s).length;
  const options = (key: "role" | "branch") => [...new Set(users.map((u) => u[key]).filter(Boolean))].sort();
  const most = pages[0]?.visits ?? 1;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-neutral-900">User activity</h1>
          <p className="mt-1 text-sm text-neutral-500">{since ? `Recorded since ${stamp(since)}. ` : "Nothing recorded yet. "}Only warranty officers see this page.</p>
        </div>
        <div className="flex gap-1 rounded-xl bg-neutral-900/[0.05] p-1">
          {periods.map((d) => (
            <Link
              key={d}
              href={`/admin/activity?days=${d}`}
              scroll={false}
              aria-current={d === days ? "page" : undefined}
              className={`rounded-lg px-3 py-1.5 text-sm font-semibold ${d === days ? "bg-white text-neutral-900 shadow-sm" : "text-neutral-600 hover:text-neutral-900"}`}
            >
              {periodLabel(d)}
            </Link>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
        {(Object.keys(STATES) as ActivityUser["state"][]).map((s) => (
          <button
            key={s}
            type="button"
            aria-pressed={state === s}
            onClick={() => setState(state === s ? "" : s)}
            className={`rounded-2xl bg-white p-4 text-left shadow-sm ${state === s ? "ring-2 ring-brand" : "ring-1 ring-neutral-200/70 hover:ring-neutral-300"}`}
          >
            <span className="flex items-center gap-2 text-xs font-medium text-neutral-500">
              <span className={`h-2 w-2 shrink-0 rounded-full ${STATES[s].dot}`} aria-hidden="true" />
              {STATES[s].label}
            </span>
            <span className="mt-1 block text-2xl font-bold text-neutral-900 tabular-nums">{count(s)}</span>
          </button>
        ))}
      </div>

      <div className="flex flex-wrap gap-2">
        <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search name or e-mail" aria-label="Search users" className={`min-w-0 flex-1 ${field}`} />
        <select value={role} onChange={(e) => setRole(e.target.value)} aria-label="Role" className={field}>
          <option value="">All roles</option>
          {options("role").map((o) => (
            <option key={o}>{o}</option>
          ))}
        </select>
        <select value={branch} onChange={(e) => setBranch(e.target.value)} aria-label="Branch" className={field}>
          <option value="">All branches</option>
          {options("branch").map((o) => (
            <option key={o}>{o}</option>
          ))}
        </select>
      </div>

      <div className="overflow-x-auto rounded-xl border border-neutral-200/70 bg-white shadow-sm">
        <table className="w-full text-sm">
          <thead className="border-b border-neutral-200 bg-neutral-50 text-left text-xs font-semibold tracking-wide text-neutral-500 uppercase">
            <tr>
              <th className="px-4 py-2">User</th>
              <th className="px-4 py-2">Role / branch</th>
              <th className="px-4 py-2">Last seen</th>
              <th className="px-4 py-2 text-right">Visits</th>
              <th className="px-4 py-2 text-right">Active days</th>
              <th className="px-4 py-2" />
            </tr>
          </thead>
          <tbody className="divide-y divide-neutral-100">
            {shown.map((u) => (
              <Fragment key={u.id}>
                <tr>
                  <td className="px-4 py-2">
                    <span className="block font-medium text-neutral-900">{u.name}</span>
                    {u.name !== u.email && <span className="block text-xs text-neutral-500">{u.email}</span>}
                  </td>
                  <td className="px-4 py-2 text-neutral-600">
                    {u.role}
                    {u.branch && <span className="block text-xs text-neutral-500">{u.branch}</span>}
                  </td>
                  <td className="px-4 py-2 whitespace-nowrap text-neutral-600">
                    <span className="flex items-center gap-2">
                      <span className={`h-2 w-2 shrink-0 rounded-full ${STATES[u.state].dot}`} aria-hidden="true" />
                      {u.state === "online" || !u.lastAt ? STATES[u.state].label : stamp(u.lastAt)}
                    </span>
                    {u.lastPage && <span className="block pl-4 text-xs text-neutral-500">{u.lastPage}</span>}
                  </td>
                  <td className="px-4 py-2 text-right tabular-nums">{u.visits}</td>
                  <td className="px-4 py-2 text-right tabular-nums">{u.days}</td>
                  <td className="px-4 py-2 text-right">
                    {u.pages.length > 0 && (
                      <button type="button" aria-expanded={open === u.id} onClick={() => setOpen(open === u.id ? null : u.id)} className="text-xs font-semibold text-brand hover:text-brand-dark">
                        {open === u.id ? "Hide" : "Pages"}
                      </button>
                    )}
                  </td>
                </tr>
                {open === u.id && (
                  <tr className="bg-neutral-50">
                    <td colSpan={6} className="px-4 py-3">
                      <ul className="flex flex-wrap gap-2">
                        {u.pages.map((p) => (
                          <li key={p.label} className="rounded-full bg-white px-3 py-1 text-xs text-neutral-700 ring-1 ring-neutral-200">
                            {p.label} <b className="tabular-nums">{p.visits}</b>
                          </li>
                        ))}
                      </ul>
                    </td>
                  </tr>
                )}
              </Fragment>
            ))}
            {shown.length === 0 && (
              <tr>
                <td colSpan={6} className="px-4 py-6 text-center text-neutral-400">
                  No user matches.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <section className="space-y-3">
        <h2 className="text-lg font-bold text-neutral-900">Most visited pages - {periodLabel(days).toLowerCase()}</h2>
        <div className="space-y-2 rounded-xl border border-neutral-200/70 bg-white p-4 shadow-sm">
          {(allPages ? pages : pages.slice(0, 12)).map((p) => (
            <div key={p.label} className="text-sm">
              <div className="flex justify-between gap-3">
                <span className="text-neutral-800">{p.label}</span>
                <span className="shrink-0 text-neutral-500 tabular-nums">
                  {p.visits} visit{p.visits === 1 ? "" : "s"} · {p.users} user{p.users === 1 ? "" : "s"}
                </span>
              </div>
              <div className="mt-1 h-1.5 rounded-full bg-neutral-100">
                <div className="h-full rounded-full bg-brand" style={{ width: `${Math.max(2, (p.visits / most) * 100)}%` }} />
              </div>
            </div>
          ))}
          {pages.length === 0 && <p className="text-sm text-neutral-400">No visits in this period.</p>}
          {pages.length > 12 && (
            <button type="button" onClick={() => setAllPages(!allPages)} className="text-sm font-semibold text-brand">
              {allPages ? "Show less" : `Show all ${pages.length}`}
            </button>
          )}
        </div>
      </section>
    </div>
  );
}
