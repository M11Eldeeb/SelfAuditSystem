"use client";

import { useState } from "react";
import { PublicShell } from "@/components/queue/public-shell";
import { BranchLocator } from "@/components/warranty-activation/branch-locator";
import type { WaLang } from "@/lib/warranty-activation/options";

export function LocationsPage({ initialLang }: { initialLang: WaLang }) {
  const [lang, setLang] = useState<WaLang>(initialLang);
  const ar = lang === "ar";
  return (
    <PublicShell title={ar ? "مراكز خدمة MG" : "MG Service Centers"} subtitle={ar ? "جياد الحديثة للسيارات" : "Jiad Modern Motors"} lang={lang} dir={ar ? "rtl" : "ltr"} onToggle={() => setLang(ar ? "en" : "ar")}>
      <div className="space-y-4 p-4 pb-10">
        <BranchLocator lang={lang} />
        <a href="/warranty/our-branches.pdf" target="_blank" rel="noreferrer" className="flex items-center justify-center gap-2 rounded-xl bg-white px-4 py-3 text-sm font-semibold text-neutral-800 shadow-sm ring-1 ring-black/5 hover:bg-neutral-50">
          📄 {ar ? "فروعنا (PDF)" : "Our branches (PDF)"}
        </a>
        <a href="/warranty/warranty-terms-and-conditions.pdf" target="_blank" rel="noreferrer" className="flex items-center justify-center gap-2 rounded-xl bg-white px-4 py-3 text-sm font-semibold text-neutral-800 shadow-sm ring-1 ring-black/5 hover:bg-neutral-50">
          🛡️ {ar ? "شروط وأحكام الضمان (PDF)" : "Warranty terms and conditions (PDF)"}
        </a>
        <a href={`/activate${ar ? "" : "?lang=en"}`} className="block rounded-2xl bg-gradient-to-br from-[#c4121a] to-[#8f0d13] p-4 text-white shadow-sm">
          <p className="text-sm font-bold">{ar ? "اشتريت مركبة MG جديدة؟" : "Bought a new MG?"}</p>
          <p className="text-xs text-white/85">{ar ? "حدّث بيانات ضمان مركبتك الآن ←" : "Update your warranty information now →"}</p>
        </a>
      </div>
    </PublicShell>
  );
}
