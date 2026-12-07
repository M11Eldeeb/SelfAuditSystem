"use client";

import { useEffect, useRef, useState } from "react";
import { readVinPhoto } from "./read-vin";
import { cleanVin, vinIsValid } from "@/lib/vin/vin-repair";

const GWS_URL = "https://gws.smil.com/gws/login";
/** GWS is a desktop site (laid out 1366 px wide, no phone layout): it is shown at that width, shrunk to the screen. */
const GWS_WIDTH = 1366;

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
    gws: "GWS",
    show: "Open GWS here",
    hide: "Close GWS",
    newTab: "Open in a new tab",
    gwsHint: "If GWS does not keep you logged in here, open it in a new tab.",
    fit: "Fit",
    sideways: "Turn the phone sideways for a bigger GWS",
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
    gws: "GWS",
    show: "افتح GWS هنا",
    hide: "أغلق GWS",
    newTab: "افتح في تبويب جديد",
    gwsHint: "إذا لم يبقَ تسجيل الدخول في GWS هنا، افتحه في تبويب جديد.",
    fit: "ملاءمة",
    sideways: "أدر الجوال أفقياً لتكبير GWS",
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
  const [gws, setGws] = useState(false);
  const [gwsOpened, setGwsOpened] = useState(false);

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
    // Copy, then show GWS inside the page (GWS itself is another site: the VIN is pasted there by the technician).
    const copying = navigator.clipboard?.writeText(vin) ?? Promise.reject(new Error("no clipboard"));
    if (open) {
      setGws(true);
      setGwsOpened(true);
    }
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

      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-white p-3 ring-1 ring-neutral-200">
        <span className="font-bold text-neutral-900">{t.gws}</span>
        <div className="flex gap-2">
          <a href={GWS_URL} target="_blank" rel="noopener noreferrer" className="rounded-lg px-3 py-2 text-sm font-semibold text-brand ring-1 ring-neutral-300">
            {t.newTab}
          </a>
          <button
            type="button"
            onClick={() => {
              setGws(true);
              setGwsOpened(true);
            }}
            className="rounded-lg bg-neutral-900 px-3 py-2 text-sm font-bold text-white"
          >
            {t.show}
          </button>
        </div>
      </div>

      {/* Kept on the page once opened (hidden when closed), so GWS stays where the technician left it. */}
      {gwsOpened && <GwsScreen t={t} vin={valid ? vin : ""} open={gws} onClose={() => setGws(false)} onCopy={() => void copy(false)} copied={copied} />}

      <ol className="list-decimal space-y-1 rounded-2xl bg-neutral-50 p-4 ps-8 text-sm text-neutral-700 ring-1 ring-neutral-200">
        {t.steps.map((s) => (
          <li key={s}>{s}</li>
        ))}
      </ol>
    </div>
  );
}

/** GWS full screen: the desktop site at its own width, shrunk to fit the screen; zoom in / out, scroll when zoomed. */
function GwsScreen({ t, vin, open, onClose, onCopy, copied }: { t: (typeof T)["en"] | (typeof T)["ar"]; vin: string; open: boolean; onClose: () => void; onCopy: () => void; copied: boolean }) {
  const box = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [zoom, setZoom] = useState<number | null>(null); // null: fit the width

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    // hidden (closed) measures 0: keep the last size so GWS is not reloaded
    const ro = new ResizeObserver(() => el.clientWidth > 0 && setSize({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const fit = size.w ? Math.min(1, size.w / GWS_WIDTH) : 1;
  const scale = zoom ?? fit;
  const step = (k: number) => setZoom(Math.min(1.5, Math.max(fit, Math.round(scale * k * 100) / 100)));
  const btn = "min-h-10 min-w-10 rounded-lg bg-white/10 px-3 text-sm font-bold text-white active:bg-white/20";

  return (
    <div className={`fixed inset-0 z-50 flex flex-col bg-neutral-900 ${open ? "" : "hidden"}`}>
      <div className="flex flex-wrap items-center gap-2 p-2" dir="ltr">
        {vin && (
          <button type="button" onClick={onCopy} className="rounded-lg bg-white px-3 py-2 font-mono text-sm font-bold tracking-wider text-neutral-900">
            {copied ? "✓ " : ""}
            {vin}
          </button>
        )}
        <div className="ms-auto flex items-center gap-1">
          <button type="button" className={btn} onClick={() => step(1 / 1.25)} aria-label="Zoom out">
            −
          </button>
          <button type="button" className={btn} onClick={() => setZoom(null)}>
            {t.fit}
          </button>
          <button type="button" className={btn} onClick={() => step(1.25)} aria-label="Zoom in">
            +
          </button>
          <a href={GWS_URL} target="_blank" rel="noopener noreferrer" className={`${btn} flex items-center`} aria-label={t.newTab}>
            ↗
          </a>
          <button type="button" className={`${btn} bg-red-600`} onClick={onClose} aria-label={t.hide}>
            ✕
          </button>
        </div>
      </div>
      <p className="px-3 pb-1 text-xs text-neutral-400">
        <span className="landscape:hidden">{t.sideways} · </span>
        {t.gwsHint}
      </p>
      <div ref={box} className="relative flex-1 overflow-auto bg-white">
        {size.w > 0 && (
          <div style={{ width: GWS_WIDTH * scale, height: Math.max(size.h, 700 * scale) }}>
            <iframe
              src={GWS_URL}
              title="GWS"
              style={{ width: GWS_WIDTH, height: Math.max(size.h, 700 * scale) / scale, transform: `scale(${scale})`, transformOrigin: "0 0", border: 0 }}
            />
          </div>
        )}
      </div>
    </div>
  );
}
