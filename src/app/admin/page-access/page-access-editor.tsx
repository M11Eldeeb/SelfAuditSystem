"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { savePageAccess } from "@/app/actions/page-access";
import { ACCESS_ROLES, PAGES, PAGE_LEVELS, defaultLevelOf, type PageLevel } from "@/lib/page-access";

const TONE: Record<PageLevel, string> = {
  hidden: "bg-red-600 text-white ring-red-600",
  view: "bg-amber-500 text-white ring-amber-500",
  edit: "bg-emerald-600 text-white ring-emerald-600",
};

export function PageAccessEditor({ initial, canSave }: { initial: Record<string, Record<string, PageLevel>>; canSave: boolean }) {
  const router = useRouter();
  const [role, setRole] = useState(ACCESS_ROLES[0].role);
  const [rules, setRules] = useState(initial);
  const [all, setAll] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ text: string; bad?: boolean } | null>(null);

  const def = ACCESS_ROLES.find((r) => r.role === role)!;
  const pages = PAGES.filter((p) => all || def.pages.includes(p.key));
  const groups = [...new Set(pages.map((p) => p.group))];
  const levelOf = (key: string): PageLevel => rules[role]?.[key] ?? defaultLevelOf(key, role);
  const set = (key: string, level: PageLevel) => setRules((r) => ({ ...r, [role]: { ...(r[role] ?? {}), [key]: level } }));
  const changed = (r: string) => Object.entries(rules[r] ?? {}).filter(([k, l]) => l !== defaultLevelOf(k, r)).length;

  async function save() {
    setBusy(true);
    setMsg(null);
    const res = await savePageAccess(role, rules[role] ?? {});
    setBusy(false);
    if (res.error) return setMsg({ text: res.error, bad: true });
    setMsg({ text: `Saved for ${def.label}. It applies within half a minute.` });
    router.refresh();
  }

  return (
    <div className="grid gap-4 lg:grid-cols-[260px_1fr]">
      <div className="space-y-1 rounded-2xl bg-white p-2 ring-1 ring-neutral-200">
        {ACCESS_ROLES.map((r) => (
          <button
            key={r.role}
            type="button"
            onClick={() => {
              setRole(r.role);
              setMsg(null);
            }}
            className={`flex w-full items-center justify-between rounded-xl px-3 py-2 text-start text-sm font-semibold ${role === r.role ? "bg-neutral-900 text-white" : "text-neutral-800 hover:bg-neutral-100"}`}
          >
            {r.label}
            {changed(r.role) > 0 && <span className={`rounded-full px-2 text-xs ${role === r.role ? "bg-white/20" : "bg-amber-100 text-amber-900"}`}>{changed(r.role)}</span>}
          </button>
        ))}
      </div>

      <div className="space-y-4 rounded-2xl bg-white p-4 ring-1 ring-neutral-200">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-bold text-neutral-900">{def.label}</h2>
          <label className="flex items-center gap-2 text-xs text-neutral-600">
            <input type="checkbox" checked={all} onChange={(e) => setAll(e.target.checked)} />
            Show every page (also those not in this role&apos;s menu - setting them changes nothing)
          </label>
        </div>
        {groups.map((g) => (
          <div key={g}>
            <div className="mb-1 text-xs font-semibold uppercase tracking-wide text-neutral-500">{g}</div>
            <div className="divide-y divide-neutral-100 rounded-xl ring-1 ring-neutral-200">
              {pages
                .filter((p) => p.group === g)
                .map((p) => (
                  <div key={p.key} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
                    <span className={`text-sm font-medium ${def.pages.includes(p.key) ? "text-neutral-900" : "text-neutral-400"}`}>{p.label}</span>
                    <div className="flex gap-1">
                      {PAGE_LEVELS.map(({ level, label }) => (
                        <button
                          key={level}
                          type="button"
                          disabled={!canSave}
                          onClick={() => set(p.key, level)}
                          className={`rounded-lg px-2.5 py-1 text-xs font-semibold ring-1 disabled:cursor-default ${levelOf(p.key) === level ? TONE[level] : "bg-white text-neutral-600 ring-neutral-200 hover:bg-neutral-50"}`}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
            </div>
          </div>
        ))}
        {canSave && (
          <div className="flex items-center gap-3 border-t border-neutral-100 pt-3">
            <button type="button" disabled={busy} onClick={() => void save()} className="rounded-xl bg-brand px-5 py-2 text-sm font-bold text-white disabled:opacity-50">
              {busy ? "Saving…" : `Save ${def.label}`}
            </button>
            {msg && <span className={`text-sm font-semibold ${msg.bad ? "text-red-700" : "text-emerald-700"}`}>{msg.text}</span>}
          </div>
        )}
        {role === "complaints_team" && (
          <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-900 ring-1 ring-amber-200">
            Complaints team: a page you open here is added to their menu and shows the warranty officer&apos;s page for every branch, <b>view only</b> (&quot;View &amp; edit&quot; is view only there too). Their own pages (Complaint cases, Warranty Manual) work as usual.
          </p>
        )}
        <p className="text-xs text-neutral-500">
          &quot;View &amp; edit&quot; keeps the page as the role has it today (a manager stays view only where he is today). This can hide a page or make it view only; it does not open pages of another area to a role. The Warranty Manual starts hidden for every role: open it here.
        </p>
      </div>
    </div>
  );
}
