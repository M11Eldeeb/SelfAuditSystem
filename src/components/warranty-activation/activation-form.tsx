"use client";

import { useRef, useState } from "react";
import { PublicShell, Spinner } from "@/components/queue/public-shell";
import { shrinkPhoto } from "@/components/courtesy/signature-pad";
import { readRegistration } from "@/components/courtesy/registration-ocr";
import { submitWarrantyActivation } from "@/app/actions/warranty-activation";
import { ServiceSchedule } from "@/components/warranty-activation/service-schedule";
import { BranchLocator } from "@/components/warranty-activation/branch-locator";
import { WA_MAX_FILE, WA_MILEAGE, WA_MODELS, WA_PHONE_RE, WA_REGIONS, WA_T, WA_VIN_RE, type Choice, type WaLang } from "@/lib/warranty-activation/options";

type Branch = { code: string; name: string; name_ar: string | null };
type ModelGroup = { family: string; models: { name: string; schedule: { item: string; interval: string }[] }[] };
type Picked = { base64: string; mimeType: string; name: string; preview: string | null };

const todayKsa = () => new Date(Date.now() + 3 * 3600_000).toISOString().slice(0, 10);
const digitsOnly = (v: string) => v.replace(/[٠-٩]/g, (c) => String("٠١٢٣٤٥٦٧٨٩".indexOf(c))).replace(/\D/g, "");

async function readFile(file: File): Promise<Picked | null> {
  if (file.type.startsWith("image/")) {
    const p = await shrinkPhoto(file, 2000).catch(() => null);
    return p ? { ...p, name: file.name, preview: `data:${p.mimeType};base64,${p.base64}` } : null;
  }
  if (file.type !== "application/pdf" || file.size > WA_MAX_FILE) return null;
  const buf = new Uint8Array(await file.arrayBuffer());
  let bin = "";
  for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode(...buf.subarray(i, i + 0x8000));
  return { base64: btoa(bin), mimeType: "application/pdf", name: file.name, preview: null };
}

/** The customer's Warranty Activation form (replaces the Google Form), Arabic or English. */
export function ActivationForm({ branches, models, presetBranch, initialLang }: { branches: Branch[]; models: ModelGroup[]; presetBranch: string; initialLang: WaLang }) {
  const [lang, setLang] = useState<WaLang>(initialLang);
  const t = WA_T[lang];
  const ar = lang === "ar";
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [vin, setVin] = useState("");
  const [purchaseDate, setPurchaseDate] = useState("");
  const [model, setModel] = useState("");
  const [mileage, setMileage] = useState("");
  const [region, setRegion] = useState("");
  const [branch, setBranch] = useState(presetBranch);
  const [fromJmm, setFromJmm] = useState<boolean | null>(null);
  const [showroom, setShowroom] = useState("");
  const [invoice, setInvoice] = useState<Picked | null>(null);
  const [registration, setRegistration] = useState<Picked | null>(null);
  const [hasComment, setHasComment] = useState<boolean | null>(null);
  const [comment, setComment] = useState("");
  const [reading, setReading] = useState<"idle" | "busy" | "done" | "fail">("idle");
  const [showCenters, setShowCenters] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [today] = useState(todayKsa);

  function reset() {
    setName(""); setPhone(""); setVin(""); setPurchaseDate(""); setModel(""); setMileage(""); setRegion(""); setBranch(presetBranch);
    setFromJmm(null); setShowroom(""); setInvoice(null); setRegistration(null); setHasComment(null); setComment(""); setDone(null); setError(null); setReading("idle");
  }

  async function submit() {
    setError(null);
    const p = digitsOnly(phone);
    if (name.trim().length < 3) return setError(t.errName);
    if (!WA_PHONE_RE.test(p)) return setError(t.errPhone);
    if (!WA_VIN_RE.test(vin)) return setError(t.errVin);
    if (!purchaseDate || purchaseDate > today) return setError(t.errDate);
    if (!model) return setError(t.errModel);
    if (!mileage) return setError(t.errMileage);
    if (!region) return setError(t.errRegion);
    if (!branch) return setError(t.errBranch);
    if (fromJmm === null) return setError(t.errFromJmm);
    if (fromJmm === false) {
      if (showroom.trim().length < 2) return setError(t.errShowroom);
      if (!invoice) return setError(t.errInvoice);
      if (!registration) return setError(t.errRegistration);
    }
    if (hasComment === null) return setError(t.errHasComment);
    if (hasComment && !comment.trim()) return setError(t.errComment);
    setBusy(true);
    const strip = (f: Picked | null) => (f ? { base64: f.base64, mimeType: f.mimeType, name: f.name } : null);
    const r = await submitWarrantyActivation({
      lang, name, phone: p, vin, purchaseDate, fromJmm, branchCode: branch, model, mileage, region, showroom,
      invoice: fromJmm ? null : strip(invoice), registration: fromJmm ? null : strip(registration), hasComment, comment,
    }).catch(() => ({ error: t.errSend, ref: undefined }));
    setBusy(false);
    if (r.error || !r.ref) return setError(r.error ?? t.errSend);
    setDone(r.ref);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  const input = "w-full rounded-xl border border-neutral-300 bg-white px-3.5 py-3 text-base text-neutral-900 shadow-sm focus:border-[#c4121a] focus:ring-2 focus:ring-[#c4121a]/15 focus:outline-none";
  const label = "mb-1 block text-sm font-semibold text-neutral-800";
  const help = "mt-1 text-xs text-neutral-500";
  const card = "space-y-4 rounded-2xl bg-white p-4 shadow-sm ring-1 ring-black/5";
  const req = (
    <span className="ms-0.5 text-[#c4121a]" aria-hidden="true">
      *
    </span>
  );
  const section = (title: string, n: number) => (
    <h2 className="flex items-center gap-2 text-[15px] font-bold text-neutral-900">
      <span className="flex h-6 w-6 items-center justify-center rounded-full bg-[#c4121a] text-xs font-bold text-white">{n}</span>
      {title}
    </h2>
  );
  const select = (id: string, value: string, set: (v: string) => void, list: Choice[]) => (
    <select id={id} className={input} value={value} onChange={(e) => set(e.target.value)}>
      <option value="">{t.choose}</option>
      {list.map((c) => (
        <option key={c.value} value={c.value}>
          {c[lang]}
        </option>
      ))}
    </select>
  );
  const yesNo = (value: boolean | null, set: (v: boolean) => void, labelId: string) => (
    <div role="radiogroup" aria-labelledby={labelId} className="grid grid-cols-2 gap-2">
      {[true, false].map((v) => (
        <button
          key={String(v)}
          type="button"
          role="radio"
          aria-checked={value === v}
          onClick={() => set(v)}
          className={`rounded-xl px-4 py-3 text-base font-semibold ring-1 transition ${value === v ? "bg-[#c4121a] text-white ring-[#c4121a]" : "bg-white text-neutral-800 ring-neutral-300 hover:bg-neutral-50"}`}
        >
          {v ? t.yes : t.no}
        </button>
      ))}
    </div>
  );

  return (
    <PublicShell title={t.title} subtitle={ar ? "جياد الحديثة للسيارات - MG" : "Jiad Modern Motors - MG"} lang={lang} dir={ar ? "rtl" : "ltr"} onToggle={() => setLang(ar ? "en" : "ar")}>
      {done ? (
        <div className="m-4 space-y-3 rounded-2xl bg-white p-6 text-center shadow-sm ring-1 ring-black/5">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-emerald-100 text-2xl text-emerald-700">✓</div>
          <h1 className="text-xl font-bold text-neutral-900">{t.doneTitle}</h1>
          <p className="text-sm text-neutral-600">{t.doneText}</p>
          <p className="text-sm text-neutral-500">
            {t.ref}: <b dir="ltr" className="font-mono text-neutral-900">{done}</b>
          </p>
          <button type="button" onClick={reset} className="mt-2 rounded-xl bg-black/5 px-4 py-2 text-sm font-semibold text-neutral-800 hover:bg-black/10">
            {t.another}
          </button>
          <div className="space-y-2 pt-4 text-start">
            <p className="text-sm font-bold text-neutral-900">{ar ? "مستندات مهمة" : "Important documents"}</p>
            {[
              { href: "/warranty/warranty-terms-and-conditions.pdf", icon: "🛡️", title: ar ? "شروط وأحكام الضمان" : "Warranty terms and conditions", sub: ar ? "ما يغطيه ضمان مركبتك وشروطه" : "What your vehicle's warranty covers and its conditions" },
              { href: "/warranty/our-branches.pdf", icon: "📍", title: ar ? "فروعنا - مراكز الخدمة" : "Our branches - service centers", sub: ar ? "مواقع مراكز الخدمة والرقم المجاني" : "Service center locations and the toll-free number" },
            ].map((d) => (
              <div key={d.href} className="flex items-center gap-3 rounded-2xl bg-white p-3 shadow-sm ring-1 ring-black/5">
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-red-50 text-xl" aria-hidden>
                  {d.icon}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-bold text-neutral-900">{d.title}</p>
                  <p className="text-xs text-neutral-500">{d.sub}</p>
                </div>
                <a href={d.href} target="_blank" rel="noreferrer" className="rounded-lg bg-[#c4121a] px-3 py-2 text-xs font-bold text-white hover:bg-[#a50f16]">
                  {ar ? "عرض" : "View"}
                </a>
                <a href={d.href} download className="rounded-lg bg-black/5 px-2.5 py-2 text-xs font-bold text-neutral-800 hover:bg-black/10" aria-label={ar ? "تنزيل" : "Download"}>
                  ⬇
                </a>
              </div>
            ))}
          </div>
          <div className="pt-4 text-start">
            <BranchLocator lang={lang} codes={branches.map((b) => b.code)} selected={branch} />
          </div>
        </div>
      ) : (
        <div className="space-y-4 p-4 pb-36">
          <div className="overflow-hidden rounded-2xl bg-gradient-to-br from-[#1d1d1f] to-[#3a3a3c] p-5 text-white shadow-sm">
            <p className="text-xs font-semibold tracking-widest text-white/60 uppercase">MG {ar ? "ضمان" : "Warranty"}</p>
            <h1 className="mt-1 text-2xl font-bold">{t.title}</h1>
            <p className="mt-2 text-sm leading-relaxed text-white/80">{t.intro}</p>
          </div>

          <section className={card}>
            {section(t.sCustomer, 1)}
            <div>
              <label className={label} htmlFor="wa-name">
                {t.name}
                {req}
              </label>
              <input id="wa-name" className={input} value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" />
            </div>
            <div>
              <label className={label} htmlFor="wa-phone">
                {t.phone}
                {req}
              </label>
              <input id="wa-phone" dir="ltr" className={input} value={phone} onChange={(e) => setPhone(digitsOnly(e.target.value).slice(0, 10))} inputMode="numeric" autoComplete="tel" placeholder="05XXXXXXXX" />
              <p className={help}>{t.phoneHelp}</p>
            </div>
          </section>

          <section className={card}>
            {section(t.sVehicle, 2)}
            <label className={`flex cursor-pointer items-center justify-center gap-2 rounded-xl border-2 border-dashed px-3 py-3 text-sm font-bold ${reading === "busy" ? "border-neutral-300 text-neutral-500" : "border-[#c4121a]/40 text-[#c4121a] hover:bg-red-50"}`}>
              {reading === "busy" ? <Spinner /> : <span aria-hidden="true">📷</span>}
              {reading === "busy" ? t.reading : t.readCard}
              <input
                type="file"
                accept="image/*"
                className="hidden"
                disabled={reading === "busy"}
                onChange={async (e) => {
                  const f = e.target.files?.[0];
                  e.target.value = "";
                  if (!f) return;
                  setReading("busy");
                  // The same photo is the registration card attachment (asked when the car was bought elsewhere).
                  if (!registration) void readFile(f).then((p) => p && setRegistration((cur) => cur ?? p));
                  try {
                    const r = await readRegistration(f);
                    const v = (r.vin ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 17);
                    if (v) setVin(v);
                    setReading(v ? "done" : "fail");
                  } catch {
                    setReading("fail");
                  }
                }}
              />
            </label>
            {reading === "done" && <p className="rounded-lg bg-emerald-50 px-3 py-2 text-xs text-emerald-800">{t.readDone}</p>}
            {reading === "fail" && <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">{t.readFail}</p>}
            <div>
              <label className={label} htmlFor="wa-vin">
                {t.vin}
                {req}
              </label>
              <input id="wa-vin" dir="ltr" className={`${input} font-mono tracking-wider uppercase`} value={vin} onChange={(e) => setVin(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 17))} autoCapitalize="characters" autoCorrect="off" spellCheck={false} placeholder="LSJA…" />
              <p className={help}>
                {t.vinHelp} <span dir="ltr" className={vin.length === 17 ? "text-emerald-700" : ""}>({vin.length}/17)</span>
              </p>
            </div>
            <div>
              <label className={label} htmlFor="wa-model">
                {t.model}
                {req}
              </label>
              {models.length ? (
                <select id="wa-model" className={input} value={model} onChange={(e) => setModel(e.target.value)}>
                  <option value="">{t.choose}</option>
                  {models.map((g) => (
                    <optgroup key={g.family} label={g.family}>
                      {g.models.map((m) => (
                        <option key={m.name} value={m.name}>
                          {m.name}
                        </option>
                      ))}
                    </optgroup>
                  ))}
                  <option value="Other">{ar ? "أخرى" : "Other"}</option>
                </select>
              ) : (
                select("wa-model", model, setModel, WA_MODELS)
              )}
            </div>
            {(() => {
              const m = models.flatMap((g) => g.models).find((x) => x.name === model);
              return m && m.schedule.length ? <ServiceSchedule model={m.name} items={m.schedule} lang={lang} /> : null;
            })()}
            <div>
              <label className={label} htmlFor="wa-mileage">
                {t.mileage}
                {req}
              </label>
              {select("wa-mileage", mileage, setMileage, WA_MILEAGE)}
            </div>
          </section>

          <section className={card}>
            {section(t.sPurchase, 3)}
            <div>
              <label className={label} htmlFor="wa-date">
                {t.purchaseDate}
                {req}
              </label>
              <input id="wa-date" type="date" className={input} value={purchaseDate} max={today} onChange={(e) => setPurchaseDate(e.target.value)} />
            </div>
            <div>
              <label className={label} htmlFor="wa-region">
                {t.region}
                {req}
              </label>
              {select("wa-region", region, setRegion, WA_REGIONS)}
            </div>
            <div>
              <label className={label} htmlFor="wa-branch">
                {t.branch}
                {req}
              </label>
              <select id="wa-branch" className={input} value={branch} onChange={(e) => setBranch(e.target.value)}>
                <option value="">{t.choose}</option>
                {branches.map((b) => (
                  <option key={b.code} value={b.code}>
                    {ar ? (b.name_ar ?? b.name) : b.name}
                  </option>
                ))}
              </select>
              <button type="button" onClick={() => setShowCenters(!showCenters)} className="mt-2 flex w-full items-center justify-center gap-2 rounded-xl bg-neutral-100 px-3 py-2.5 text-sm font-semibold text-neutral-800 hover:bg-neutral-200">
                📍 {showCenters ? (ar ? "إخفاء مراكز الخدمة" : "Hide the service centers") : ar ? "اعرض مراكز الخدمة والأقرب إليك" : "See the service centers - nearest to you"}
              </button>
              {showCenters && (
                <div className="mt-3 rounded-2xl bg-neutral-50 p-3 ring-1 ring-neutral-200">
                  <BranchLocator
                    lang={lang}
                    codes={branches.map((b) => b.code)}
                    selected={branch}
                    onChoose={(c) => {
                      setBranch(c);
                      setShowCenters(false);
                      document.getElementById("wa-branch")?.scrollIntoView({ behavior: "smooth", block: "center" });
                    }}
                  />
                </div>
              )}
            </div>
            <div>
              <p id="wa-jmm" className={label}>
                {t.fromJmm}
                {req}
              </p>
              {yesNo(fromJmm, setFromJmm, "wa-jmm")}
            </div>
            {fromJmm === false && (
              <div className="space-y-4 rounded-xl bg-neutral-50 p-3 ring-1 ring-neutral-200">
                <div>
                  <label className={label} htmlFor="wa-showroom">
                    {t.showroom}
                    {req}
                  </label>
                  <input id="wa-showroom" className={input} value={showroom} onChange={(e) => setShowroom(e.target.value)} />
                </div>
                <FilePick label={t.invoice} help={t.fileHelp} pick={t.pick} change={t.change} bad={t.errFile} value={invoice} onChange={setInvoice} req={req} onError={setError} />
                <FilePick label={t.registration} help={t.fileHelp} pick={t.pick} change={t.change} bad={t.errFile} value={registration} onChange={setRegistration} req={req} onError={setError} />
              </div>
            )}
          </section>

          <section className={card}>
            {section(t.sCondition, 4)}
            <div>
              <p id="wa-hc" className={label}>
                {t.hasComment}
                {req}
              </p>
              {yesNo(hasComment, setHasComment, "wa-hc")}
            </div>
            {hasComment && (
              <div>
                <label className={label} htmlFor="wa-comment">
                  {t.comment}
                  {req}
                </label>
                <textarea id="wa-comment" dir="auto" rows={4} className={input} value={comment} onChange={(e) => setComment(e.target.value)} />
              </div>
            )}
          </section>

          <div className="fixed inset-x-0 bottom-0 z-20 flex justify-center border-t border-black/5 bg-white/90 backdrop-blur-xl">
            <div className="w-full max-w-md space-y-2 p-4">
              {error && (
                <p role="alert" className="rounded-xl bg-red-50 px-3 py-2 text-sm font-medium text-red-800 ring-1 ring-red-200">
                  {error}
                </p>
              )}
              <button type="button" disabled={busy} onClick={submit} className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#c4121a] px-4 py-3.5 text-base font-bold text-white shadow-sm hover:bg-[#a50f16] disabled:opacity-60">
                {busy && <Spinner />}
                {busy ? t.sending : t.submit}
              </button>
            </div>
          </div>
        </div>
      )}
    </PublicShell>
  );
}

function FilePick({ label, help, pick, change, bad, value, onChange, req, onError }: { label: string; help: string; pick: string; change: string; bad: string; value: Picked | null; onChange: (p: Picked | null) => void; req: React.ReactNode; onError: (e: string | null) => void }) {
  const ref = useRef<HTMLInputElement>(null);
  const [reading, setReading] = useState(false);
  return (
    <div>
      <p className="mb-1 block text-sm font-semibold text-neutral-800">
        {label}
        {req}
      </p>
      <input
        ref={ref}
        type="file"
        accept="image/*,application/pdf"
        className="hidden"
        onChange={async (e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (!f) return;
          setReading(true);
          const p = await readFile(f);
          setReading(false);
          if (!p) return onError(bad);
          onError(null);
          onChange(p);
        }}
      />
      {value ? (
        <div className="flex items-center gap-3 rounded-xl bg-white p-2 ring-1 ring-neutral-300">
          {value.preview ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={value.preview} alt="" className="h-14 w-14 rounded-lg object-cover" />
          ) : (
            <span className="flex h-14 w-14 items-center justify-center rounded-lg bg-red-50 text-xs font-bold text-red-700">PDF</span>
          )}
          <span className="min-w-0 flex-1 truncate text-sm text-neutral-700" dir="ltr">
            {value.name}
          </span>
          <button type="button" onClick={() => ref.current?.click()} className="rounded-lg bg-black/5 px-3 py-1.5 text-sm font-semibold text-neutral-800 hover:bg-black/10">
            {change}
          </button>
        </div>
      ) : (
        <button type="button" onClick={() => ref.current?.click()} className="flex w-full items-center justify-center gap-2 rounded-xl border-2 border-dashed border-neutral-300 bg-white px-4 py-5 text-sm font-semibold text-neutral-700 hover:border-[#c4121a] hover:text-[#c4121a]">
          {reading ? <Spinner /> : <span aria-hidden>📎</span>}
          {pick}
        </button>
      )}
      <p className="mt-1 text-xs text-neutral-500">{help}</p>
    </div>
  );
}
