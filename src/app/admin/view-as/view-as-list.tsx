"use client";

import { useMemo, useState } from "react";

export type ViewPerson = { id: string; name: string; branch: string; role: string; rank: number };

/** The role, then the person. */
export function ViewAsList({ people }: { people: ViewPerson[] }) {
  const roles = useMemo(() => [...new Map(people.map((p) => [p.role, people.filter((x) => x.role === p.role).length]))], [people]);
  const branches = useMemo(() => [...new Set(people.map((p) => p.branch).filter(Boolean))].sort(), [people]);
  const [role, setRole] = useState(roles[0]?.[0] ?? "");
  const [branch, setBranch] = useState("");
  const [q, setQ] = useState("");
  const [going, setGoing] = useState<string | null>(null);
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  // A search looks through every role.
  const shown = people.filter((p) => (words.length ? words.every((w) => `${p.name} ${p.branch} ${p.role}`.toLowerCase().includes(w)) : p.role === role) && (!branch || p.branch === branch));
  const field = "h-10 rounded-lg border border-neutral-300 bg-white px-3 text-sm shadow-sm focus:border-brand focus:outline-none";
  return (
    <section className="space-y-4 rounded-xl border border-neutral-200/70 bg-white p-4 shadow-sm">
      <div className="flex flex-wrap gap-1.5" role="group" aria-label="Role">
        {roles.map(([r, n]) => (
          <button
            key={r}
            type="button"
            aria-pressed={!words.length && role === r}
            onClick={() => {
              setRole(r);
              setQ("");
            }}
            className={`rounded-full px-3 py-1.5 text-xs font-semibold ${!words.length && role === r ? "bg-neutral-900 text-white" : "bg-neutral-100 text-neutral-700 hover:bg-neutral-200"}`}
          >
            {r} <span className="opacity-60">{n}</span>
          </button>
        ))}
      </div>
      <div className="flex flex-wrap gap-2">
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search a person" aria-label="Search a person" className={`${field} w-64 max-w-full`} />
        <select value={branch} onChange={(e) => setBranch(e.target.value)} aria-label="Branch" className={field}>
          <option value="">All branches</option>
          {branches.map((b) => (
            <option key={b}>{b}</option>
          ))}
        </select>
      </div>
      {shown.length === 0 ? (
        <p className="py-4 text-center text-sm text-neutral-400">No one here.</p>
      ) : (
        <ul className="divide-y divide-neutral-100">
          {shown.map((p) => (
            <li key={p.id} className="flex items-center justify-between gap-3 py-2">
              <span className="min-w-0 text-sm">
                <span className="block truncate font-medium text-neutral-900">{p.name}</span>
                <span className="block truncate text-xs text-neutral-500">
                  {p.role}
                  {p.branch && ` · ${p.branch}`}
                </span>
              </span>
              <form method="post" action="/api/view-as" onSubmit={() => setGoing(p.id)}>
                <input type="hidden" name="user" value={p.id} />
                <button type="submit" disabled={going !== null} className="rounded-lg bg-brand px-3 py-2 text-xs font-semibold text-white hover:bg-brand-dark disabled:opacity-50">
                  {going === p.id ? "Opening..." : "View as"}
                </button>
              </form>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
