"use client";

import { useRef, useState } from "react";
import { readVinPhoto } from "./read-vin";
import { cleanVin, vinIsValid } from "@/lib/vin/vin-repair";

const GWS_URL = "https://gws.smil.com/gws/login";

const T = {
  en: {
    title: "Warranty check",
    intro: "Take a photo of the VIN (plate, sticker or windscreen). The VIN is read from the photo; copy it and check the warranty in GWS.",
    photo: "📷 Take VIN photo",
    again: "📷 Take another photo",
    reading: "Reading the VIN…",
    vin: "VIN",
    ok: "✓ VIN checked",
    unsure: "Check it against the photo, then copy",
    wrong: "This VIN is not right (its check digit does not match) - correct it from the photo",
    short: "A VIN has 17 characters",
    none: "The VIN could not be read - take a closer, straight photo, or type it",
    copyOpen: "Copy VIN & open GWS",
    copy: "Copy VIN",
    copied: "✓ Copied",
    steps: ["Log in to GWS (the phone can remember the password)", "Query › Vehicle Query", "Paste the VIN in the VIN box", "Open WTY Info"],
  },
  ar: {
    title: "فحص الضمان",
    intro: "صوّر رقم الهيكل (اللوحة أو الملصق أو الزجاج الأمامي). يُقرأ الرقم من الصورة؛ انسخه وافحص الضمان في GWS.",
    photo: "📷 صوّر رقم الهيكل",
    again: "📷 صورة أخرى",
    reading: "جارٍ قراءة رقم الهيكل…",
    vin: "رقم الهيكل",
    ok: "✓ تم التحقق من رقم الهيكل",
    unsure: "طابقه مع الصورة ثم انسخه",
    wrong: "رقم الهيكل غير صحيح (رقم التحقق لا يطابق) - صحّحه من الصورة",
    short: "رقم الهيكل 17 خانة",
    none: "تعذّرت قراءة رقم الهيكل - صوّر من أقرب وبشكل مستقيم، أو اكتبه",
    copyOpen: "انسخ الرقم وافتح GWS",
    copy: "انسخ الرقم",
    copied: "✓ تم النسخ",
    steps: ["سجّل الدخول إلى GWS (يمكن للجوال حفظ كلمة المرور)", "Query › Vehicle Query", "الصق رقم الهيكل في خانة VIN", "افتح WTY Info"],
  },
} as const;

export function WarrantyCheck({ lang }: { lang: "en" | "ar" }) {
  const t = T[lang];
  const input = useRef<HTMLInputElement>(null);
  const [photo, setPhoto] = useState<string | null>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const [vin, setVin] = useState("");
  const [sure, setSure] = useState(false);
  const [failed, setFailed] = useState(false);
  const [copied, setCopied] = useState(false);

  async function take(file: File | undefined) {
    if (!file) return;
    setPhoto((old) => {
      if (old) URL.revokeObjectURL(old);
      return URL.createObjectURL(file);
    });
    setVin("");
    setSure(false);
    setFailed(false);
    setCopied(false);
    setProgress(0);
    try {
      const r = await readVinPhoto(file, setProgress);
      setVin(r.vin ?? "");
      setSure(r.sure);
      setFailed(!r.vin);
    } catch {
      setFailed(true);
    } finally {
      setProgress(null);
      if (input.current) input.current.value = "";
    }
  }

  async function copy(open: boolean) {
    // Copy while this page still has the focus, then open GWS in the same tap (so the phone does not block it).
    const copying = navigator.clipboard?.writeText(vin) ?? Promise.reject(new Error("no clipboard"));
    if (open) window.open(GWS_URL, "_blank", "noopener");
    try {
      await copying;
    } catch {
      const el = document.createElement("textarea");
      el.value = vin;
      document.body.appendChild(el);
      el.select();
      document.execCommand("copy");
      el.remove();
    }
    setCopied(true);
  }

  const valid = vinIsValid(vin);
  const state = !vin ? null : vin.length !== 17 ? "short" : !valid ? "wrong" : sure ? "ok" : "unsure";
  const reading = progress !== null;

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-bold text-neutral-900">{t.title}</h1>
        <p className="mt-1 text-sm text-neutral-600">{t.intro}</p>
      </div>

      <input ref={input} type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => void take(e.target.files?.[0])} />
      <button type="button" disabled={reading} onClick={() => input.current?.click()} className="min-h-14 w-full rounded-2xl bg-brand px-4 text-lg font-bold text-white shadow-sm active:scale-[0.99] disabled:opacity-50">
        {photo ? t.again : t.photo}
      </button>

      {photo && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={photo} alt="" className="max-h-64 w-full rounded-2xl bg-neutral-100 object-contain ring-1 ring-neutral-200" />
      )}

      {reading && (
        <div className="space-y-2 rounded-2xl bg-white p-4 ring-1 ring-neutral-200">
          <p className="text-sm font-semibold text-neutral-700">{t.reading}</p>
          <div className="h-2 overflow-hidden rounded-full bg-neutral-100">
            <div className="h-full rounded-full bg-brand transition-all" style={{ width: `${Math.round(Math.max(0.08, progress ?? 0) * 100)}%` }} />
          </div>
        </div>
      )}

      {!reading && (photo || vin) && (
        <div className="space-y-3 rounded-2xl bg-white p-4 ring-1 ring-neutral-200">
          <label className="block text-xs font-semibold uppercase tracking-wide text-neutral-500">{t.vin}</label>
          <input
            dir="ltr"
            value={vin}
            maxLength={17}
            autoCapitalize="characters"
            autoComplete="off"
            spellCheck={false}
            onChange={(e) => {
              setVin(cleanVin(e.target.value).slice(0, 17));
              setSure(false);
              setCopied(false);
            }}
            className={`w-full rounded-xl border-2 px-3 py-3 text-center font-mono text-xl font-bold tracking-widest focus:outline-none ${state === "ok" ? "border-emerald-400 bg-emerald-50" : state === "unsure" ? "border-amber-400 bg-amber-50" : state ? "border-red-400 bg-red-50" : "border-neutral-300"}`}
          />
          {failed && !vin && <p className="text-sm font-semibold text-red-700">{t.none}</p>}
          {state && <p className={`text-sm font-semibold ${state === "ok" ? "text-emerald-700" : state === "unsure" ? "text-amber-800" : "text-red-700"}`}>{t[state]}</p>}
          <div className="grid gap-2 sm:grid-cols-2">
            <button type="button" disabled={!valid} onClick={() => void copy(true)} className="min-h-12 rounded-xl bg-neutral-900 px-4 font-bold text-white disabled:opacity-40">
              {t.copyOpen}
            </button>
            <button type="button" disabled={!valid} onClick={() => void copy(false)} className="min-h-12 rounded-xl bg-white px-4 font-semibold text-neutral-900 ring-1 ring-neutral-300 disabled:opacity-40">
              {copied ? t.copied : t.copy}
            </button>
          </div>
        </div>
      )}

      <ol className="list-decimal space-y-1 rounded-2xl bg-neutral-50 p-4 ps-8 text-sm text-neutral-700 ring-1 ring-neutral-200">
        {t.steps.map((s) => (
          <li key={s}>{s}</li>
        ))}
      </ol>
    </div>
  );
}
