"use client";

import { useCallback, useEffect, useState, useTransition } from "react";
import {
  assignTicket,
  callNextCustomer,
  checkAppointment,
  completeTicket,
  getDeskBoard,
  holdTicket,
  leaveLounge,
  callBackHeld,
  pinTicket,
  reactivateTicket,
  returnToQueue,
  saveTicketNotes,
  serveTicket,
  setTicketWip,
  takeBack,
  ticketAppointment,
  ticketOpenWips,
  ticketQcFindings,
  takeHandedOver,
  cancelByCustomer,
  transferToAdvisor,
  transferToManager,
  type DeskAdvisor,
  type DeskBoard,
  type HeldQuick,
  type OutOfTurn,
  type TicketAppointment,
} from "@/app/actions/queue";
import type { OpenWip } from "@/lib/queue/open-wips";
import { answerQcFinding } from "@/app/actions/qc-findings";
import { FINDING_STATUS_LABEL, type FindingStatus, type QcFinding } from "@/lib/qc/finding-labels";
import { MODE_LABEL, callOrder, lateMinutes, minutesSince, serviceText, type QueueTicket } from "@/lib/queue/core";
import { usePolling } from "./alerts";
import { receivingText } from "@/lib/queue/hours";
import { Spinner } from "./public-shell";
import { MyPresence, TeamPresence } from "./presence";
import { PRESENCE_LABEL } from "@/lib/queue/presence";

const btn = "inline-flex items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-sm font-semibold transition-colors disabled:opacity-50";
const primary = `${btn} bg-brand text-white shadow-sm hover:bg-brand-dark`;
const ghost = `${btn} border border-neutral-200 bg-white text-neutral-800 hover:border-brand hover:text-brand`;

/** The appointment's time of day (Saudi time), e.g. 14:30. */
const apptTime = (iso: string) => new Date(iso).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Riyadh" });

function clockSince(iso: string | null, now: number) {
  const s = iso ? Math.max(0, Math.floor((now - new Date(iso).getTime()) / 1000)) : 0;
  return `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
}

/** A service or spare parts desk: the waiting list, Call next / Serve now, and the customer being served. */
export function Desk({ branch, kind, initial }: { branch: { id: string; name: string; code: string }; kind: "service" | "parts"; initial: DeskBoard }) {
  const [board, setBoard] = useState<DeskBoard>(initial);
  const [now, setNow] = useState(() => Date.now());
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<{ text: string; bad?: boolean } | null>(null);
  const [completing, setCompleting] = useState<{ tk: QueueTicket; lounge: boolean } | null>(null);
  const [assigning, setAssigning] = useState<{ ticket: QueueTicket; advisorId: string } | null>(null);
  const [handing, setHanding] = useState<QueueTicket | null>(null);
  const [heldQuick, setHeldQuick] = useState<HeldQuick | null>(null);
  const [, startTransition] = useTransition();

  const manager = board.me.role === "manager";
  const showList = manager || kind === "parts";

  const refresh = useCallback(async () => {
    const b = await getDeskBoard(branch.id, kind);
    if (!("error" in b)) startTransition(() => setBoard(b));
  }, [branch.id, kind]);
  usePolling(refresh, 4000);

  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    if (!message) return;
    const id = setTimeout(() => setMessage(null), 3500);
    return () => clearTimeout(id);
  }, [message]);

  async function run(key: string, fn: () => Promise<{ error?: string } & Record<string, unknown>>, ok?: string) {
    setBusy(key);
    try {
      const r = await fn();
      if (r.error) setMessage({ text: r.error, bad: true });
      else if (ok || typeof r.note === "string") setMessage({ text: typeof r.note === "string" ? r.note : ok! });
      await refresh();
    } finally {
      setBusy(null);
    }
  }

  const mine = board.active.filter((tk) => tk.advisor_id === board.me.id);
  const others = board.active.filter((tk) => tk.advisor_id !== board.me.id);
  // Customers another advisor handed to me while I am with someone: I may take them now as well.
  const handed = board.waiting.filter((tk) => tk.preassigned_advisor_id === board.me.id && tk.transferred_from_id);
  // The waiting list in the order it will be called (moved to the front first).
  const ordered = callOrder(board.waiting, board.settings);
  const nextUp = ordered[0];
  // Who is at the desk now: an advisor calls customers only after "I have arrived" (not on a break, not left).
  const meNow = manager ? undefined : board.advisors.find((m) => m.id === board.me.id);
  const away = !!meNow && meNow.presence.status !== "available";
  const statusOf = new Map(board.advisors.map((m) => [m.id, m.presence.status]));
  const alone = meNow && !board.advisors.some((m) => m.id !== meNow.id && m.presence.status === "available") ? board.waiting.length : 0;
  const onPresence = async (text: string, bad?: boolean) => {
    setMessage({ text, bad });
    await refresh();
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-white p-4 shadow-sm ring-1 ring-neutral-200/70">
        <div className="flex flex-wrap items-center gap-3 text-sm">
          <span className="rounded-lg bg-neutral-900 px-3 py-1.5 font-semibold text-white">
            {kind === "parts" ? "🧰 Spare parts" : "📋 Service"} · {branch.name}
          </span>
          <span className="text-neutral-600">
            <strong className="text-neutral-900">{board.waiting.length}</strong> waiting
          </span>
          <span className="text-neutral-600">
            <strong className="text-neutral-900">{board.servedToday}</strong> served today
          </span>
          {showList && nextUp && (
            <span className="text-neutral-600">
              Next in line: <strong className="text-neutral-900">{nextUp.ticket_number}</strong>
            </span>
          )}
        </div>
        <span className="flex items-center gap-2">
          <span
            className={`flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium ring-1 ${board.receiving.open ? "bg-emerald-50 text-emerald-700 ring-emerald-200" : "bg-red-50 text-red-700 ring-red-200"}`}
            title="Set by the reception manager in Queue settings"
          >
            <span className={`h-1.5 w-1.5 rounded-full ${board.receiving.open ? "bg-emerald-500" : "bg-red-500"}`} />
            {receivingText(board.receiving, "en")}
          </span>
          <span className="flex items-center gap-1.5 rounded-full bg-neutral-100 px-3 py-1 text-xs font-medium text-neutral-600">
            <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-500" /> Live
          </span>
        </span>
      </div>

      {meNow && <MyPresence me={meNow} onChange={onPresence} lastOne={alone} />}
      {board.outOfTurn.length > 0 && <OutOfTurnList list={board.outOfTurn} meId={board.me.id} manager={manager} />}

      <div className={away && mine.length === 0 ? "hidden" : "grid gap-5 lg:grid-cols-12"}>
        <section className="space-y-4 lg:col-span-5">
          {!away && mine.length > 0 && handed.length > 0 && (
            <div className="space-y-2 rounded-2xl bg-sky-50 p-4 ring-1 ring-sky-200">
              <h2 className="text-sm font-semibold text-sky-950">🔀 Handed to you - your next customer</h2>
              {handed.map((tk) => (
                <div key={tk.id} className="flex items-center justify-between gap-3 rounded-xl bg-white p-3 ring-1 ring-sky-100">
                  <div className="min-w-0 text-sm">
                    <div className="font-semibold text-neutral-900">
                      {tk.ticket_number} · {tk.customer_name}
                    </div>
                    <div className="text-xs text-neutral-600">
                      From {tk.transferred_from_name}
                      {tk.transfer_note && ` · “${tk.transfer_note}”`}
                    </div>
                  </div>
                  <button type="button" disabled={!!busy} onClick={() => run(tk.id, () => takeHandedOver(tk.id), "Customer called.")} className={`${primary} shrink-0 px-3 py-2 text-xs`}>
                    {busy === tk.id && <Spinner size={12} />} Take now as well
                  </button>
                </div>
              ))}
              <p className="text-xs text-sky-900">They wait for you, first in your line. Take them now to serve both at once, or finish the customer with you first.</p>
            </div>
          )}

          {!away && (kind === "service" || mine.length === 0) && (
            <div className="flex flex-col items-center gap-3 rounded-2xl bg-white p-6 text-center shadow-sm ring-1 ring-neutral-200/70">
              <button
                type="button"
                onClick={() =>
                  run("next", async () => {
                    const r = await callNextCustomer(branch.id, kind);
                    if (r.held) setHeldQuick(r.held);
                    return r.held ? {} : r.ticketId ? { ...r, note: "Customer called." } : r;
                  })
                }
                disabled={!!busy || board.waiting.length === 0 || mine.length > 0}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-brand px-6 py-4 text-base font-bold text-white shadow-[0_4px_14px_rgba(196,18,26,0.3)] disabled:opacity-40"
              >
                {busy === "next" ? <Spinner /> : "📣"} Call next customer
              </button>
              <p className="text-xs text-neutral-500">
                {mine.length > 0
                  ? "One customer at a time: finish the customer with you first."
                  : kind === "service"
                  ? "Picks the right customer for you by the branch's queue settings."
                  : "Calls the customer waiting longest (or one reserved for you)."}
              </p>
            </div>
          )}

          {showList && (
            <div className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-neutral-200/70">
              <h2 className="mb-3 flex items-center justify-between text-sm font-semibold text-neutral-900">
                Waiting
                <span className="rounded-md bg-brand/10 px-2 py-0.5 text-xs text-brand">{board.waiting.length}</span>
              </h2>
              {board.waiting.length === 0 ? (
                <p className="py-8 text-center text-sm text-neutral-400">No one waiting.</p>
              ) : (
                <ul className="max-h-[60vh] space-y-2 overflow-y-auto pe-1">
                  {ordered.map((tk) => (
                    <li key={tk.id} className={`rounded-xl border p-3 ${tk.service_mode === "appointment" ? "border-s-4 border-s-brand border-neutral-200" : "border-neutral-200"}`}>
                      <div className="flex items-start gap-3">
                        <div className="w-14 shrink-0 text-center">
                          <div className="text-[10px] uppercase text-neutral-400">Ticket</div>
                          <div className="font-bold text-neutral-900">{tk.ticket_number}</div>
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="truncate font-semibold text-neutral-900">{tk.customer_name}</span>
                            {tk.service_mode === "appointment" && <span className="rounded-full bg-brand/10 px-2 py-0.5 text-[11px] text-brand">Appointment{tk.appointment_at && ` ${apptTime(tk.appointment_at)}`}</span>}
                            {tk.appointment_unverified && <span className="rounded-full bg-amber-500 px-2 py-0.5 text-[11px] font-semibold text-white">Verify appointment</span>}
                            {tk.added_by && <span className="rounded-full bg-neutral-100 px-2 py-0.5 text-[11px] text-neutral-600">Added by reception</span>}
                            {tk.was_held && <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] text-amber-800">Back from hold</span>}
                            {lateMinutes(tk) && <span className="rounded-full bg-red-50 px-2 py-0.5 text-[11px] font-medium text-red-700 ring-1 ring-red-200">Late {lateMinutes(tk)} min</span>}
                            {tk.pinned_at && <span className="rounded-full bg-neutral-900 px-2 py-0.5 text-[11px] font-medium text-white">Moved to front</span>}
                            {tk.preassign_urgent && tk.preassigned_advisor_id && <span className="rounded-full bg-red-600 px-2 py-0.5 text-[11px] text-white">Urgent</span>}
                            {(tk.open_wips?.length ?? 0) > 0 && <span className="rounded-full bg-violet-100 px-2 py-0.5 text-[11px] font-medium text-violet-800">🔧 Open WIP</span>}
                            {tk.transferred_from_name && <span className="rounded-full bg-sky-100 px-2 py-0.5 text-[11px] font-medium text-sky-800">🔀 From {tk.transferred_from_name}</span>}
                          </div>
                          <div className="mt-0.5 text-xs text-neutral-500">
                            {serviceText(tk, "en")} · ⏱ {minutesSince(tk.queue_entry_at, now)} min
                            {tk.wip_number && <span dir="ltr"> · WIP {tk.wip_number}</span>}
                          </div>
                          {tk.preassigned_advisor_name && (
                            <div className="mt-0.5 text-xs font-medium text-brand">
                              → {tk.preassigned_advisor_name}
                              {tk.open_wips?.some((w) => w.advisor_id === tk.preassigned_advisor_id) && <span className="font-normal text-neutral-500"> (advisor of the open WIP)</span>}
                            </div>
                          )}
                          <CustomerAdded tk={tk} compact />
                          {manager && board.canManage && tk.appointment_unverified && (
                            <div className="mt-1.5 flex flex-wrap gap-2 text-[11px] font-semibold">
                              <button type="button" disabled={!!busy} onClick={() => run(tk.id, () => checkAppointment(tk.id, true), "Appointment verified.")} className="text-emerald-700 hover:underline disabled:opacity-50">
                                ✓ Verified
                              </button>
                              <button type="button" disabled={!!busy} onClick={() => run(tk.id, () => checkAppointment(tk.id, false), "Now a walk-in.")} className="text-red-700 hover:underline disabled:opacity-50">
                                No appointment - walk-in
                              </button>
                            </div>
                          )}
                        </div>
                        <div className="flex shrink-0 flex-col items-end gap-1.5">
                          <button type="button" onClick={() => run(tk.id, () => serveTicket(tk.id), "Customer called.")} disabled={!!busy || away || mine.length > 0} title={mine.length > 0 ? "One customer at a time: finish the customer with you first." : undefined} className={`${primary} px-2.5 py-1.5 text-xs`}>
                            {busy === tk.id && <Spinner size={12} />} Serve now
                          </button>
                          {manager && (
                            <button
                              type="button"
                              disabled={!!busy}
                              onClick={() => run(tk.id, () => pinTicket(tk.id, !tk.pinned_at), tk.pinned_at ? "Back in the normal order." : "Moved to the front - called next.")}
                              className="text-[11px] font-semibold text-neutral-600 hover:text-brand hover:underline disabled:opacity-50"
                            >
                              {tk.pinned_at ? "Undo move" : "⤒ Move to front"}
                            </button>
                          )}
                          {manager && board.advisors.length > 0 && (
                            <select
                              value={tk.preassigned_advisor_id ?? ""}
                              onChange={(e) => {
                                const v = e.target.value;
                                if (!v) void run(tk.id, () => assignTicket(tk.id, null, false), "Assignment cleared.");
                                else setAssigning({ ticket: tk, advisorId: v });
                              }}
                              className="max-w-[140px] rounded-md border border-neutral-200 bg-white px-1.5 py-1 text-[11px] text-neutral-700"
                            >
                              <option value="">Assign to…</option>
                              {board.advisors.map((a) => (
                                <option key={a.id} value={a.id} disabled={a.presence.status === "off" || a.presence.status === "none"}>
                                  {a.name}
                                  {a.presence.status !== "available" && ` (${PRESENCE_LABEL[a.presence.status]})`}
                                </option>
                              ))}
                            </select>
                          )}
                        </div>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}

          {board.lounge.length > 0 && (
            <div className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-teal-200">
              <h2 className="mb-1 flex items-center justify-between text-sm font-semibold text-neutral-900">
                <span>
                  🛋️ In the lounge <span className="font-normal text-neutral-500" dir="rtl">· في صالة الانتظار</span>
                </span>
                <span className="rounded-md bg-teal-50 px-2 py-0.5 text-xs text-teal-800">{board.lounge.length}</span>
              </h2>
              <p className="mb-3 text-xs text-neutral-500">Waiting for the car - follow up with the workshop. Press Car handed over when they leave.</p>
              <ul className="space-y-2">
                {board.lounge.map((tk) => {
                  const mins = minutesSince(tk.lounge_at ?? null, now);
                  const tone = mins >= 120 ? "bg-red-50 ring-red-200" : mins >= 60 ? "bg-amber-50 ring-amber-200" : "bg-neutral-50 ring-neutral-200";
                  return (
                    <li key={tk.id} className={`flex items-center gap-3 rounded-xl p-3 ring-1 ${tone}`}>
                      <div className="w-16 shrink-0 text-center">
                        <div className={`text-lg font-bold tabular-nums ${mins >= 120 ? "text-red-700" : mins >= 60 ? "text-amber-800" : "text-neutral-900"}`}>{clockSince(tk.lounge_at ?? null, now)}</div>
                        <div className="text-[10px] uppercase text-neutral-400">waiting</div>
                      </div>
                      <div className="min-w-0 flex-1 text-sm">
                        <div className="truncate font-semibold text-neutral-900">
                          {tk.ticket_number} · {tk.customer_name}
                        </div>
                        <div className="text-xs text-neutral-500">
                          {serviceText(tk, "en")}
                          {tk.wip_number && <span dir="ltr"> · WIP {tk.wip_number}</span>}
                          {manager && tk.advisor_name && ` · ${tk.advisor_name}`} · since {apptTime(tk.lounge_at!)}
                        </div>
                      </div>
                      {(manager ? board.canManage : true) && (
                        <button type="button" disabled={!!busy} onClick={() => run(tk.id, () => leaveLounge(tk.id), "Off the lounge list.")} className="shrink-0 rounded-lg border border-neutral-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-neutral-800 hover:border-brand disabled:opacity-50">
                          ✓ Car handed over
                        </button>
                      )}
                    </li>
                  );
                })}
              </ul>
            </div>
          )}

          {(board.wipPending ?? []).length > 0 && (
            <div className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-orange-200">
              <h2 className="mb-1 flex items-center justify-between text-sm font-semibold text-neutral-900">
                <span>
                  📝 WIP number to add <span className="font-normal text-neutral-500" dir="rtl">· رقم أمر العمل مطلوب</span>
                </span>
                <span className="rounded-md bg-orange-50 px-2 py-0.5 text-xs text-orange-800">{board.wipPending.length}</span>
              </h2>
              <p className="mb-3 text-xs text-neutral-500">Completed without the WIP number. Add it once the job card is opened in the system.</p>
              <ul className="space-y-2">
                {board.wipPending.map((tk) => (
                  <WipPendingRow
                    key={tk.id}
                    tk={tk}
                    manager={manager}
                    busy={busy === tk.id}
                    canEdit={manager ? board.canManage : true}
                    onSave={(wip) => run(tk.id, () => setTicketWip(tk.id, wip), `WIP ${wip} added to ${tk.ticket_number}.`)}
                    onCancelled={() => {
                      const why = askCancel(tk);
                      if (why !== null) void run(tk.id, () => cancelByCustomer(tk.id, why), `${tk.ticket_number} cancelled by the customer.`);
                    }}
                  />
                ))}
              </ul>
            </div>
          )}

          {!manager && board.held.length > 0 && (
            <div className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-amber-200">
              <h2 className="mb-1 flex items-center justify-between text-sm font-semibold text-neutral-900">
                <span>
                  ⏸️ Your customers on hold <span className="font-normal text-neutral-500" dir="rtl">· عملاؤك المعلّقون</span>
                </span>
                <span className="rounded-md bg-amber-50 px-2 py-0.5 text-xs text-amber-800">{board.held.length}</span>
              </h2>
              <p className="mb-3 text-xs text-neutral-500">Call a customer back whenever you are ready (finish the customer with you first). More than 2 on hold: the reception manager is told.</p>
              <ul className="space-y-2">
                {board.held.map((tk) => (
                  <li key={tk.id} className="flex items-center gap-3 rounded-xl bg-amber-50/60 p-3 ring-1 ring-amber-100">
                    <div className="min-w-0 flex-1 text-sm">
                      <div className="truncate font-semibold text-neutral-900">
                        {tk.ticket_number} · {tk.customer_name}
                      </div>
                      <div className="text-xs text-neutral-500">
                        {serviceText(tk, "en")}
                        {tk.wip_number && <span dir="ltr"> · WIP {tk.wip_number}</span>} · on hold {clockSince(tk.held_at ?? null, now)}
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={!!busy || away || mine.length > 0}
                      title={mine.length > 0 ? "One customer at a time: finish the customer with you first." : undefined}
                      onClick={() => run(tk.id, () => callBackHeld(tk.id), "Customer called back.")}
                      className={`${primary} shrink-0 px-2.5 py-1.5 text-xs`}
                    >
                      {busy === tk.id && <Spinner size={12} />} Call back
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {manager && (
            <TeamPresence
              branchId={branch.id}
              kind={kind}
              team={board.advisors}
              waiting={board.waiting.length}
              busyIds={new Set(board.active.map((tk) => tk.advisor_id ?? ""))}
              canSet={board.canManage}
              onChange={onPresence}
            />
          )}

          {manager && (board.noShows.length > 0 || board.held.length > 0) && (
            <div className="space-y-3 rounded-2xl bg-white p-4 shadow-sm ring-1 ring-neutral-200/70">
              {board.held.length > 0 && (
                <div>
                  <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-neutral-400">On hold - 24 hours (the customer can also rejoin)</p>
                  <ul className="space-y-1.5">
                    {board.held.map((tk) => (
                      <li key={tk.id} className="flex items-center justify-between gap-2 rounded-lg bg-neutral-50 px-3 py-2 text-sm">
                        <span className="truncate">
                          {tk.ticket_number} · {tk.customer_name}
                          {tk.advisor_name && <span className="text-xs text-neutral-500"> · held by {tk.advisor_name}</span>}
                        </span>
                        <span className="flex shrink-0 gap-3">
                          <button type="button" onClick={() => run(tk.id, () => callBackHeld(tk.id), "Customer called back.")} disabled={!!busy || mine.length > 0} className="text-xs font-semibold text-brand hover:underline disabled:opacity-50">
                            Call back
                          </button>
                          <button type="button" onClick={() => run(tk.id, () => reactivateTicket(tk.id), "Back in the queue with priority.")} disabled={!!busy} className="text-xs font-semibold text-brand hover:underline">
                            Reactivate
                          </button>
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              {board.noShows.length > 0 && (
                <div>
                  <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-neutral-400">No-shows today</p>
                  <ul className="space-y-1.5">
                    {board.noShows.map((tk) => (
                      <li key={tk.id} className="flex items-center justify-between gap-2 rounded-lg bg-neutral-50 px-3 py-2 text-sm">
                        <span className="truncate">
                          {tk.ticket_number} · {tk.customer_name}
                        </span>
                        <button type="button" onClick={() => run(tk.id, () => returnToQueue(tk.id), "Returned to the queue.")} disabled={!!busy} className="shrink-0 text-xs font-semibold text-brand hover:underline">
                          Return to queue
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}
        </section>

        <section className="space-y-4 lg:col-span-7">
          {mine.length === 0 ? (
            <div className="flex flex-col items-center justify-center gap-2 rounded-2xl bg-white p-10 text-center shadow-sm ring-1 ring-neutral-200/70">
              <span className="text-3xl">🪑</span>
              <p className="font-semibold text-neutral-700">No customer with you</p>
              <p className="max-w-xs text-sm text-neutral-500">{showList ? "Call next customer, or Serve now on a waiting ticket." : "Call next customer to start."}</p>
            </div>
          ) : (
            mine.map((tk) => (
              <Session
                key={tk.id}
                tk={tk}
                now={now}
                busy={busy}
                onComplete={() => setCompleting({ tk, lounge: false })}
                onLounge={() => setCompleting({ tk, lounge: true })}
                onHold={() => run(tk.id, () => holdTicket(tk.id), "On hold for 24 hours.")}
                onTransfer={() => setHanding(tk)}
                onCheck={(ok) => run(tk.id, () => checkAppointment(tk.id, ok), ok ? "Appointment verified." : "Now a walk-in.")}
                onRecall={() => run(tk.id, () => returnToQueue(tk.id), "Back in the queue.")}
                onCancelled={() => {
                  const why = askCancel(tk);
                  if (why !== null) void run(tk.id, () => cancelByCustomer(tk.id, why), `${tk.ticket_number} cancelled by the customer.`);
                }}
              />
            ))
          )}

          {manager && others.length > 0 && (
            <div className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-neutral-200/70">
              <h2 className="mb-2 text-sm font-semibold text-neutral-900">With other advisors now</h2>
              <ul className="divide-y divide-neutral-100 text-sm">
                {others.map((tk) => (
                  <li key={tk.id} className="flex items-center justify-between gap-2 py-2">
                    <span className="truncate">
                      <strong>{tk.ticket_number}</strong> · {tk.customer_name}
                    </span>
                    <span className="shrink-0 text-xs text-neutral-500">
                      {tk.advisor_name} · {clockSince(tk.served_at, now)}
                      {board.canManage && tk.advisor_id && ["break", "off"].includes(statusOf.get(tk.advisor_id) ?? "") && (
                        <button type="button" disabled={!!busy} onClick={() => run(tk.id, () => takeBack(tk.id), "Back at the front of the queue.")} className="ms-2 font-semibold text-brand hover:underline disabled:opacity-50">
                          Back to the front
                        </button>
                      )}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>
      </div>

      {completing && (
        <CompleteDialog
          tk={completing.tk}
          parts={kind === "parts"}
          lounge={completing.lounge}
          onCancel={() => setCompleting(null)}
          onDone={async (wip) => {
            const { tk: { id }, lounge } = completing;
            setCompleting(null);
            await run(id, () => completeTicket(id, wip, lounge), lounge ? "In the lounge - you can serve the next customer." : "Completed.");
          }}
        />
      )}

      {heldQuick && (
        <OutOfTurnDialog
          held={heldQuick}
          busy={!!busy}
          onCancel={() => setHeldQuick(null)}
          onServe={(note) => {
            const h = heldQuick;
            setHeldQuick(null);
            void run("next", () => callNextCustomer(branch.id, kind, { ticketId: h.ticketId, note }), "Customer called.");
          }}
        />
      )}

      {handing && (
        <TransferDialog
          tk={handing}
          team={board.advisors.filter((m) => m.id !== board.me.id && m.id !== handing.advisor_id)}
          withCustomer={new Set(board.withCustomer)}
          busy={!!busy}
          onCancel={() => setHanding(null)}
          onManager={() => {
            const id = handing.id;
            setHanding(null);
            void run(id, () => transferToManager(id), "Handed to the manager.");
          }}
          onAdvisor={(toId, note) => {
            const id = handing.id;
            setHanding(null);
            void run(
              id,
              async () => {
                const r = await transferToAdvisor(id, toId, note);
                return r.error ? r : { ...r, error: undefined };
              },
              "Handed over.",
            );
          }}
        />
      )}

      {assigning && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" role="dialog" aria-modal="true">
          <div className="w-full max-w-sm space-y-4 rounded-2xl bg-white p-5 shadow-xl">
            <h2 className="text-lg font-semibold text-neutral-900">
              {assigning.ticket.ticket_number} to {board.advisors.find((a) => a.id === assigning.advisorId)?.name}
            </h2>
            <div className="grid gap-2">
              {[
                { urgent: true, title: "Urgent", text: "Served next by this advisor." },
                { urgent: false, title: "Normal turn", text: "Stays in line; only this advisor serves them." },
              ].map((o) => (
                <button
                  key={o.title}
                  type="button"
                  onClick={() => {
                    const x = assigning;
                    setAssigning(null);
                    void run(x.ticket.id, () => assignTicket(x.ticket.id, x.advisorId, o.urgent), o.urgent ? "Assigned - urgent." : "Reserved in normal turn.");
                  }}
                  className="rounded-xl border border-neutral-200 p-3 text-start hover:border-brand hover:bg-brand/5"
                >
                  <div className="font-semibold text-neutral-900">{o.title}</div>
                  <div className="text-sm text-neutral-500">{o.text}</div>
                </button>
              ))}
            </div>
            <button type="button" onClick={() => setAssigning(null)} className={`${ghost} w-full`}>
              Cancel
            </button>
          </div>
        </div>
      )}

      {message && (
        <div className={`fixed bottom-6 left-1/2 z-50 -translate-x-1/2 rounded-full px-4 py-2 text-sm font-medium text-white shadow-lg ${message.bad ? "bg-red-600" : "bg-neutral-900"}`} role="status">
          {message.text}
        </div>
      )}
    </div>
  );
}

function Session({
  tk,
  now,
  busy,
  onComplete,
  onLounge,
  onHold,
  onTransfer,
  onRecall,
  onCancelled,
  onCheck,
}: {
  tk: QueueTicket;
  now: number;
  busy: string | null;
  onComplete: () => void;
  onLounge: () => void;
  onHold: () => void;
  onTransfer: () => void;
  onRecall: () => void;
  onCancelled: () => void;
  onCheck: (ok: boolean) => void;
}) {
  const [notes, setNotes] = useState(tk.notes ?? "");
  const [saved, setSaved] = useState(true);
  const off = busy === tk.id;
  return (
    <div className="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-neutral-200/70 sm:p-6">
      <div className="mb-5 flex items-start justify-between gap-3">
        <div>
          <span className="text-xs font-bold uppercase tracking-widest text-brand">With you now</span>
          <h2 className="text-3xl font-bold text-neutral-900">{tk.ticket_number}</h2>
        </div>
        <div className="rounded-xl px-4 py-2 text-end ring-1 ring-brand/20">
          <div className="text-2xl font-bold tabular-nums text-brand">{clockSince(tk.served_at, now)}</div>
          <span className="text-[11px] uppercase tracking-wide text-neutral-500">Duration</span>
        </div>
      </div>
      {tk.appointment_unverified && (
        <div role="alert" className="mb-5 space-y-3 rounded-xl bg-amber-100 p-4 text-amber-950 ring-2 ring-amber-400">
          <div>
            <p className="text-base font-bold">⚠ Verify this customer&apos;s appointment</p>
            <p className="text-sm">
              The customer says they have an appointment today{tk.appointment_at && ` at ${apptTime(tk.appointment_at)}`}
              {tk.wip_number && ` (WIP ${tk.wip_number})`}, but it is not in the appointments sheet. Check it in the DMS.
            </p>
            <p className="mt-1 text-sm font-semibold" dir="rtl">
              يقول العميل إن لديه موعداً اليوم لكنه غير موجود في كشف المواعيد - يرجى التحقق منه.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button type="button" disabled={off} onClick={() => onCheck(true)} className={`${btn} bg-emerald-600 text-white hover:bg-emerald-700`}>
              ✓ Appointment verified
            </button>
            <button type="button" disabled={off} onClick={() => onCheck(false)} className={ghost}>
              No appointment - walk-in
            </button>
          </div>
        </div>
      )}
      {!tk.appointment_unverified && tk.appointment_checked_by && (
        <p className="mb-4 text-xs text-neutral-500">
          {tk.service_mode === "appointment" ? "Appointment verified" : "No appointment found"} - {tk.appointment_checked_by}
        </p>
      )}
      <div className="mb-5 grid gap-3 sm:grid-cols-2">
        <Info label="Customer" value={tk.customer_name} />
        <Info label="Service" value={serviceText(tk, "en")} />
        <Info label="Mobile" value={tk.mobile} ltr href={`tel:${tk.mobile}`} />
        {tk.appointment_at && <Info label="Appointment time" value={`${apptTime(tk.appointment_at)}${lateMinutes(tk) ? ` · came ${lateMinutes(tk)} min late` : ""}`} />}
        <Info
          label={tk.service_mode === "appointment" ? MODE_LABEL.appointment[0] : "Joined"}
          value={`${minutesSince(tk.queue_entry_at, now)} min ago${tk.wip_number ? ` · WIP ${tk.wip_number}` : ""}`}
        />
      </div>
      {tk.transferred_from_name && tk.transferred_from_id !== tk.advisor_id && (
        <div className="mb-5 rounded-xl bg-sky-50 p-3 text-sm text-sky-950 ring-1 ring-sky-200">
          <p className="font-semibold">
            🔀 Transferred to you by {tk.transferred_from_name}
            {tk.transferred_at && <span className="font-normal text-sky-800"> at {apptTime(tk.transferred_at)}</span>}
          </p>
          {tk.transfer_note && <p className="mt-1">“{tk.transfer_note}”</p>}
        </div>
      )}
      {tk.appointment_id && <AppointmentCard key={tk.appointment_id} tk={tk} />}
      {((tk.open_wips?.length ?? 0) > 0 || tk.wip_number) && <OpenWipsCard key={`w-${tk.id}`} tk={tk} />}
      {tk.service_mode !== "spare_parts" && <QcFindingsCard key={`qc-${tk.id}`} tk={tk} />}
      <CustomerAdded tk={tk} />
      <label className="mb-5 block">
        <span className="mb-1 flex items-center justify-between text-sm font-semibold text-neutral-800">
          Notes {!saved && <span className="text-xs font-normal text-neutral-400">saving…</span>}
        </span>
        <textarea
          value={notes}
          onChange={(e) => {
            setNotes(e.target.value);
            setSaved(false);
          }}
          onBlur={async () => {
            if (saved) return;
            await saveTicketNotes(tk.id, notes);
            setSaved(true);
          }}
          rows={3}
          placeholder="Service details or customer requests…"
          className="w-full resize-none rounded-xl border border-neutral-200 bg-white p-3 text-sm outline-none focus:border-brand"
        />
      </label>
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={onComplete} disabled={off} className={`${primary} flex-1 py-3 text-base`}>
          Complete
        </button>
        {tk.service_mode !== "spare_parts" && (
          <>
            <button type="button" onClick={onLounge} disabled={off} className={ghost} title="Done with you - the customer waits in the lounge for the car. Their waiting time shows on your desk.">
              🛋️ Waiting in lounge
            </button>
            <button type="button" onClick={onHold} disabled={off} className={ghost}>
              ⏸️ Hold
            </button>
            <button type="button" onClick={onTransfer} disabled={off} className={ghost}>
              🔀 Transfer
            </button>
          </>
        )}
        <button type="button" onClick={onRecall} disabled={off} className={ghost} title="Put the customer back at the end of the line">
          ↩ Back to queue
        </button>
        <button type="button" onClick={onCancelled} disabled={off} className={`${ghost} text-red-700`} title="The customer cancelled - nothing was done, no WIP">
          ✖ Customer cancelled
        </button>
      </div>
    </div>
  );
}

/** The only customer left is a Quick Service one that is another advisor's fair-share turn: serve anyway, saying why. */
function OutOfTurnDialog({ held, busy, onCancel, onServe }: { held: HeldQuick; busy: boolean; onCancel: () => void; onServe: (note: string) => void }) {
  const [sure, setSure] = useState(false);
  const [note, setNote] = useState("");
  const names = held.turnOf.map((t) => t.name).join(" / ");
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" role="dialog" aria-modal="true" aria-label="Another advisor's turn">
      <div className="w-full max-w-md space-y-4 rounded-2xl bg-white p-5 shadow-xl">
        <h2 className="text-lg font-semibold text-neutral-900">
          {held.ticketNumber} is {names}&apos;s turn
        </h2>
        <p className="text-sm text-neutral-600">
          Quick Service is shared fairly: {held.turnOf.map((t) => `${t.name} has had ${t.count}`).join(", ")} today, you have had {held.mine}. It is the only customer waiting.
        </p>
        <p className="text-sm text-neutral-600" dir="rtl">
          الخدمة السريعة توزع بالتساوي، والدور الآن على {names}.
        </p>
        <label className="flex items-start gap-2 rounded-xl bg-amber-50 p-3 text-sm font-semibold text-amber-950 ring-1 ring-amber-200">
          <input type="checkbox" checked={sure} onChange={(e) => setSure(e.target.checked)} className="mt-0.5 h-4 w-4" />
          <span>
            I confirm {names} is not available now, so I serve this customer.
            <span className="mt-0.5 block font-normal" dir="rtl">
              أؤكد أن {names} غير متاح الآن.
            </span>
          </span>
        </label>
        <label className="block">
          <span className="mb-1 block text-sm font-semibold text-neutral-800">Note (optional)</span>
          <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} placeholder="e.g. Omar is with a customer at the car" className="h-11 w-full rounded-lg border border-neutral-200 px-3 outline-none focus:border-brand" />
        </label>
        <p className="text-xs text-neutral-500">The reception manager and {names} will see that you served this customer, and your note.</p>
        <div className="flex gap-2">
          <button type="button" onClick={onCancel} className={`${ghost} flex-1`}>
            Cancel
          </button>
          <button type="button" disabled={!sure || busy} onClick={() => onServe(note)} className={`${primary} flex-1`}>
            Serve the customer
          </button>
        </div>
      </div>
    </div>
  );
}

/** Today's Quick Service customers served out of turn: the manager sees all, an advisor those that concern them. */
function OutOfTurnList({ list, meId, manager }: { list: OutOfTurn[]; meId: string; manager: boolean }) {
  return (
    <section className="rounded-2xl bg-amber-50 p-4 text-sm text-amber-950 ring-1 ring-amber-200">
      <h2 className="mb-2 font-semibold">Quick Service served out of turn today</h2>
      <ul className="space-y-1.5">
        {list.map((s, i) => (
          <li key={`${s.ticketNumber}-${i}`}>
            <strong>{s.ticketNumber}</strong> · {s.byId === meId ? "you served it" : `${s.by ?? "An advisor"} served it`}
            {s.turnOf.length > 0 && ` - it was ${s.turnOf.some((t) => t.id === meId) && !manager ? "your" : `${s.turnOf.map((t) => t.name).join(" / ")}'s`} turn`} · {apptTime(s.at)}
            {s.note && <span className="text-amber-800"> · “{s.note}”</span>}
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Hand the customer to another advisor of the branch (who is told by whom), or to the manager. */
function TransferDialog({
  tk,
  team,
  withCustomer,
  busy,
  onCancel,
  onManager,
  onAdvisor,
}: {
  tk: QueueTicket;
  team: DeskAdvisor[];
  withCustomer: Set<string>;
  busy: boolean;
  onCancel: () => void;
  onManager: () => void;
  onAdvisor: (id: string, note: string) => void;
}) {
  const [to, setTo] = useState("");
  const [note, setNote] = useState("");
  const here = team.filter((m) => m.presence.status === "available" || m.presence.status === "break");
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" role="dialog" aria-modal="true" aria-label={`Transfer ${tk.ticket_number}`}>
      <div className="w-full max-w-md space-y-4 rounded-2xl bg-white p-5 shadow-xl">
        <h2 className="text-lg font-semibold text-neutral-900">
          Transfer {tk.ticket_number} · {tk.customer_name}
        </h2>
        {here.length === 0 ? (
          <p className="rounded-lg bg-neutral-50 p-3 text-sm text-neutral-600">No other advisor is at the branch now.</p>
        ) : (
          <div className="grid gap-2">
            {here.map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => setTo(m.id)}
                className={`flex items-center justify-between rounded-xl border p-3 text-start ${to === m.id ? "border-brand bg-brand/5 ring-1 ring-brand" : "border-neutral-200 hover:border-brand"}`}
              >
                <span className="font-semibold text-neutral-900">{m.name}</span>
                <span className="text-xs text-neutral-500">{m.presence.status === "break" ? "On break - waits for them" : withCustomer.has(m.id) ? "With a customer - next for them" : "Available"}</span>
              </button>
            ))}
          </div>
        )}
        <label className="block">
          <span className="mb-1 block text-sm font-semibold text-neutral-800">Note for the advisor (optional)</span>
          <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} placeholder="e.g. Vehicle under warranty, needs a diagnosis" className="h-11 w-full rounded-lg border border-neutral-200 px-3 outline-none focus:border-brand" />
        </label>
        <p className="text-xs text-neutral-500">The advisor gets the customer at once if free; otherwise the customer waits for that advisor, first in their line (they may take them at once as well).</p>
        <div className="flex flex-wrap gap-2">
          <button type="button" disabled={!to || busy} onClick={() => onAdvisor(to, note)} className={`${primary} flex-1`}>
            Transfer
          </button>
          <button type="button" disabled={busy} onClick={onManager} className={ghost}>
            To manager
          </button>
          <button type="button" onClick={onCancel} className={ghost}>
            Cancel
          </button>
        </div>
      </div>
    </div>
  );
}

const day = (d: string | null) => (d ? new Date(`${d}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) : null);

/** The customer's open WIPs at the branch (today's DMS report), with their advisor: read once, when the customer is called. */
const FINDING_ANSWERS: { status: FindingStatus; label: string; cls: string }[] = [
  { status: "approved", label: "✓ Approved", cls: "bg-emerald-600 text-white hover:bg-emerald-700" },
  { status: "rejected", label: "✕ Rejected", cls: "bg-white text-red-700 ring-1 ring-red-200 hover:bg-red-50" },
  { status: "later", label: "Comes later", cls: "bg-white text-neutral-800 ring-1 ring-neutral-300 hover:bg-neutral-50" },
];

/** The items an earlier QC found need repair / replace on this customer's vehicle and the customer has not agreed yet. */
function QcFindingsCard({ tk }: { tk: QueueTicket }) {
  const [list, setList] = useState<QcFinding[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    ticketQcFindings(tk.id).then(
      (l) => live && setList(l),
      () => live && setList([])
    );
    return () => {
      live = false;
    };
  }, [tk.id]);
  if (!list?.length) return null;
  async function answer(f: QcFinding, status: FindingStatus) {
    setBusy(f.id);
    setError(null);
    const r = await answerQcFinding(f.id, status);
    setBusy(null);
    if (r.error) return setError(r.error);
    setList((l) => (l ?? []).map((x) => (x.id === f.id ? { ...x, status } : x)).filter((x) => x.status === "pending" || x.status === "later" || x.id === f.id));
  }
  return (
    <div className="mb-5 overflow-hidden rounded-2xl ring-1 ring-amber-300">
      <div className="bg-amber-100 px-4 py-2.5 text-sm font-semibold text-amber-900">🔧 QC found items to repair / replace on this vehicle</div>
      {error && <p className="bg-red-50 px-4 py-2 text-sm font-semibold text-red-700">{error}</p>}
      <div className="divide-y divide-amber-100 bg-white">
        {list.map((f) => (
          <div key={f.id} className="space-y-1.5 px-4 py-3 text-sm">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <span className="font-semibold text-neutral-900">{f.item}</span>
              <span className="text-xs text-neutral-500">
                WIP {f.wip ?? "—"}
                {f.model ? ` · ${f.model}` : ""} · {new Date(f.createdAt).toLocaleDateString("en-GB", { day: "2-digit", month: "short", timeZone: "Asia/Riyadh" })}
              </span>
            </div>
            {f.note && <p className="text-xs text-neutral-600">{f.note}</p>}
            <p className={`text-xs font-semibold ${f.status === "later" ? "text-sky-700" : f.status === "approved" ? "text-emerald-700" : f.status === "rejected" ? "text-red-700" : "text-amber-800"}`}>{FINDING_STATUS_LABEL[f.status]}{f.statusBy && f.status !== "pending" ? ` · ${f.statusBy}` : ""}</p>
            <div className="flex flex-wrap gap-1.5">
              {FINDING_ANSWERS.filter((a) => a.status !== f.status).map((a) => (
                <button key={a.status} type="button" disabled={busy === f.id} onClick={() => void answer(f, a.status)} className={`rounded-lg px-2.5 py-1.5 text-xs font-semibold disabled:opacity-50 ${a.cls}`}>
                  {a.label}
                </button>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function OpenWipsCard({ tk }: { tk: QueueTicket }) {
  const [state, setState] = useState<{ list: OpenWip[]; failed?: boolean } | null>(null);
  const [again, setAgain] = useState(0);
  useEffect(() => {
    let live = true;
    ticketOpenWips(tk.id).then(
      (list) => live && setState({ list }),
      () => live && setState({ list: [], failed: true })
    );
    return () => {
      live = false;
    };
  }, [tk.id, again]);
  if (state && !state.failed && state.list.length === 0) return null; // closed meanwhile
  return (
    <section className="mb-5 overflow-hidden rounded-xl ring-1 ring-violet-200">
      <div className="flex flex-wrap items-baseline justify-between gap-2 bg-violet-700 px-4 py-2.5 text-white">
        <h3 className="text-sm font-bold">
          Open WIP{(state?.list.length ?? 0) > 1 ? `s (${state!.list.length})` : ""}{" "}
          <span className="font-normal" dir="rtl">
            · أوامر عمل مفتوحة
          </span>
        </h3>
      </div>
      {!state ? (
        <p className="px-4 py-3 text-sm text-neutral-500">Loading the open WIPs…</p>
      ) : state.failed ? (
        <p className="px-4 py-3 text-sm text-red-700">
          Could not load the open WIPs.{" "}
          <button type="button" onClick={() => setAgain((n) => n + 1)} className="font-semibold underline">
            Try again
          </button>
        </p>
      ) : (
        <div className="divide-y divide-violet-100 bg-violet-50/40">
          {state.list.map((w) => {
            const rows: [string, string | null | undefined, boolean?][] = [
              ["WIP", w.wip, true],
              ["Service advisor", w.advisor],
              ["Status", w.status],
              ["Parts", w.partsStatus],
              ["Received", day(w.received)],
              ["Due out", day(w.dueOut)],
              ["Type", w.saleType],
              ["Vehicle", w.model],
              ["Plate", w.registration, true],
              ["VIN", w.vin, true],
              ["Mileage", w.mileage ? `${w.mileage.toLocaleString("en-US")} km` : null],
              ["Notes", w.notes.join(" · ") || null],
            ];
            return (
              <dl key={w.wip} className="grid gap-x-4 gap-y-2 px-4 py-3 text-sm sm:grid-cols-2">
                {rows
                  .filter(([, v]) => v)
                  .map(([l, v, ltr]) => (
                    <div key={l} className={l === "Notes" ? "sm:col-span-2" : ""}>
                      <dt className="text-xs text-neutral-500">{l}</dt>
                      <dd className="font-semibold break-words text-neutral-900">{ltr ? <bdi dir="ltr">{v}</bdi> : v}</dd>
                    </div>
                  ))}
              </dl>
            );
          })}
        </div>
      )}
    </section>
  );
}

/** The customer's appointment as it was booked, and the vehicle: read once, when the customer is called. */
function AppointmentCard({ tk }: { tk: QueueTicket }) {
  const [state, setState] = useState<{ a: TicketAppointment | null; failed?: boolean } | null>(null);
  const [again, setAgain] = useState(0);
  useEffect(() => {
    let live = true;
    ticketAppointment(tk.id).then(
      (a) => live && setState({ a }),
      () => live && setState({ a: null, failed: true })
    );
    return () => {
      live = false;
    };
  }, [tk.id, again]);
  if (state && !state.a && !state.failed) return null; // the appointment was removed meanwhile
  const a = state?.a;
  const rows: [string, string | null | undefined, boolean?][] = a
    ? [
        ["WIP", a.wip ?? (a.source === "manual" ? "Not given at booking" : null), !!a.wip],
        ["Vehicle", a.model],
        ["Plate", a.registration, true],
        ["VIN", a.vin, true],
        ["Mileage", a.mileage ? `${Number(a.mileage.replace(/\D/g, "")).toLocaleString("en-US")} km` : null],
        ["Booked for", a.description],
        ["Booked name", a.name && a.name.trim().toLowerCase() !== tk.customer_name.trim().toLowerCase() ? a.name : null],
        ["Booked mobile", a.mobile && a.mobile !== tk.mobile ? a.mobile : null, true],
        ["Service advisor booked", a.advisor],
        ["Appointment code", a.code, true],
        ["Status in DMS", a.source === "manual" ? null : a.status],
        ["Added by", a.source === "manual" && !a.byReception ? a.addedBy : null],
      ]
    : [];
  return (
    <section className="mb-5 overflow-hidden rounded-xl ring-1 ring-emerald-200">
      <div className="flex flex-wrap items-baseline justify-between gap-2 bg-emerald-600 px-4 py-2.5 text-white">
        <h3 className="text-sm font-bold">
          Appointment{" "}
          <span className="font-normal" dir="rtl">
            · موعد
          </span>
        </h3>
        {(a?.time || tk.appointment_at) && <span className="text-lg font-bold tabular-nums">{a?.time ?? apptTime(tk.appointment_at!)}</span>}
      </div>
      {a?.byReception && (
        <p className="flex items-center gap-2 border-b border-sky-200 bg-sky-50 px-4 py-2.5 text-sm font-semibold text-sky-900">
          <span aria-hidden>📞</span>
          Booked by the receptionist{a.addedBy ? ` - ${a.addedBy}` : ""}
          <span className="font-normal" dir="rtl">
            · حجز الاستقبال
          </span>
        </p>
      )}
      {!state ? (
        <p className="px-4 py-3 text-sm text-neutral-500">Loading the appointment…</p>
      ) : state.failed ? (
        <p className="px-4 py-3 text-sm text-red-700">
          Could not load the appointment.{" "}
          <button type="button" onClick={() => setAgain((n) => n + 1)} className="font-semibold underline">
            Try again
          </button>
        </p>
      ) : (
        <dl className="grid gap-x-4 gap-y-2 bg-emerald-50/40 px-4 py-3 text-sm sm:grid-cols-2">
          {rows
            .filter(([, v]) => v)
            .map(([l, v, ltr]) => (
              <div key={l} className={l === "Booked for" ? "sm:col-span-2" : ""}>
                <dt className="text-xs text-neutral-500">{l}</dt>
                <dd className="font-semibold break-words text-neutral-900">{ltr ? <bdi dir="ltr">{v}</bdi> : v}</dd>
              </div>
            ))}
        </dl>
      )}
    </section>
  );
}

const SERVICE_NAMES: Record<string, string> = { quick_service: "Quick Service", general_repair: "General Repair", vehicle_delivery: "Vehicle delivery" };
const listText = (v: unknown) => (Array.isArray(v) ? v.map((s) => SERVICE_NAMES[String(s)] ?? String(s)).join(" + ") : String(v ?? "—"));

/** What the customer changed at the kiosk from the appointment sheet, and their note for the advisor. */
function CustomerAdded({ tk, compact }: { tk: QueueTicket; compact?: boolean }) {
  const changes = tk.customer_changes ?? {};
  const keys = Object.keys(changes);
  if (!tk.customer_note && !keys.length) return null;
  if (compact)
    return (
      <div className="mt-1 flex flex-wrap gap-1.5 text-[11px]">
        {keys.length > 0 && <span className="rounded-full bg-amber-100 px-2 py-0.5 font-medium text-amber-800">✏️ Changed by customer</span>}
        {tk.customer_note && <span className="rounded-full bg-sky-100 px-2 py-0.5 font-medium text-sky-800">📝 Has a note</span>}
      </div>
    );
  return (
    <div className="mb-5 space-y-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-950">
      <p className="font-semibold">From the customer at the kiosk</p>
      {changes.services && (
        <p>
          Service changed: <s className="opacity-70">{listText(changes.services.from)}</s> → <strong>{listText(changes.services.to)}</strong>
        </p>
      )}
      {changes.name && (
        <p>
          Name changed: <s className="opacity-70">{String(changes.name.from)}</s> → <strong>{String(changes.name.to)}</strong>
        </p>
      )}
      {tk.customer_note && (
        <p>
          📝 <strong>Note:</strong> {tk.customer_note}
        </p>
      )}
    </div>
  );
}

function Info({ label, value, ltr, href }: { label: string; value: string; ltr?: boolean; href?: string }) {
  return (
    <div className="rounded-xl bg-neutral-50 p-3">
      <div className="text-xs text-neutral-500">{label}</div>
      {href ? (
        <a href={href} className="font-semibold text-neutral-900 underline-offset-2 hover:underline" dir={ltr ? "ltr" : undefined}>
          {value}
        </a>
      ) : (
        <div className="font-semibold text-neutral-900" dir={ltr ? "ltr" : undefined}>
          {value}
        </div>
      )}
    </div>
  );
}

function CompleteDialog({ tk, parts, lounge = false, onCancel, onDone }: { tk: QueueTicket; parts: boolean; lounge?: boolean; onCancel: () => void; onDone: (wip: string) => void }) {
  const [wip, setWip] = useState(tk.wip_number ?? "");
  // The WIP may be added later (the job card is not opened yet); when typed it has 5 digits.
  const wipOk = parts || !wip.trim() || /^\d{5}$/.test(wip.trim());
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" role="dialog" aria-modal="true">
      <div className="w-full max-w-sm rounded-2xl bg-white p-5 shadow-xl">
        <h2 className="text-lg font-semibold text-neutral-900">{lounge ? `${tk.ticket_number} waits in the lounge` : `Complete ${tk.ticket_number}`}</h2>
        {lounge && <p className="mt-1 text-sm text-neutral-500">You are done with the customer and can serve the next one. They stay on your desk, with their waiting time, until the car is handed over.</p>}
        {parts ? (
          <p className="mt-1 text-sm text-neutral-500">Mark this parts request as done.</p>
        ) : (
          <>
            <p className="mt-1 text-sm text-neutral-500">The WIP number of this job (5 digits). No job card yet? Leave it empty and add it later from &quot;WIP number to add&quot; on your desk.</p>
            <input value={wip} onChange={(e) => setWip(e.target.value.replace(/\D/g, "").slice(0, 5))} dir="ltr" inputMode="numeric" placeholder="WIP number" className="mt-3 h-11 w-full rounded-lg border border-neutral-200 px-3 outline-none focus:border-brand" autoFocus />
          </>
        )}
        <div className="mt-5 flex gap-2">
          <button type="button" onClick={onCancel} className={`${ghost} flex-1`}>
            Cancel
          </button>
          <button type="button" disabled={!wipOk} onClick={() => onDone(wip.trim())} className={`${primary} flex-1 disabled:opacity-40`}>
            {lounge ? "To the lounge" : "Complete"}
          </button>
        </div>
      </div>
    </div>
  );
}

/** "Customer cancelled": confirm, with an optional reason. null = not cancelled. */
function askCancel(tk: QueueTicket): string | null {
  const why = window.prompt(`${tk.ticket_number} · ${tk.customer_name}\nThe customer cancelled and nothing was done (no WIP).\nReason (optional):`, "");
  return why === null ? null : why;
}

/** A customer completed without the WIP number: type it once the job card is opened (or mark that they cancelled). */
function WipPendingRow({
  tk,
  manager,
  busy,
  canEdit,
  onSave,
  onCancelled,
}: {
  tk: QueueTicket;
  manager: boolean;
  busy: boolean;
  canEdit: boolean;
  onSave: (wip: string) => void;
  onCancelled: () => void;
}) {
  const [wip, setWip] = useState("");
  const ok = /^\d{5}$/.test(wip);
  return (
    <li className="flex flex-wrap items-center gap-2 rounded-xl bg-orange-50/60 p-3 ring-1 ring-orange-200">
      <div className="min-w-0 flex-1 text-sm">
        <div className="truncate font-semibold text-neutral-900">
          {tk.ticket_number} · {tk.customer_name}
        </div>
        <div className="text-xs text-neutral-500">
          {serviceText(tk, "en")}
          {tk.mobile && <span dir="ltr"> · {tk.mobile}</span>}
          {manager && tk.advisor_name && ` · ${tk.advisor_name}`}
          {tk.closed_at && ` · completed ${new Date(tk.closed_at).toLocaleString("en-GB", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "Asia/Riyadh" })}`}
        </div>
      </div>
      {canEdit && (
        <form
          className="flex shrink-0 items-center gap-1.5"
          onSubmit={(e) => {
            e.preventDefault();
            if (ok) onSave(wip);
          }}
        >
          <input value={wip} onChange={(e) => setWip(e.target.value.replace(/\D/g, "").slice(0, 5))} dir="ltr" inputMode="numeric" placeholder="WIP" className="h-9 w-24 rounded-lg border border-neutral-200 bg-white px-2 text-sm outline-none focus:border-brand" />
          <button type="submit" disabled={!ok || busy} className="h-9 rounded-lg bg-brand px-3 text-xs font-semibold text-white hover:bg-brand-dark disabled:opacity-40">
            Save
          </button>
          <button type="button" disabled={busy} onClick={onCancelled} className="h-9 rounded-lg px-2 text-xs font-semibold text-red-700 hover:bg-red-50 disabled:opacity-40" title="The customer cancelled - nothing was done, no WIP">
            Cancelled
          </button>
        </form>
      )}
    </li>
  );
}
