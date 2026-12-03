"use client";

import { useCallback, useRef, useState } from "react";
import QRCode from "qrcode";
import { addCustomer, cancelAdded, getReceptionBoard, type ReceptionBoard } from "@/app/actions/queue-reception";
import { checkExistingTicket, knownCustomerName, lookupAppointment, rejoinHeldTicket, type AppointmentInfo } from "@/app/actions/queue-public";
import { MODE_LABEL, SPARE_PARTS_OPEN, WIP_LABEL, minutesSince, quickOnlyServices, serviceText, type QueueTicket, type ServiceMode, type WipServiceType } from "@/lib/queue/core";
import { canJoin, receivingText } from "@/lib/queue/hours";
import { usePolling, useQueueLang } from "./alerts";
import { QIcon, type QIconName } from "./icons";
import { Spinner } from "./public-shell";

const MODES: { value: ServiceMode; icon: QIconName }[] = [
  { value: "walk_in", icon: "walkin" },
  { value: "appointment", icon: "calendar" },
  { value: "inquiry", icon: "question" },
  ...(SPARE_PARTS_OPEN ? [{ value: "spare_parts" as const, icon: "parts" as const }] : []),
];
const WIPS: WipServiceType[] = ["quick_service", "general_repair", "vehicle_delivery"];
const card = "rounded-2xl bg-white p-5 shadow-sm ring-1 ring-neutral-200/70";
const field = "h-12 w-full rounded-xl border border-neutral-200 bg-white px-4 text-base outline-none focus:border-brand";

type Existing = { type: "active" | "held"; id: string; ticketNumber: string };

/** The reception screen: mobile, name and service on one page; the ticket number (and its QR code) to give the customer. */
export function ReceptionDesk({ branch, canAdd, initial }: { branch: { id: string; open: boolean; quickOnly?: boolean }; canAdd: boolean; initial: ReceptionBoard }) {
  const { lang, toggle, t, dir } = useQueueLang();
  const label = (p: [string, string]) => t(p[0], p[1]);
  const [board, setBoard] = useState(initial);
  const [mobile, setMobile] = useState("");
  const [name, setName] = useState("");
  const [mode, setMode] = useState<ServiceMode | null>(null);
  const [services, setServices] = useState<WipServiceType[]>([]);
  const [wip, setWip] = useState("");
  const [apptTime, setApptTime] = useState("");
  const [note, setNote] = useState("");
  const [appt, setAppt] = useState<{ today: boolean; info: AppointmentInfo } | null>(null);
  const [existing, setExisting] = useState<Existing | null>(null);
  const [looking, setLooking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<{ number: string; name: string; qr: string } | null>(null);
  const asked = useRef("");

  const refresh = useCallback(async () => {
    const b = await getReceptionBoard(branch.id);
    if (!("error" in b)) setBoard(b);
  }, [branch.id]);
  usePolling(refresh, 5000);

  const valid = /^5\d{8}$/.test(mobile);
  const needsService = mode === "walk_in" || mode === "appointment";
  const closed = !branch.open || !canJoin(board.receiving);
  const clock = (hm: string | null) => (hm ? hm : "");

  function reset() {
    asked.current = "";
    setMobile("");
    setName("");
    setMode(null);
    setServices([]);
    setWip("");
    setApptTime("");
    setNote("");
    setAppt(null);
    setExisting(null);
    setError(null);
  }

  function fromSheet(info: AppointmentInfo, today: boolean) {
    setAppt({ today, info });
    if (info.name) setName((n) => n || info.name!);
    setServices(quickOnlyServices(info.services, !!branch.quickOnly));
    setMode(today ? "appointment" : "walk_in");
  }

  /** The moment the mobile is complete: the customer's appointment, name and any ticket they already have. */
  async function onMobile(raw: string) {
    const m = raw.replace(/\D/g, "").replace(/^(00966|966)/, "").replace(/^0+/, "").slice(0, 9);
    setMobile(m);
    if (!/^5\d{8}$/.test(m) || asked.current === m) return;
    // Another number: nothing of the customer before stays.
    if (asked.current) {
      setName("");
      setMode(null);
      setServices([]);
      setAppt(null);
    }
    asked.current = m;
    setExisting(null);
    setLooking(true);
    const [found, match, known] = await Promise.all([checkExistingTicket(branch.id, m), lookupAppointment(branch.id, m), knownCustomerName(m)]);
    if (asked.current !== m) return;
    setLooking(false);
    setExisting(found);
    if (match.status !== "none") fromSheet(match, match.status === "today");
    else if (known) setName((n) => n || known);
  }

  async function findWip() {
    setLooking(true);
    const m = await lookupAppointment(branch.id, mobile, wip);
    setLooking(false);
    if (m.status === "today") return fromSheet(m, true);
    if (m.status === "other_day") return fromSheet(m, false);
    setError(t("Not in the appointments sheet. Enter the appointment time below - the advisor will verify it - or add the customer as a walk-in.", "غير موجود في كشف المواعيد. أدخل وقت الموعد أدناه ليتحقق منه المستشار، أو أضف العميل بدون موعد."));
  }

  async function finish(id: string, number: string, who: string) {
    const qr = await QRCode.toDataURL(`${location.origin}/q/t/${id}`, { margin: 1, width: 360 }).catch(() => "");
    setDone({ number, name: who, qr });
    reset();
    await refresh();
  }

  async function submit() {
    if (!mode || busy) return;
    setBusy(true);
    setError(null);
    try {
      const r = await addCustomer({ branchId: branch.id, name, mobile, mode, services: needsService ? services : [], wipNumber: appt?.today ? appt.info.wip : wip, appointmentTime: mode === "appointment" && !appt ? apptTime : null, note });
      if (r.id) await finish(r.id, r.ticketNumber ?? "", name.trim());
      else setError(r.error ?? t("Something went wrong.", "حدث خطأ."));
    } catch {
      setError(t("No connection - try again.", "لا يوجد اتصال - حاول مرة أخرى."));
    } finally {
      setBusy(false);
    }
  }

  async function rejoin(e: Existing) {
    setBusy(true);
    const r = await rejoinHeldTicket(e.id);
    setBusy(false);
    if (r.ok) await finish(e.id, e.ticketNumber, name.trim());
    else setError(r.error ?? null);
  }

  async function cancel(tk: QueueTicket) {
    if (!window.confirm(t(`Remove ${tk.ticket_number} (${tk.customer_name}) from the queue?`, `حذف ${tk.ticket_number} (${tk.customer_name}) من الطابور؟`))) return;
    const r = await cancelAdded(branch.id, tk.id);
    if (r.error) setError(r.error);
    await refresh();
  }

  const toggleService = (s: WipServiceType) =>
    setServices((l) => (s === "vehicle_delivery" ? (l.includes(s) ? [] : [s]) : l.includes(s) ? l.filter((x) => x !== s) : [...l.filter((x) => x !== "vehicle_delivery"), s]));
  const choice = (on: boolean) => `flex min-h-14 items-center gap-2.5 rounded-xl px-3 py-2 text-start text-sm font-semibold ring-1 transition ${on ? "bg-brand/5 text-neutral-900 ring-2 ring-brand" : "bg-white text-neutral-800 ring-black/10 hover:ring-black/25"}`;

  const list = (rows: QueueTicket[]) => (
    <ol className="divide-y divide-neutral-100 text-sm">
      {rows.map((tk, i) => (
        <li key={tk.id} className="flex items-center gap-3 py-2">
          <span className="w-6 shrink-0 text-center text-xs tabular-nums text-neutral-400">{i + 1}</span>
          <span className="w-16 shrink-0 font-bold text-neutral-900" dir="ltr">{tk.ticket_number}</span>
          <span className="min-w-0 flex-1">
            <span className="block truncate font-medium text-neutral-900">{tk.customer_name}</span>
            <span className="block truncate text-xs text-neutral-500">
              {serviceText(tk, lang)} · {minutesSince(tk.queue_entry_at)} {t("min", "د")}
            </span>
          </span>
          {tk.added_by && canAdd && (
            <button type="button" onClick={() => void cancel(tk)} className="shrink-0 text-xs font-semibold text-neutral-500 hover:text-red-600">
              {t("Remove", "حذف")}
            </button>
          )}
        </li>
      ))}
    </ol>
  );

  return (
    <div dir={dir} lang={lang} className="space-y-5">
      <div className={`${card} flex flex-wrap items-center justify-between gap-3 py-3 text-sm`}>
        <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-neutral-600">
          <span className={`font-semibold ${closed ? "text-red-700" : "text-emerald-700"}`}>{branch.open ? receivingText(board.receiving, lang) : t("The queue is not taking new customers", "الطابور لا يستقبل عملاء جدد")}</span>
          <span>
            {t("Service advisors available", "مستشارو الخدمة المتاحون")}: <b className="text-neutral-900">{board.available.service}</b>
          </span>
          {SPARE_PARTS_OPEN && (
            <span>
              {t("Parts advisors available", "مستشارو القطع المتاحون")}: <b className="text-neutral-900">{board.available.parts}</b>
            </span>
          )}
        </div>
        <button type="button" onClick={toggle} aria-label="Language" className="rounded-full bg-neutral-100 px-3 py-1 font-semibold text-neutral-800 hover:bg-neutral-200">
          {lang === "en" ? "ع" : "EN"}
        </button>
      </div>

      <div className="grid gap-5 lg:grid-cols-12">
        <section className={`${card} lg:col-span-7`}>
          {done ? (
            <div className="flex flex-col items-center gap-3 py-4 text-center">
              <p className="text-sm font-semibold text-emerald-700">✓ {t("Added to the queue", "تمت الإضافة إلى الطابور")}</p>
              <p className="text-6xl font-bold tracking-tight text-neutral-900" dir="ltr">{done.number}</p>
              {done.name && <p className="text-lg text-neutral-700">{done.name}</p>}
              {done.qr && (
                <>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={done.qr} alt={t("QR code of the ticket", "رمز QR للتذكرة")} className="h-44 w-44" />
                  <p className="max-w-xs text-sm text-neutral-500">{t("The customer can scan this to follow their turn on their phone.", "يمكن للعميل مسح الرمز لمتابعة دوره من جواله.")}</p>
                </>
              )}
              <button type="button" onClick={() => setDone(null)} autoFocus className="mt-2 w-full max-w-sm rounded-xl bg-brand px-6 py-4 text-base font-bold text-white hover:bg-brand-dark">
                {t("Next customer", "العميل التالي")}
              </button>
            </div>
          ) : (
            <form
              className="space-y-5"
              onSubmit={(e) => {
                e.preventDefault();
                void submit();
              }}
            >
              <h2 className="text-lg font-semibold text-neutral-900">{t("Add a customer", "إضافة عميل")}</h2>
              <label className="block">
                <span className="mb-1 block text-sm font-semibold text-neutral-700">{t("Mobile", "الجوال")}</span>
                <span className="flex h-14 items-center rounded-xl border border-neutral-200 px-4 focus-within:border-brand" dir="ltr">
                  <span className="text-neutral-500">+966</span>
                  <input value={mobile} onChange={(e) => void onMobile(e.target.value)} inputMode="numeric" autoComplete="off" autoFocus placeholder="5XXXXXXXX" className="ms-3 min-w-0 flex-1 bg-transparent text-xl font-semibold tracking-widest outline-none placeholder:text-neutral-300" />
                  {looking && <Spinner />}
                </span>
              </label>

              {existing && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-amber-50 p-3 text-sm text-amber-900 ring-1 ring-amber-200">
                  <span>
                    {existing.type === "held"
                      ? t(`Has ticket ${existing.ticketNumber} on hold.`, `لديه تذكرة معلّقة ${existing.ticketNumber}.`)
                      : t(`Already in the queue with ticket ${existing.ticketNumber}.`, `موجود في الطابور بالتذكرة ${existing.ticketNumber}.`)}
                  </span>
                  <button type="button" disabled={busy || !canAdd} onClick={() => (existing.type === "held" ? void rejoin(existing) : void finish(existing.id, existing.ticketNumber, name.trim()))} className="font-semibold underline disabled:opacity-50">
                    {existing.type === "held" ? t("Put back in the queue", "إعادته للطابور") : t("Show this ticket", "عرض التذكرة")}
                  </button>
                </div>
              )}
              {appt && (
                <p className={`rounded-xl p-3 text-sm font-medium ${appt.today ? "bg-emerald-50 text-emerald-800 ring-1 ring-emerald-200" : "bg-amber-50 text-amber-900 ring-1 ring-amber-200"}`}>
                  {appt.today
                    ? t(`Appointment today ${clock(appt.info.time)} · WIP ${appt.info.wip}`, `موعد اليوم ${clock(appt.info.time)} · WIP ${appt.info.wip}`)
                    : t(`The appointment is on ${appt.info.date} - today as a walk-in.`, `الموعد بتاريخ ${appt.info.date} - اليوم بدون موعد.`)}
                  {appt.info.model && ` · ${appt.info.model}`}
                </p>
              )}

              <label className="block">
                <span className="mb-1 block text-sm font-semibold text-neutral-700">{t("Name", "الاسم")}</span>
                <input value={name} onChange={(e) => setName(e.target.value)} maxLength={80} autoComplete="off" className={field} />
              </label>

              <div>
                <span className="mb-1 block text-sm font-semibold text-neutral-700">{t("Visit", "الزيارة")}</span>
                <div className="grid grid-cols-2 gap-2 xl:grid-cols-4">
                  {MODES.map((m) => (
                    <button
                      key={m.value}
                      type="button"
                      aria-pressed={mode === m.value}
                      onClick={() => {
                        setMode(m.value);
                        setError(null);
                        if (m.value === "inquiry" || m.value === "spare_parts") setServices([]);
                      }}
                      className={choice(mode === m.value)}
                    >
                      <QIcon name={m.icon} className="h-5 w-5 shrink-0 text-brand" />
                      {label(MODE_LABEL[m.value])}
                    </button>
                  ))}
                </div>
              </div>

              {mode === "appointment" && !appt?.today && (
                <div className="space-y-2 rounded-xl bg-neutral-50 p-3">
                  <p className="text-sm text-neutral-600">{t("No appointment today for this mobile. Type the WIP number (5 digits) to find it.", "لا يوجد موعد اليوم لهذا الجوال. اكتب رقم WIP (5 أرقام) للبحث.")}</p>
                  <div className="flex gap-2">
                    <input value={wip} onChange={(e) => setWip(e.target.value.replace(/\D/g, "").slice(0, 5))} inputMode="numeric" dir="ltr" placeholder="WIP" className={field} />
                    <button type="button" disabled={wip.length !== 5 || !valid || looking} onClick={() => void findWip()} className="shrink-0 rounded-xl bg-neutral-900 px-5 font-semibold text-white disabled:opacity-40">
                      {t("Find", "بحث")}
                    </button>
                  </div>
                  {!appt && (
                    <label className="block">
                      <span className="mb-1 block text-sm font-semibold text-neutral-700">{t("Not found? Appointment time today (the advisor verifies it)", "غير موجود؟ وقت الموعد اليوم (يتحقق منه المستشار)")}</span>
                      <input type="time" value={apptTime} onChange={(e) => setApptTime(e.target.value)} dir="ltr" className={field} />
                    </label>
                  )}
                </div>
              )}

              {needsService && (
                <div>
                  <span className="mb-1 block text-sm font-semibold text-neutral-700">{t("Service (one or more)", "الخدمة (واحدة أو أكثر)")}</span>
                  <div className="grid gap-2 sm:grid-cols-3">
                    {WIPS.filter((s) => !(branch.quickOnly && s === "general_repair")).map((s) => (
                      <button key={s} type="button" aria-pressed={services.includes(s)} onClick={() => toggleService(s)} className={choice(services.includes(s))}>
                        {label(WIP_LABEL[s])}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <label className="block">
                <span className="mb-1 block text-sm font-semibold text-neutral-700">{t("Note for the advisor (optional)", "ملاحظة للمستشار (اختياري)")}</span>
                <input value={note} onChange={(e) => setNote(e.target.value.slice(0, 500))} className={field} />
              </label>

              {error && <p className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</p>}
              <p className="text-xs text-neutral-500">
                {t("Tell the customer: their name, mobile and visit details are used by MG and its service partners for the visit.", "أخبر العميل: يُستخدم اسمه وجواله وبيانات زيارته من قبل إم جي وشركائها لإدارة الزيارة.")}
              </p>
              <div className="grid grid-cols-[2fr_1fr] gap-2">
                <button
                  type="submit"
                  disabled={!canAdd || busy || closed || looking || !valid || !name.trim() || !mode || (needsService && !services.length) || (mode === "appointment" && !appt?.today && (!!appt || !apptTime || wip.length !== 5))}
                  className="flex items-center justify-center gap-2 rounded-xl bg-brand px-6 py-4 text-base font-bold text-white hover:bg-brand-dark disabled:bg-neutral-300"
                >
                  {busy && <Spinner />} {t("Add to the queue", "إضافة إلى الطابور")}
                </button>
                <button type="button" onClick={reset} className="rounded-xl bg-neutral-100 px-4 py-4 font-semibold text-neutral-800 hover:bg-neutral-200">
                  {t("Clear", "مسح")}
                </button>
              </div>
            </form>
          )}
        </section>

        <section className="space-y-5 lg:col-span-5">
          <div className={card}>
            <h2 className="mb-1 flex justify-between text-sm font-semibold text-neutral-900">
              {t("Waiting - service", "بالانتظار - الخدمة")} <span className="text-brand">{board.service.length}</span>
            </h2>
            {board.service.length ? list(board.service) : <p className="py-4 text-center text-sm text-neutral-400">{t("No one waiting.", "لا يوجد أحد بالانتظار.")}</p>}
          </div>
          {board.parts.length > 0 && (
            <div className={card}>
              <h2 className="mb-1 flex justify-between text-sm font-semibold text-neutral-900">
                {t("Waiting - spare parts", "بالانتظار - قطع الغيار")} <span className="text-brand">{board.parts.length}</span>
              </h2>
              {list(board.parts)}
            </div>
          )}
          {board.serving.length > 0 && (
            <div className={card}>
              <h2 className="mb-1 text-sm font-semibold text-neutral-900">{t("With an advisor now", "مع المستشار الآن")}</h2>
              <ul className="divide-y divide-neutral-100 text-sm">
                {board.serving.map((tk) => (
                  <li key={tk.id} className="flex justify-between gap-3 py-2">
                    <span className="truncate">
                      <b dir="ltr">{tk.ticket_number}</b> · {tk.customer_name}
                    </span>
                    <span className="shrink-0 text-xs text-neutral-500">{tk.advisor_name}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
