"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import QRCode from "qrcode";
import { cardScanPhoto, deleteCardScan, myCardScans, saveCardScan, updateCardScan, type CardScan } from "@/app/actions/card-scans";
import { usePolling } from "@/components/queue/alerts";
import { CARD_FIELDS, type CardFields } from "@/lib/card-reader";
import { vinCheckOk } from "@/components/courtesy/registration-ocr";

const clock = (iso: string) => new Date(iso).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Riyadh" });

async function copyText(v: string) {
  try {
    await navigator.clipboard.writeText(v);
  } catch {
    const t = document.createElement("textarea");
    t.value = v;
    document.body.appendChild(t);
    t.select();
    document.execCommand("copy");
    t.remove();
  }
}

function CopyButton({ value, label, big }: { value: string; label: string; big?: boolean }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      disabled={!value}
      onClick={async () => {
        await copyText(value);
        setDone(true);
        setTimeout(() => setDone(false), 1200);
      }}
      className={`shrink-0 rounded-lg px-3 py-2 text-sm font-semibold transition disabled:opacity-30 ${done ? "bg-emerald-600 text-white" : big ? "bg-neutral-900 text-white" : "bg-neutral-100 text-neutral-800 hover:bg-neutral-200"}`}
      aria-label={`Copy ${label}`}
    >
      {done ? "Copied ✓" : big ? label : "Copy"}
    </button>
  );
}

function ScanCard({ scan, fresh, canEdit, onGone }: { scan: CardScan; fresh: boolean; canEdit: boolean; onGone: () => void }) {
  const [f, setF] = useState<CardFields>(scan.fields);
  const [photo, setPhoto] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const set = (k: keyof CardFields, v: string) => setF((c) => ({ ...c, [k]: v }));
  const vinNote = !f.vin ? "Not read - type it" : f.vin.length !== 17 ? `${f.vin.length} of 17 characters` : !vinCheckOk(f.vin) ? "Check it against the card" : null;
  return (
    <section className={`rounded-2xl bg-white p-4 shadow-sm ring-1 sm:p-5 ${fresh ? "ring-2 ring-emerald-500" : "ring-neutral-200/70"}`}>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-bold text-neutral-900">
          {f.plate || f.vin || "Card"} <span className="ms-1 text-sm font-normal text-neutral-500">{clock(scan.at)}</span>
          {fresh && <span className="ms-2 rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-bold text-emerald-700">New</span>}
        </h2>
        <div className="flex gap-2">
          <CopyButton big label="Copy all" value={CARD_FIELDS.filter(([k]) => f[k]).map(([k, en]) => `${en}: ${f[k]}`).join("\n")} />
          <button
            type="button"
            onClick={async () => {
              if (!open && !photo) setPhoto(await cardScanPhoto(scan.id));
              setOpen(!open);
            }}
            className="rounded-lg bg-neutral-100 px-3 py-2 text-sm font-semibold text-neutral-800 hover:bg-neutral-200"
          >
            {open ? "Hide card" : "Show card"}
          </button>
          {canEdit && (
            <button
              type="button"
              onClick={async () => {
                await deleteCardScan(scan.id);
                onGone();
              }}
              className="rounded-lg px-3 py-2 text-sm font-semibold text-neutral-500 hover:text-red-700"
            >
              Delete
            </button>
          )}
        </div>
      </div>
      {open &&
        (photo ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={`data:image/jpeg;base64,${photo}`} alt="Registration card" className="mb-3 max-h-96 w-full rounded-xl bg-neutral-50 object-contain" />
        ) : (
          <p className="mb-3 text-sm text-neutral-500">No photo.</p>
        ))}
      <div className="grid gap-x-5 gap-y-3 sm:grid-cols-2">
        {CARD_FIELDS.map(([k, en, ar]) => (
          <div key={k} className={k === "vin" || k === "name" ? "sm:col-span-2" : ""}>
            <label htmlFor={`${scan.id}-${k}`} className="mb-1 flex justify-between text-xs font-semibold text-neutral-500">
              <span>
                {en}
                {k === "vin" && vinNote && <span className="ms-2 text-amber-700">{vinNote}</span>}
              </span>
              <span dir="rtl">{ar}</span>
            </label>
            <div className="flex gap-2">
              <input
                id={`${scan.id}-${k}`}
                dir="auto"
                value={f[k]}
                readOnly={!canEdit}
                placeholder="—"
                onChange={(e) => set(k, k === "vin" || k === "plate" ? e.target.value.toUpperCase() : e.target.value)}
                onBlur={() => {
                  if (canEdit && JSON.stringify(f) !== JSON.stringify(scan.fields)) void updateCardScan(scan.id, f);
                }}
                className={`min-w-0 flex-1 rounded-lg border px-3 py-2 text-neutral-900 ${k === "vin" ? "font-mono text-lg font-bold" : "font-semibold"} ${k === "vin" && vinNote ? "border-amber-400" : "border-neutral-200"}`}
              />
              <CopyButton value={f[k]} label={en} />
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}

/** One page for both: the phone takes the photo and reads it; the PC (same account) shows it within 2 seconds, ready to copy. */
export function CardReader({ initial, canEdit }: { initial: CardScan[]; canEdit: boolean }) {
  const [scans, setScans] = useState(initial);
  const [seen] = useState(() => new Set(initial.map((s) => s.id)));
  const [step, setStep] = useState<"vin" | "arabic" | "send" | null>(null);
  const [note, setNote] = useState<{ text: string; bad?: boolean } | null>(null);
  const [qr, setQr] = useState("");
  const input = useRef<HTMLInputElement>(null);

  const refresh = useCallback(async () => {
    try {
      setScans(await myCardScans());
    } catch {
      // no connection: the next try
    }
  }, []);
  usePolling(refresh, 2000);

  useEffect(() => {
    // The phone gets its readers ready; the PC shows a code to open this page on the phone.
    if (matchMedia("(pointer: coarse)").matches) void import("./read-card").then((m) => m.warmReaders());
    QRCode.toDataURL(location.href.split("#")[0], { margin: 1, width: 280 }).then(setQr, () => undefined);
  }, []);

  async function take(file: File | undefined) {
    if (!file || step) return;
    setNote(null);
    setStep("vin");
    try {
      const { readCard } = await import("./read-card");
      const { fields, photo } = await readCard(file, setStep);
      setStep("send");
      const r = await saveCardScan(fields, photo);
      if (r.error) setNote({ text: r.error, bad: true });
      else if (!fields.vin && !fields.plate) setNote({ text: "Sent, but the VIN and plate were not read. Take it again: the card flat, filling the picture, no light reflection.", bad: true });
      else setNote({ text: "Sent. It is on your PC now." });
      await refresh();
    } catch {
      setNote({ text: "The photo could not be read - try again.", bad: true });
    } finally {
      setStep(null);
      if (input.current) input.current.value = "";
    }
  }

  return (
    <div className="mx-auto max-w-4xl space-y-4">
      <section className="flex flex-wrap items-center gap-5 rounded-2xl bg-white p-4 shadow-sm ring-1 ring-neutral-200/70 sm:p-5">
        <div className="min-w-0 flex-1 space-y-3">
          <h1 className="text-xl font-bold text-neutral-900">
            Card Reader <span className="ms-1 font-normal text-neutral-500">قارئ الاستمارة</span>
          </h1>
          <p className="text-neutral-600">Take a photo of the vehicle registration card with your phone. The details appear here, on your PC, ready to copy.</p>
          <p dir="rtl" className="text-neutral-600">
            صوّر استمارة المركبة بجوالك، وتظهر البيانات هنا على جهازك جاهزة للنسخ.
          </p>
          {canEdit && (
            <>
              <button type="button" disabled={!!step} onClick={() => input.current?.click()} className="w-full rounded-xl bg-brand px-5 py-4 text-lg font-bold text-white shadow-sm disabled:opacity-60 sm:w-auto">
                {step === "vin" ? "Reading the VIN and plate…" : step === "arabic" ? "Reading the name…" : step === "send" ? "Sending…" : "📷 Read a card · تصوير الاستمارة"}
              </button>
              <input ref={input} type="file" accept="image/*" capture="environment" className="hidden" aria-label="Photo of the registration card" onChange={(e) => void take(e.target.files?.[0])} />
            </>
          )}
          {note && <p className={`rounded-xl px-3 py-2 text-sm font-semibold ${note.bad ? "bg-amber-50 text-amber-900" : "bg-emerald-50 text-emerald-800"}`}>{note.text}</p>}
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
        <ScanCard key={s.id} scan={s} fresh={!seen.has(s.id)} canEdit={canEdit} onGone={() => setScans((l) => l.filter((x) => x.id !== s.id))} />
      ))}
      {scans.length === 0 && <p className="rounded-2xl bg-white p-6 text-center text-neutral-500 shadow-sm ring-1 ring-neutral-200/70">No cards yet.</p>}
      <p className="text-center text-xs text-neutral-500">Read by the phone itself. Only you see your cards; they are deleted after 24 hours. Always check them against the card.</p>
    </div>
  );
}
