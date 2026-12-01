"use client";

import { useState } from "react";
import { vinCheckOk } from "@/components/courtesy/registration-ocr";
import type { Card } from "@/lib/card-reader";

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

function Field({ label, ar, value, note, mono, onChange }: { label: string; ar: string; value: string; note: string | null; mono?: boolean; onChange: (v: string) => void }) {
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
          placeholder="Not read"
          onChange={(e) => onChange(e.target.value.toUpperCase())}
          className={`min-w-0 flex-1 rounded-xl border-2 px-3 py-2.5 text-lg font-bold text-neutral-900 sm:text-xl ${mono ? "font-mono tracking-tight" : "tracking-wide"} ${note ? "border-amber-400 bg-amber-50" : "border-neutral-200 bg-white"}`}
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

/** The VIN and the plate of one card, each with its Copy button, and the card's picture. */
export function CardView({ card, picture = true }: { card: Card; picture?: boolean }) {
  const [vin, setVin] = useState(card.vin);
  const [plate, setPlate] = useState(card.plate);
  const unsure = card.check.split(" ");
  const vinNote = !vin ? "Not read - type it or take the photo again." : vin.length !== 17 ? `${vin.length} of 17 characters` : (unsure.includes("vin") && vin === card.vin) || !vinCheckOk(vin) ? "Check it against the card." : null;
  const plateNote = !plate ? "Not read - type it." : unsure.includes("plate") && plate === card.plate ? "Check it against the card." : null;
  return (
    <div className="space-y-3">
      <Field label="VIN" ar="رقم الهيكل" mono value={vin} note={vinNote} onChange={(v) => setVin(v.replace(/[^A-Z0-9]/g, "").slice(0, 17))} />
      <Field label="Plate" ar="رقم اللوحة" value={plate} note={plateNote} onChange={(v) => setPlate(v.slice(0, 12))} />
      {picture && card.photo && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={`data:image/jpeg;base64,${card.photo}`} alt="Registration card" className="max-h-64 w-full rounded-xl bg-neutral-50 object-contain" />
      )}
    </div>
  );
}

export type TopWindow = Window & typeof globalThis;
/** A small window that stays on top of the other programs (Chrome / Edge), or else an ordinary small window. */
export async function openTop(): Promise<TopWindow | null> {
  const api = (window as unknown as { documentPictureInPicture?: { requestWindow: (o: { width: number; height: number }) => Promise<TopWindow> } }).documentPictureInPicture;
  const w = api ? await api.requestWindow({ width: 400, height: 330 }) : (window.open("", "card-reader", "popup,width=400,height=360") as TopWindow | null);
  if (!w) return null;
  for (const el of document.querySelectorAll('style, link[rel="stylesheet"]')) w.document.head.appendChild(el.cloneNode(true));
  w.document.documentElement.className = document.documentElement.className;
  w.document.title = "Card Reader";
  w.document.body.style.cssText = "margin:0;background:#fff";
  return w;
}
