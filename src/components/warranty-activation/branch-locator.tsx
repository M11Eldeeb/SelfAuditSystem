"use client";

import { useMemo, useState } from "react";
import { WA_LOCATIONS, WA_REGION_LABEL, WA_TOLL_FREE, directionsUrl, embedUrl, kmBetween, myPosition, type WaRegion } from "@/lib/warranty-activation/locations";
import type { WaLang } from "@/lib/warranty-activation/options";

const T = {
  ar: { title: "مراكز الخدمة", sub: "اختر أقرب مركز خدمة MG إليك", near: "الأقرب إليّ", locating: "جارٍ تحديد موقعك…", denied: "لم نتمكن من معرفة موقعك - اسمح بالوصول إلى الموقع أو اختر المنطقة.", all: "الكل", nearest: "الأقرب", km: "كم", directions: "الاتجاهات", map: "الخريطة", hide: "إخفاء", choose: "اختيار هذا المركز", chosen: "✓ تم الاختيار", call: "اتصل بنا مجاناً" },
  en: { title: "Our service centers", sub: "Find the MG service center nearest to you", near: "Nearest to me", locating: "Finding you…", denied: "We could not get your location - allow location access or pick a region.", all: "All", nearest: "Nearest", km: "km", directions: "Directions", map: "Map", hide: "Hide", choose: "Choose this center", chosen: "✓ Chosen", call: "Call us free" },
};

/**
 * The service centers for the customer: by region, "nearest to me" (the phone's location, distances), directions in
 * Google Maps, a small map, and the toll-free number. `onChoose` (the activation form) picks a center.
 */
export function BranchLocator({ lang, codes, selected, onChoose }: { lang: WaLang; codes?: string[]; selected?: string; onChoose?: (code: string) => void }) {
  const t = T[lang];
  const ar = lang === "ar";
  const [region, setRegion] = useState<WaRegion | "">("");
  const [me, setMe] = useState<{ lat: number; lng: number } | null>(null);
  const [locating, setLocating] = useState<"idle" | "busy" | "fail">("idle");
  const [map, setMap] = useState<string | null>(null);

  const list = useMemo(() => {
    const l = WA_LOCATIONS.filter((x) => (!codes || codes.includes(x.code)) && (!region || x.region === region)).map((x) => ({ ...x, km: me ? kmBetween(me, x) : null }));
    return me ? l.sort((a, b) => (a.km ?? 0) - (b.km ?? 0)) : l;
  }, [codes, region, me]);

  async function locate() {
    setLocating("busy");
    try {
      const p = await myPosition();
      setMe(p);
      setRegion("");
      setLocating("idle");
      const first = WA_LOCATIONS.filter((x) => !codes || codes.includes(x.code)).sort((a, b) => kmBetween(p, a) - kmBetween(p, b))[0];
      if (first) setMap(first.code);
    } catch {
      setLocating("fail");
    }
  }

  return (
    <div className="space-y-3">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-[17px] font-bold text-neutral-900">{t.title}</h2>
          <p className="text-sm text-neutral-500">{t.sub}</p>
        </div>
        <a href={`tel:${WA_TOLL_FREE}`} className="flex shrink-0 flex-col items-center rounded-xl bg-emerald-50 px-3 py-1.5 text-center ring-1 ring-emerald-200 hover:bg-emerald-100">
          <span className="text-[11px] font-semibold text-emerald-800">📞 {t.call}</span>
          <span dir="ltr" className="font-mono text-sm font-bold text-emerald-900">
            {WA_TOLL_FREE}
          </span>
        </a>
      </div>

      <button type="button" onClick={locate} disabled={locating === "busy"} className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#1d1d1f] px-4 py-3 text-sm font-bold text-white shadow-sm hover:bg-black disabled:opacity-70">
        <span aria-hidden>📍</span>
        {locating === "busy" ? t.locating : t.near}
      </button>
      {locating === "fail" && <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-900">{t.denied}</p>}

      <div className="flex gap-1.5 overflow-x-auto pb-1">
        {(["", "west", "central", "east"] as const).map((r) => (
          <button key={r || "all"} type="button" onClick={() => setRegion(r)} className={`shrink-0 rounded-full px-3 py-1.5 text-xs font-semibold ${region === r ? "bg-[#c4121a] text-white" : "bg-white text-neutral-700 ring-1 ring-neutral-300"}`}>
            {r ? WA_REGION_LABEL[r][lang] : t.all}
          </button>
        ))}
      </div>

      <ul className="space-y-2.5">
        {list.map((l, i) => {
          const isSel = selected === l.code;
          const [city, ...rest] = (ar ? l.ar : l.en).split(/[،,]\s*/);
          return (
            <li key={l.code} className={`overflow-hidden rounded-2xl bg-white shadow-sm ring-1 ${isSel ? "ring-2 ring-[#c4121a]" : "ring-black/5"}`}>
              <div className="flex items-start gap-3 p-3.5">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-red-50 text-xl" aria-hidden>
                  📍
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <p className="font-bold text-neutral-900">{city}</p>
                    {me && i === 0 && <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-bold text-emerald-800">{t.nearest}</span>}
                  </div>
                  <p className="text-sm text-neutral-600">{rest.join("، ") || (ar ? l.ar : l.en)}</p>
                  <p className="mt-0.5 text-xs text-neutral-400">
                    {WA_REGION_LABEL[l.region][lang]}
                    {l.km != null && (
                      <>
                        {" · "}
                        <b className="text-neutral-700" dir="ltr">
                          {l.km < 10 ? l.km.toFixed(1) : Math.round(l.km).toLocaleString("en-US")} {t.km}
                        </b>
                      </>
                    )}
                  </p>
                </div>
              </div>
              {map === l.code && (
                <iframe title={ar ? l.ar : l.en} src={embedUrl(l)} className="h-44 w-full border-0 border-t border-neutral-100" loading="lazy" referrerPolicy="no-referrer" />
              )}
              <div className="grid grid-cols-2 gap-px border-t border-neutral-100 bg-neutral-100 text-sm font-semibold">
                <a href={directionsUrl(l)} target="_blank" rel="noreferrer" className="flex items-center justify-center gap-1.5 bg-white px-3 py-2.5 text-[#c4121a] hover:bg-red-50">
                  🧭 {t.directions}
                </a>
                <button type="button" onClick={() => setMap(map === l.code ? null : l.code)} className="flex items-center justify-center gap-1.5 bg-white px-3 py-2.5 text-neutral-800 hover:bg-neutral-50">
                  🗺️ {map === l.code ? t.hide : t.map}
                </button>
                {onChoose && (
                  <button type="button" onClick={() => onChoose(l.code)} className={`col-span-2 px-3 py-2.5 ${isSel ? "bg-[#c4121a] text-white" : "bg-white text-neutral-900 hover:bg-neutral-50"}`}>
                    {isSel ? t.chosen : t.choose}
                  </button>
                )}
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
