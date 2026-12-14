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
        <a href={`/activate${ar ? "" : "?lang=en"}`} className="block rounded-2xl bg-gradient-to-br from-[#c4121a] to-[#8f0d13] p-4 text-white shadow-sm">
          <p className="text-sm font-bold">{ar ? "اشتريت مركبة MG جديدة؟" : "Bought a new MG?"}</p>
          <p className="text-xs text-white/85">{ar ? "فعّل ضمان مركبتك الآن ←" : "Activate your warranty now →"}</p>
        </a>
      </div>
    </PublicShell>
  );
}
