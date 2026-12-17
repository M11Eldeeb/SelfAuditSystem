"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { saveUserPageAccess } from "@/app/actions/page-access";
import { ACCESS_ROLES, PAGES, PAGE_LEVELS, defaultLevelOf, type PageLevel } from "@/lib/page-access";

export type AccessUser = { id: string; name: string; email: string; role: string; branch: string | null };
type Choice = PageLevel | "role";

const LEVEL_LABEL: Record<PageLevel, string> = { hidden: "Hidden", view: "View only", edit: "View & edit" };
const TONE: Record<Choice, string> = {
  role: "bg-neutral-800 text-white ring-neutral-800",
  hidden: "bg-red-600 text-white ring-red-600",
  view: "bg-amber-500 text-white ring-amber-500",
  edit: "bg-emerald-600 text-white ring-emerald-600",
};

/** Warranty officers: exceptions for one person on top of their role (more or less than the role has). */
export function UserExceptions({ users, roleRules, initial, canSave }: { users: AccessUser[]; roleRules: Record<string, Record<string, PageLevel>>; initial: Record<string, Record<string, PageLevel>>; canSave: boolean }) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [userId, setUserId] = useState<string | null>(null);
  const [saved, setSaved] = useState(initial);
  const [draft, setDraft] = useState<Record<string, Choice>>({});
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ text: string; bad?: boolean } | null>(null);

  const roleLabel = new Map(ACCESS_ROLES.map((r) => [r.role, r.label]));
  const person = users.find((u) => u.id === userId) ?? null;
  const found = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    return users.filter((u) => `${u.name} ${u.email} ${u.branch ?? ""}`.toLowerCase().includes(q)).slice(0, 12);
  }, [query, users]);
  const withExceptions = users.filter((u) => Object.keys(saved[u.id] ?? {}).length);

  function open(id: string) {
    setUserId(id);
    setDraft(Object.fromEntries(Object.entries(saved[id] ?? {})));
    setQuery("");
    setMsg(null);
  }

  const def = person ? ACCESS_ROLES.find((r) => r.role === person.role) : null;
  const pages = person ? PAGES.filter((p) => !def || def.pages.includes(p.key)) : [];
  const roleLevel = (key: string): PageLevel => (person ? (roleRules[person.role]?.[key] ?? defaultLevelOf(key, person.role)) : "edit");

  async function save() {
    if (!person) return;
    setBusy(true);
    setMsg(null);
    // Every page shown is sent: "role" clears an exception that was there.
    const levels = Object.fromEntries(pages.map((p) => [p.key, draft[p.key] ?? "role"]));
    const r = await saveUserPageAccess(person.id, levels);
    setBusy(false);
    if (r.error) return setMsg({ text: r.error, bad: true });
    const mine = Object.fromEntries(Object.entries(draft).filter(([, l]) => l !== "role")) as Record<string, PageLevel>;
    setSaved((s) => ({ ...s, [person.id]: mine }));
    setMsg({ text: `Saved for ${person.name}. It applies within half a minute.` });
    router.refresh();
  }

  return (
    <div className="space-y-4 rounded-2xl bg-white p-4 ring-1 ring-neutral-200">
      <div>
        <h2 className="text-base font-bold text-neutral-900">Exceptions for specific people</h2>
        <p className="text-sm text-neutral-500">A person can get more or less than their role, page by page. &quot;As role&quot; follows the role&apos;s setting above.</p>
      </div>

      <div className="relative max-w-xl">
        <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search a person by name, e-mail or branch…" className="h-11 w-full rounded-xl border border-neutral-200 px-3 text-sm outline-none focus:border-brand" />
        {found.length > 0 && (
          <div className="absolute inset-x-0 top-full z-20 mt-1 overflow-hidden rounded-xl bg-white shadow-lg ring-1 ring-neutral-200">
            {found.map((u) => (
              <button key={u.id} type="button" onClick={() => open(u.id)} className="flex w-full items-center justify-between gap-3 border-b border-neutral-100 px-3 py-2 text-start text-sm last:border-0 hover:bg-neutral-50">
                <span className="font-semibold text-neutral-900">{u.name}</span>
                <span className="text-xs text-neutral-500">
                  {roleLabel.get(u.role) ?? u.role}
                  {u.branch && ` · ${u.branch}`}
                </span>
              </button>
            ))}
          </div>
        )}
      </div>

      {withExceptions.length > 0 && (
        <div className="flex flex-wrap gap-2">
          <span className="text-xs font-semibold uppercase tracking-wide text-neutral-500">With exceptions:</span>
          {withExceptions.map((u) => (
            <button key={u.id} type="button" onClick={() => open(u.id)} className={`rounded-full px-3 py-1 text-xs font-semibold ring-1 ${u.id === userId ? "bg-neutral-900 text-white ring-neutral-900" : "bg-amber-50 text-amber-900 ring-amber-200 hover:bg-amber-100"}`}>
              {u.name} ({Object.keys(saved[u.id] ?? {}).length})
            </button>
          ))}
        </div>
      )}

      {person && (
        <div className="space-y-3">
          <div className="text-sm">
            <span className="font-bold text-neutral-900">{person.name}</span>
            <span className="text-neutral-500">
              {" "}
              · {roleLabel.get(person.role) ?? person.role}
              {person.branch && ` · ${person.branch}`}
            </span>
          </div>
          <div className="divide-y divide-neutral-100 rounded-xl ring-1 ring-neutral-200">
            {pages.map((p) => {
              const choice: Choice = draft[p.key] ?? "role";
              const options: { value: Choice; label: string }[] = [{ value: "role", label: `As role (${LEVEL_LABEL[roleLevel(p.key)]})` }, ...PAGE_LEVELS.map((l) => ({ value: l.level as Choice, label: l.label }))];
              return (
                <div key={p.key} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
                  <span className="text-sm font-medium text-neutral-900">{p.label}</span>
                  <div className="flex flex-wrap gap-1">
                    {options.map((o) => (
                      <button
                        key={o.value}
                        type="button"
                        disabled={!canSave}
                        onClick={() => setDraft((d) => ({ ...d, [p.key]: o.value }))}
                        className={`rounded-lg px-2.5 py-1 text-xs font-semibold ring-1 disabled:cursor-default ${choice === o.value ? TONE[o.value] : "bg-white text-neutral-600 ring-neutral-200 hover:bg-neutral-50"}`}
                      >
                        {o.label}
                      </button>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
          {canSave && (
            <div className="flex items-center gap-3">
              <button type="button" disabled={busy} onClick={() => void save()} className="rounded-xl bg-brand px-5 py-2 text-sm font-bold text-white disabled:opacity-50">
                {busy ? "Saving…" : `Save for ${person.name}`}
              </button>
              {msg && <span className={`text-sm font-semibold ${msg.bad ? "text-red-700" : "text-emerald-700"}`}>{msg.text}</span>}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
