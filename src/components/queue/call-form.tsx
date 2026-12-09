"use client";

import { useState, useTransition } from "react";
import { saveCallSettings } from "@/app/actions/queue";
import type { CallPerson } from "@/lib/queue/server";
import { sayCall, unlockSpeech } from "./alerts";

/** Queue > Settings: what the TV and the customer's phone say when a ticket is called. */
export function CallForm({ branchId, sayName: initialSay, people, ready }: { branchId: string; sayName: boolean; people: CallPerson[]; ready: boolean }) {
  const [sayName, setSayName] = useState(initialSay);
  const [names, setNames] = useState<Record<string, string>>(() => Object.fromEntries(people.map((p) => [p.id, p.spoken || p.guess])));
  const [msg, setMsg] = useState<{ text: string; bad?: boolean } | null>(null);
  const [pending, start] = useTransition();

  const listen = (p?: CallPerson) => {
    unlockSpeech();
    try {
      window.speechSynthesis?.cancel();
    } catch {
      // ignore
    }
    void sayCall({ ticketNumber: "A-012", advisorName: p?.name ?? null, sayName: !!p && sayName, spokenAr: p ? names[p.id] : null });
  };

  return (
    <div className="max-w-2xl space-y-4">
      {!ready && <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800 ring-1 ring-amber-200">Not ready yet: the database change (migration 0224) is not applied.</p>}
      <section className="space-y-3 rounded-2xl bg-white p-5 shadow-sm ring-1 ring-neutral-200/70">
        <p className="text-sm text-neutral-500">What the TV and the customer&apos;s phone say when a ticket is called (in English, then in Arabic).</p>
        <label className="flex items-start gap-3">
          <input type="radio" name="say" checked={!sayName} onChange={() => setSayName(false)} className="mt-1 accent-brand" />
          <span>
            <span className="font-semibold text-neutral-900">Ticket number only</span>
            <span className="block text-sm text-neutral-500" dir="rtl">رقم التذكرة إيه 0 1 2، تفضّل.</span>
          </span>
        </label>
        <label className="flex items-start gap-3">
          <input type="radio" name="say" checked={sayName} onChange={() => setSayName(true)} className="mt-1 accent-brand" />
          <span>
            <span className="font-semibold text-neutral-900">Ticket number and the advisor&apos;s name</span>
            <span className="block text-sm text-neutral-500" dir="rtl">رقم التذكرة إيه 0 1 2، تفضّل عند مصطفى.</span>
          </span>
        </label>
        {!sayName && (
          <button type="button" onClick={() => listen()} className="rounded-lg bg-neutral-100 px-3 py-1.5 text-sm font-semibold text-neutral-800 hover:bg-neutral-200">
            🔊 Listen
          </button>
        )}
      </section>
      {sayName && (
        <section className="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-neutral-200/70">
          <h3 className="font-semibold text-neutral-900">The name the call says</h3>
          <p className="mb-3 text-sm text-neutral-500">Write each advisor&apos;s name in Arabic as it should be said (usually the first name). Press 🔊 to listen.</p>
          {people.length === 0 ? (
            <p className="text-sm text-neutral-500">No advisors in this branch.</p>
          ) : (
            <ul className="space-y-2">
              {people.map((p) => (
                <li key={p.id} className="flex flex-wrap items-center gap-2 rounded-xl border border-neutral-200 px-3 py-2">
                  <span className="min-w-0 flex-1 truncate text-sm text-neutral-800" title={p.name}>
                    {p.name}
                  </span>
                  <input
                    dir="rtl"
                    value={names[p.id] ?? ""}
                    onChange={(e) => setNames((n) => ({ ...n, [p.id]: e.target.value }))}
                    placeholder={p.guess}
                    maxLength={60}
                    className="h-9 w-44 rounded-lg border border-neutral-200 px-2 text-sm"
                    aria-label={`Spoken name of ${p.name}`}
                  />
                  <button type="button" onClick={() => listen(p)} className="h-9 w-9 rounded-lg bg-neutral-100 text-sm hover:bg-neutral-200" aria-label="Listen">
                    🔊
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
      <div className="flex items-center gap-3">
        <button
          type="button"
          disabled={pending || !ready}
          onClick={() =>
            start(async () => {
              const r = await saveCallSettings(
                branchId,
                sayName,
                people.map((p) => ({ id: p.id, spoken: (names[p.id] ?? "").trim() === p.guess ? "" : (names[p.id] ?? "") })), // the guess is not kept
              );
              setMsg(r.error ? { text: r.error, bad: true } : { text: "Saved." });
            })
          }
          className="rounded-lg bg-brand px-5 py-2.5 text-sm font-semibold text-white disabled:opacity-50"
        >
          {pending ? "Saving…" : "Save the call"}
        </button>
        {msg && <span className={`text-sm ${msg.bad ? "text-red-600" : "text-emerald-700"}`}>{msg.text}</span>}
      </div>
    </div>
  );
}
