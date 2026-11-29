"use client";

import { useCallback, useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { myPresence, setAdvisorPresence, setMyPresence } from "@/app/actions/queue-presence";
import type { DeskAdvisor } from "@/app/actions/queue";
import { PRESENCE_LABEL, type Presence, type PresenceStatus } from "@/lib/queue/presence";
import { minutesSince } from "@/lib/queue/core";
import { usePolling } from "./alerts";
import { Spinner } from "./public-shell";

const time = (iso: string | null) => (iso ? new Date(iso).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Riyadh" }) : "");
const big = "flex w-full flex-col items-center justify-center gap-1 rounded-3xl bg-emerald-600 px-6 py-9 text-white shadow-[0_10px_30px_-8px_rgba(5,150,105,0.6)] transition hover:bg-emerald-700 active:scale-[0.99] disabled:opacity-60";
const DOT: Record<PresenceStatus, string> = { available: "bg-emerald-500", break: "bg-amber-400", off: "bg-red-500", none: "bg-neutral-300" };

/** What the big button says: arrive in the morning, back from the break, or back after leaving. */
function arriveText(p: Presence): { title: [string, string]; button: [string, string] } {
  if (p.status === "break")
    return {
      title: p.breakOver ? ["The break is over - are you back?", "انتهت الاستراحة - هل عدت؟"] : p.branchBreak ? ["Break time", "وقت الاستراحة"] : ["You are on a break", "أنت في استراحة"],
      button: ["I am back", "عدت من الاستراحة"],
    };
  if (p.status === "off") return { title: p.by ? [`${p.by} set you off for today`, "تم تسجيلك غير متاح اليوم"] : ["You have left for today", "سجّلت مغادرتك اليوم"], button: ["I am here again", "أنا موجود مرة أخرى"] };
  return { title: ["Good morning! Have you arrived?", "صباح الخير! هل وصلت؟"], button: ["I have arrived", "نعم، وصلت"] };
}

function ArriveButton({ p, busy, onClick }: { p: Presence; busy: boolean; onClick: () => void }) {
  const tx = arriveText(p);
  return (
    <>
      <div className="text-center">
        <p className="text-xl font-bold text-neutral-900">{tx.title[0]}</p>
        <p className="text-lg font-semibold text-neutral-600" dir="rtl">{tx.title[1]}</p>
      </div>
      <button type="button" onClick={onClick} disabled={busy} className={big}>
        {busy ? <Spinner size={28} /> : <span className="text-3xl font-bold">{tx.button[0]}</span>}
        <span className="text-2xl font-semibold" dir="rtl">{tx.button[1]}</span>
      </button>
    </>
  );
}

/**
 * The advisor's own status on the desk: the big button while not available (no customer is called until it is pressed),
 * else Break and Leaving.
 */
export function MyPresence({ me, onChange, lastOne }: { me: DeskAdvisor; onChange: (message: string, bad?: boolean) => Promise<void>; lastOne: number }) {
  const [busy, setBusy] = useState(false);
  const p = me.presence;

  async function set(status: "available" | "break" | "off", ok: string) {
    if (status !== "available") {
      const alone = lastOne > 0 ? `\n\nNo other advisor is available and ${lastOne} waiting. · لا يوجد مستشار آخر متاح وعدد المنتظرين ${lastOne}.` : "";
      const q = status === "off" ? "Leaving for today? No customer will be given to you. · مغادرة اليوم؟ لن يتم تحويل عملاء إليك." : "Take a break? No customer will be given to you until you are back. · أخذ استراحة؟ لن يتم تحويل عملاء إليك حتى تعود.";
      if (!window.confirm(q + alone)) return;
    }
    setBusy(true);
    try {
      const r = await setMyPresence(status);
      await onChange(r.error ?? ok, !!r.error);
    } catch {
      await onChange("No connection - try again. · لا يوجد اتصال.", true);
    } finally {
      setBusy(false);
    }
  }

  if (p.status !== "available")
    return (
      <div className="space-y-5 rounded-2xl bg-white p-6 shadow-sm ring-1 ring-neutral-200/70">
        <ArriveButton p={p} busy={busy} onClick={() => void set("available", p.status === "none" ? "Welcome - you can call customers now." : "You are back.")} />
        <p className="text-center text-sm text-neutral-500">Customers are not given to you until you press the button.</p>
        {p.status === "break" && (
          <button type="button" disabled={busy} onClick={() => void set("off", "You have left for today.")} className="mx-auto block text-sm font-semibold text-neutral-500 hover:text-red-600">
            I am leaving for today · مغادرة اليوم
          </button>
        )}
      </div>
    );
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-white p-4 shadow-sm ring-1 ring-neutral-200/70">
      <span className="flex items-center gap-2 text-sm font-semibold text-emerald-700">
        <span className="h-2.5 w-2.5 rounded-full bg-emerald-500" /> Available since {time(p.since)} · متاح
      </span>
      <span className="flex flex-1 gap-2 sm:flex-none">
        <button type="button" disabled={busy} onClick={() => void set("break", "Enjoy your break.")} className="flex-1 rounded-xl bg-amber-100 px-5 py-3 text-sm font-bold text-amber-900 hover:bg-amber-200 disabled:opacity-50 sm:flex-none">
          Break · استراحة
        </button>
        <button type="button" disabled={busy} onClick={() => void set("off", "You have left for today.")} className="flex-1 rounded-xl bg-neutral-900 px-5 py-3 text-sm font-bold text-white hover:bg-neutral-700 disabled:opacity-50 sm:flex-none">
          I am leaving · مغادرة
        </button>
      </span>
    </div>
  );
}

/** The manager's panel: each advisor's status now, and setting it (for today). */
export function TeamPresence({ branchId, kind, team, waiting, busyIds, canSet, onChange }: { branchId: string; kind: "service" | "parts"; team: DeskAdvisor[]; waiting: number; busyIds: Set<string>; canSet: boolean; onChange: (message: string, bad?: boolean) => Promise<void> }) {
  const [busy, setBusy] = useState<string | null>(null);
  const there = team.filter((m) => m.presence.status === "available").length;

  async function set(m: DeskAdvisor, status: "available" | "break" | "off") {
    setBusy(m.id);
    try {
      const r = await setAdvisorPresence(branchId, m.id, kind, status);
      const released = r.released ? ` ${r.released} reserved customer(s) are free for everyone.` : "";
      const left = r.busy ? " The customer with them now: Back to the front below, if needed." : "";
      await onChange(r.error ?? `${m.name}: ${PRESENCE_LABEL[status]}.${released}${left}`, !!r.error);
    } catch {
      await onChange("No connection - try again.", true);
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-neutral-200/70">
      <div className="mb-2 flex items-center justify-between gap-2">
        <h2 className="text-sm font-semibold text-neutral-900">Advisors today</h2>
        <span className="text-xs text-neutral-500">
          <b className="text-neutral-900">{there}</b> of {team.length} available
        </span>
      </div>
      {there === 0 && waiting > 0 && team.length > 0 && <p className="mb-2 rounded-lg bg-red-50 px-3 py-2 text-sm font-medium text-red-700">No advisor is available and {waiting} waiting.</p>}
      {team.length === 0 && <p className="text-sm text-neutral-400">No advisor in this branch&apos;s queue.</p>}
      <ul className="divide-y divide-neutral-100">
        {team.map((m) => {
          const p = m.presence;
          return (
            <li key={m.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-sm">
              <span className="min-w-0">
                <span className="flex items-center gap-2 font-medium text-neutral-900">
                  <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${DOT[p.status]}`} />
                  <span className="truncate">{m.name}</span>
                </span>
                <span className="block ps-4.5 text-xs text-neutral-500">
                  {p.breakOver ? "Break over - not back yet" : PRESENCE_LABEL[p.status]}
                  {p.since && ` since ${time(p.since)}`}
                  {p.status === "break" && p.since && ` (${minutesSince(p.since)} min)`}
                  {p.by && ` · set by ${p.by}`}
                  {busyIds.has(m.id) && " · with a customer"}
                  {kind === "service" && ` · ${m.quickToday} Quick Service`}
                </span>
              </span>
              {canSet && (
                <span className="flex gap-1" role="group" aria-label={`Status of ${m.name}`}>
                  {(["available", "break", "off"] as const).map((s) => (
                    <button
                      key={s}
                      type="button"
                      disabled={busy === m.id || p.status === s}
                      aria-pressed={p.status === s}
                      onClick={() => void set(m, s)}
                      className={`rounded-lg px-2.5 py-1.5 text-xs font-semibold ${p.status === s ? "bg-neutral-900 text-white" : "bg-neutral-100 text-neutral-700 hover:bg-neutral-200 disabled:opacity-50"}`}
                    >
                      {s === "available" ? "Available" : s === "break" ? "Break" : "Off"}
                    </button>
                  ))}
                </span>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

const ASK_AGAIN_MS = 10 * 60_000;

/**
 * On every page of an advisor (not the desk, which has its own button): the morning question, and "are you back" after the
 * break. "Not yet" asks again after 10 minutes.
 */
export function ArrivalPrompt() {
  const router = useRouter();
  const pathname = usePathname();
  const desk = /^\/queue\/(?!home|appointments|team|admin)[^/]+(\/parts)?$/.test(pathname);
  const [mine, setMine] = useState<{ presence: Presence; name: string } | null>(null);
  const [until, setUntil] = useState(0);
  const [now, setNow] = useState(() => Date.now());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const look = useCallback(async () => {
    setNow(Date.now());
    try {
      setMine(await myPresence());
    } catch {
      // asked again at the next look
    }
  }, []);
  useEffect(() => {
    const id = setTimeout(() => void look(), 0);
    return () => clearTimeout(id);
  }, [look]);
  usePolling(look, 60_000);

  if (!mine || desk || now < until) return null;
  const p = mine.presence;
  const ask = p.status === "none" || p.breakOver || (p.status === "break" && !p.branchBreak && minutesSince(p.since, now) >= 15);
  if (!ask) return null;

  async function arrive() {
    setBusy(true);
    setError(null);
    try {
      const r = await setMyPresence("available");
      if (r.error) setError(r.error);
      else {
        await look();
        router.refresh();
      }
    } catch {
      setError("No connection - try again. · لا يوجد اتصال.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/50 p-4" role="dialog" aria-modal="true" aria-label={arriveText(p).title[0]}>
      <div className="w-full max-w-md space-y-5 rounded-3xl bg-white p-6 shadow-2xl">
        <ArriveButton p={p} busy={busy} onClick={() => void arrive()} />
        {error && <p className="text-center text-sm text-red-600">{error}</p>}
        <button type="button" onClick={() => setUntil(Date.now() + ASK_AGAIN_MS)} className="mx-auto block px-3 py-2 text-sm font-semibold text-neutral-500 hover:text-neutral-800">
          Not yet · ليس بعد
        </button>
      </div>
    </div>
  );
}
