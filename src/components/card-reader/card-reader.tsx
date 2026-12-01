"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import QRCode from "qrcode";
import { cardScanPhoto, deleteCardScan, myCardScans, saveCardScan, updateCardScan, type CardScan } from "@/app/actions/card-scans";
import { usePolling } from "@/components/queue/alerts";
import type { CardFields } from "@/lib/card-reader";
import { vinCheckOk } from "@/components/courtesy/registration-ocr";

const clock = (iso: string) => new Date(iso).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Riyadh" });

/** Copies from the window the button is in (the page, or the small window on top). */
async function copyText(v: string, doc: Document) {
  try {
    await doc.defaultView!.navigator.clipboard.writeText(v);
  } catch {
    const t = doc.createElement("textarea");
    t.value = v;
    doc.body.appendChild(t);
    t.select();
    doc.execCommand("copy");
    t.remove();
  }
}

function Field({ label, ar, value, note, mono, canEdit, onChange, onDone }: { label: string; ar: string; value: string; note: string | null; mono?: boolean; canEdit: boolean; onChange: (v: string) => void; onDone: () => void }) {
  const [copied, setCopied] = useState(false);
  return (
    <div>
      <div className="mb-1 flex justify-between text-xs font-semibold text-neutral-500">
        <span>{label}</span>
        <span dir="rtl">{ar}</span>
      </div>
      <div className="flex items-stretch gap-2">
        <input
          aria-label={label}
          dir="ltr"
          value={value}
          readOnly={!canEdit}
          placeholder="Not read"
          onChange={(e) => onChange(e.target.value.toUpperCase())}
          onBlur={onDone}
          className={`min-w-0 flex-1 rounded-xl border-2 px-3 py-2.5 text-xl font-bold text-neutral-900 ${mono ? "font-mono tracking-tight" : "tracking-wide"} ${note ? "border-amber-400 bg-amber-50" : "border-neutral-200 bg-white"}`}
        />
        <button
          type="button"
          disabled={!value}
          onClick={async (e) => {
            await copyText(value, e.currentTarget.ownerDocument);
            setCopied(true);
            setTimeout(() => setCopied(false), 1500);
          }}
          aria-label={`Copy ${label}`}
          className={`w-24 shrink-0 rounded-xl text-base font-bold text-white transition disabled:opacity-30 ${copied ? "bg-emerald-600" : "bg-brand"}`}
        >
          {copied ? "Copied ✓" : "Copy"}
        </button>
      </div>
      {note && <p className="mt-1 text-xs font-semibold text-amber-800">{note}</p>}
    </div>
  );
}

/** The VIN and the plate of one card, each with its Copy button. */
function ScanBox({ scan, canEdit, onChanged }: { scan: CardScan; canEdit: boolean; onChanged: (f: CardFields) => void }) {
  const [f, setF] = useState<CardFields>(scan.fields);
  const unsure = f.check.split(" ");
  const set = (k: "vin" | "plate", v: string) => setF((c) => ({ ...c, [k]: v, check: c.check.split(" ").filter((x) => x !== k).join(" ") }));
  const save = () => {
    if (!canEdit || (f.vin === scan.fields.vin && f.plate === scan.fields.plate)) return;
    onChanged(f);
    void updateCardScan(scan.id, f);
  };
  const vinNote = !f.vin ? "Not read - type it or take the photo again." : f.vin.length !== 17 ? `${f.vin.length} of 17 characters` : unsure.includes("vin") || !vinCheckOk(f.vin) ? "Check it against the card." : null;
  const plateNote = !f.plate ? "Not read - type it." : unsure.includes("plate") ? "Check it against the card." : null;
  return (
    <div className="space-y-3">
      <Field label="VIN" ar="رقم الهيكل" mono value={f.vin} note={vinNote} canEdit={canEdit} onChange={(v) => set("vin", v.replace(/[^A-Z0-9]/g, "").slice(0, 17))} onDone={save} />
      <Field label="Plate" ar="رقم اللوحة" value={f.plate} note={plateNote} canEdit={canEdit} onChange={(v) => set("plate", v.slice(0, 12))} onDone={save} />
      {f.model && <p className="text-sm text-neutral-600">{f.model}</p>}
    </div>
  );
}

/** The card's photo, to check the reading against. */
function CardPhoto({ id }: { id: string }) {
  const [photo, setPhoto] = useState<string | null | undefined>(undefined);
  useEffect(() => {
    let on = true;
    cardScanPhoto(id).then(
      (p) => on && setPhoto(p),
      () => on && setPhoto(null),
    );
    return () => {
      on = false;
    };
  }, [id]);
  if (photo === undefined) return <div className="h-40 animate-pulse rounded-xl bg-neutral-100" />;
  if (!photo) return null;
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={`data:image/jpeg;base64,${photo}`} alt="Registration card" className="max-h-64 w-full rounded-xl bg-neutral-50 object-contain" />;
}

type TopWindow = Window & typeof globalThis;
/** A small window that stays on top of the other programs (Chrome / Edge), or else an ordinary small window. */
async function openTop(): Promise<TopWindow | null> {
  const api = (window as unknown as { documentPictureInPicture?: { requestWindow: (o: { width: number; height: number }) => Promise<TopWindow> } }).documentPictureInPicture;
  const w = api ? await api.requestWindow({ width: 400, height: 330 }) : (window.open("", "card-reader", "popup,width=400,height=360") as TopWindow | null);
  if (!w) return null;
  for (const el of document.querySelectorAll('style, link[rel="stylesheet"]')) w.document.head.appendChild(el.cloneNode(true));
  w.document.documentElement.className = document.documentElement.className;
  w.document.title = "Card Reader";
  w.document.body.style.cssText = "margin:0;background:#fff";
  return w;
}

/** One page for both: the phone takes the photo and reads it; on the PC (same account) it pops up, ready to copy. */
export function CardReader({ initial, canEdit }: { initial: CardScan[]; canEdit: boolean }) {
  const [scans, setScans] = useState(initial);
  const [popup, setPopup] = useState<string | null>(null);
  const [top, setTop] = useState<TopWindow | null>(null);
  const [busy, setBusy] = useState<"read" | "send" | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [qr, setQr] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const seen = useRef(new Set(initial.map((s) => s.id)));

  const refresh = useCallback(async () => {
    try {
      const list = await myCardScans();
      setScans(list);
      const fresh = list.find((s) => !seen.current.has(s.id));
      list.forEach((s) => seen.current.add(s.id));
      if (fresh) setPopup(fresh.id);
    } catch {
      // no connection: the next try
    }
  }, []);
  usePolling(refresh, 3000, !top);

  // While the small window is open its own clock is used: the page behind may be in the background, where clocks are slowed.
  useEffect(() => {
    if (!top) return;
    let waiting = false;
    const id = top.setInterval(async () => {
      if (waiting) return;
      waiting = true;
      await refresh();
      waiting = false;
    }, 3000);
    const gone = () => setTop(null);
    top.addEventListener("pagehide", gone);
    return () => {
      top.clearInterval(id);
      top.removeEventListener("pagehide", gone);
    };
  }, [top, refresh]);

  useEffect(() => {
    // The phone gets the reader ready; the PC shows a code to open this page on the phone.
    if (matchMedia("(pointer: coarse)").matches) void import("./read-card").then((m) => m.warmReader());
    QRCode.toDataURL(location.href.split("#")[0], { margin: 1, width: 280 }).then(setQr, () => undefined);
  }, []);

  async function take(file: File | undefined) {
    if (!file || busy) return;
    setNote(null);
    setBusy("read");
    try {
      const { readCard } = await import("./read-card");
      const { fields, photo } = await readCard(file);
      if (!fields.vin && !fields.plate) {
        setNote("The VIN was not found. Take it again: the card flat, filling the picture, in good light without a reflection. · لم يتم العثور على رقم الهيكل، أعد التصوير.");
        return;
      }
      setBusy("send");
      const r = await saveCardScan(fields, photo);
      if (r.error) setNote(r.error);
      await refresh();
    } catch {
      setNote("The photo could not be read - try again. · تعذرت القراءة، حاول مرة أخرى.");
    } finally {
      setBusy(null);
      if (input.current) input.current.value = "";
    }
  }

  const changed = (id: string) => (f: CardFields) => setScans((l) => l.map((x) => (x.id === id ? { ...x, fields: f } : x)));
  const shown = scans.find((s) => s.id === popup);
  const latest = scans[0];

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <section className="flex flex-wrap items-center gap-5 rounded-2xl bg-white p-4 shadow-sm ring-1 ring-neutral-200/70 sm:p-5">
        <div className="min-w-0 flex-1 space-y-3">
          <h1 className="text-xl font-bold text-neutral-900">
            Card Reader <span className="ms-1 font-normal text-neutral-500">قارئ الاستمارة</span>
          </h1>
          <p className="text-neutral-600">Photograph the registration card with your phone. The VIN and plate pop up on your PC, ready to copy.</p>
          <p dir="rtl" className="text-neutral-600">
            صوّر الاستمارة بجوالك، ويظهر رقم الهيكل واللوحة على جهازك جاهزين للنسخ.
          </p>
          <div className="flex flex-wrap gap-2">
            {canEdit && (
              <button type="button" disabled={!!busy} onClick={() => input.current?.click()} className="w-full rounded-xl bg-brand px-5 py-4 text-lg font-bold text-white shadow-sm disabled:opacity-60 sm:w-auto">
                {busy === "read" ? "Reading the card… · جارٍ القراءة" : busy === "send" ? "Sending… · جارٍ الإرسال" : "📷 Read a card · تصوير الاستمارة"}
              </button>
            )}
            <button
              type="button"
              onClick={async () => setTop(top ? (top.close(), null) : await openTop().catch(() => null))}
              className="hidden rounded-xl bg-neutral-900 px-5 py-4 text-base font-bold text-white [@media(pointer:fine)]:block"
            >
              {top ? "Close the small window" : "Small window on top"}
            </button>
          </div>
          <input ref={input} type="file" accept="image/*" capture="environment" className="hidden" aria-label="Photo of the registration card" onChange={(e) => void take(e.target.files?.[0])} />
          {note && <p className="rounded-xl bg-amber-50 px-3 py-2 text-sm font-semibold text-amber-900">{note}</p>}
        </div>
        {qr && (
          <div className="hidden text-center text-xs text-neutral-500 [@media(pointer:fine)]:block">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={qr} alt="QR code to open this page on your phone" className="h-36 w-36" />
            Open on your phone
            <br />
            (sign in with your account)
          </div>
        )}
      </section>

      {scans.map((s) => (
        <section key={s.id} className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-neutral-200/70">
          <div className="mb-2 flex items-center justify-between text-sm text-neutral-500">
            <span>{clock(s.at)}</span>
            <span className="flex gap-3">
              <button type="button" onClick={() => setPopup(s.id)} className="font-semibold text-neutral-700 hover:text-brand">
                Show card
              </button>
              {canEdit && (
                <button
                  type="button"
                  onClick={async () => {
                    await deleteCardScan(s.id);
                    setScans((l) => l.filter((x) => x.id !== s.id));
                  }}
                  className="font-semibold hover:text-red-700"
                >
                  Delete
                </button>
              )}
            </span>
          </div>
          <ScanBox key={`${s.id}-${s.fields.vin}-${s.fields.plate}`} scan={s} canEdit={canEdit} onChanged={changed(s.id)} />
        </section>
      ))}
      {scans.length === 0 && <p className="rounded-2xl bg-white p-6 text-center text-neutral-500 shadow-sm ring-1 ring-neutral-200/70">No cards yet.</p>}
      <p className="text-center text-xs text-neutral-500">Read by the phone itself. Only you see your cards; they are deleted after 24 hours. Check them against the card.</p>

      {shown && !top && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" role="dialog" aria-modal="true" aria-label="Registration card" onClick={(e) => e.target === e.currentTarget && setPopup(null)}>
          <div className="max-h-[92vh] w-full max-w-md space-y-4 overflow-auto rounded-3xl bg-white p-5 shadow-2xl">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold text-neutral-900">
                Registration card <span className="ms-1 text-sm font-normal text-neutral-500">{clock(shown.at)}</span>
              </h2>
              <button type="button" onClick={() => setPopup(null)} aria-label="Close" className="flex h-9 w-9 items-center justify-center rounded-full bg-neutral-100 text-lg font-bold text-neutral-700 hover:bg-neutral-200">
                ✕
              </button>
            </div>
            <ScanBox key={`${shown.id}-${shown.fields.vin}-${shown.fields.plate}`} scan={shown} canEdit={canEdit} onChanged={changed(shown.id)} />
            <CardPhoto id={shown.id} />
          </div>
        </div>
      )}
      {top &&
        createPortal(
          <div className="space-y-3 p-4">
            <p className="text-xs font-semibold text-neutral-500">{latest ? `Card Reader · ${clock(latest.at)}` : "Waiting for a card…"}</p>
            {latest && <ScanBox key={`${latest.id}-${latest.fields.vin}-${latest.fields.plate}`} scan={latest} canEdit={canEdit} onChanged={changed(latest.id)} />}
          </div>,
          top.document.body,
        )}
    </div>
  );
}
