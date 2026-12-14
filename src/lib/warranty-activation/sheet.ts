import "server-only";
import { readSheetNamed } from "@/lib/google-sheets";
import { activeBranches, waTable } from "@/lib/warranty-activation/server";

// The old Google Form's answers (migration 0229): copied into self_audit_warranty_activations with source
// 'google_form', once per sheet row (sheet_key), so the staff page shows both forms and keeps their status.
export const WA_SHEET_ID = "1_qaLx3JnsRjFz8zdgqEe49TgQBoIFnp_dASaThz_EWk";
const TAB = "Form Responses 1";

// The old form's service centers -> the portal's branch codes.
const BRANCHES: [RegExp, string][] = [
  [/marwah|المروة/i, "HER"],
  [/madinah road|madina road|طريق المدينة/i, "MRB"],
  [/mbs|monawarah|المنورة/i, "MAD"],
  [/jazan|jizan|جازان/i, "JZN"],
  [/saleh|صالح/i, "RSS"],
  [/qairawan|qirawan|قيروان/i, "RNQ"],
  [/khurais|خريص/i, "RKR"],
  [/khobar|raka|الخبر|dammam|الدمام/i, "DMM"],
];

const text = (v: unknown) => String(v ?? "").replace(/\s+/g, " ").trim();
/** "نعم                Yes" -> true, "لا  No" -> false, else null. */
const yesNo = (v: unknown): boolean | null => {
  const s = text(v).toLowerCase();
  if (!s) return null;
  if (/^نعم|\byes\b/.test(s)) return true;
  if (/^لا|\bno\b/.test(s)) return false;
  return null;
};
/** A sheet date (serial number, or "m/d/yyyy") as YYYY-MM-DD; with the time when `withTime` (KSA time -> UTC ISO). */
function sheetDate(v: unknown, withTime = false): string | null {
  if (typeof v === "number" && v > 30000 && v < 80000) {
    const ms = Date.UTC(1899, 11, 30) + Math.round(v * 86_400_000);
    return withTime ? new Date(ms - 3 * 3600_000).toISOString() : new Date(ms).toISOString().slice(0, 10);
  }
  const m = text(v).match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:\s+(\d{1,2}):(\d{2})(?::(\d{2}))?)?/);
  if (!m) return null;
  const [, mo, d, y, h = "0", mi = "0", s = "0"] = m;
  const ms = Date.UTC(+y, +mo - 1, +d, +h, +mi, +s);
  if (Number.isNaN(ms)) return null;
  return withTime ? new Date(ms - 3 * 3600_000).toISOString() : new Date(ms).toISOString().slice(0, 10);
}
/** The text part of a bilingual choice: "منطقة مكة      Makkah Region" -> "Makkah Region" (the English when there). */
const english = (v: unknown) => {
  const s = text(v);
  const en = s.match(/[A-Za-z][A-Za-z0-9 ,.'&()/-]*$/);
  return en ? en[0].trim() : s;
};

let lastRun = 0;
let lastError: string | undefined;

/**
 * Copies the sheet's new rows (at most every 5 minutes per server; `force` always). Never throws: returns what it did.
 * Needs the portal's Google Sheets connection to be able to open the sheet.
 */
export async function syncWaSheet(force = false): Promise<{ added: number; error?: string }> {
  if (!force && Date.now() - lastRun < 5 * 60_000) return { added: 0, error: lastError };
  lastRun = Date.now();
  lastError = undefined;
  try {
    const values = await readSheetNamed(WA_SHEET_ID, TAB);
    if (!values || values.length < 2) return { added: 0 };
    const head = values[0].map((h) => text(h).toLowerCase());
    const col = (test: RegExp, from = 0) => head.findIndex((h, i) => i >= from && test.test(h));
    const c = {
      time: col(/timestamp/),
      name: col(/customer name/),
      phone: col(/contact number/),
      vin: col(/vin/),
      date: col(/purchase date/),
      jmm: col(/jiad modern motors/),
      branch: col(/nearest service/),
      showroom: col(/showroom/),
      invoice: col(/purchase invoice/),
      registration: col(/registration card/),
      model: col(/select your vehicle/),
      mileage: col(/milage|mileage/),
      region: col(/^region|المنطقة/),
    };
    const hasComment = head.map((h, i) => (/any comment/.test(h) ? i : -1)).filter((i) => i >= 0);
    const commentText = head.map((h, i) => (/describe you/.test(h) ? i : -1)).filter((i) => i >= 0);
    const branchId = new Map((await activeBranches()).map((b) => [b.code, b.id]));
    const cell = (r: unknown[], i: number) => (i >= 0 ? r[i] : undefined);

    const rows = values
      .slice(1)
      .map((r) => {
        const created = sheetDate(cell(r, c.time), true);
        const vin = text(cell(r, c.vin)).toUpperCase().replace(/[^A-Z0-9]/g, "");
        const name = text(cell(r, c.name));
        if (!created || (!vin && !name)) return null;
        const branchText = text(cell(r, c.branch));
        const code = BRANCHES.find(([re]) => re.test(branchText))?.[1];
        const has = hasComment.map((i) => yesNo(r[i])).find((x) => x !== null) ?? null;
        const comment = commentText.map((i) => text(r[i])).find(Boolean) ?? null;
        const links = [
          ["invoice", text(cell(r, c.invoice))],
          ["registration", text(cell(r, c.registration))],
        ]
          .filter(([, url]) => /^https:\/\/drive\.google\.com\//.test(url))
          .map(([kind, url]) => ({ kind, url }));
        const key = `sheet:${created}:${vin || name}`;
        return {
          ref: `GF-${created.slice(2, 10).replace(/-/g, "")}-${created.slice(11, 19).replace(/:/g, "")}`,
          sheet_key: key,
          source: "google_form",
          created_at: created,
          lang: "ar",
          customer_name: name || "-",
          phone: text(cell(r, c.phone)).replace(/[^\d+]/g, ""),
          vin: vin || "-",
          purchase_date: sheetDate(cell(r, c.date)),
          from_jmm: yesNo(cell(r, c.jmm)),
          showroom: text(cell(r, c.showroom)) || null,
          model: text(cell(r, c.model)) || null,
          mileage: english(cell(r, c.mileage)) || null,
          region: english(cell(r, c.region)) || null,
          has_comment: has === true || !!comment,
          comment,
          branch_id: code ? (branchId.get(code) ?? null) : null,
          file_links: links,
        };
      })
      .filter((x): x is NonNullable<typeof x> => !!x);
    // Two rows in the same second: keep the refs unique.
    const seen = new Map<string, number>();
    for (const r of rows) {
      const n = seen.get(r.ref) ?? 0;
      seen.set(r.ref, n + 1);
      if (n) r.ref = `${r.ref}-${n + 1}`;
    }
    const { data: have } = await waTable().select("sheet_key").eq("source", "google_form");
    const known = new Set(((have ?? []) as { sheet_key: string }[]).map((x) => x.sheet_key));
    const fresh = rows.filter((r) => !known.has(r.sheet_key));
    for (let i = 0; i < fresh.length; i += 200) {
      const { error } = await waTable().upsert(fresh.slice(i, i + 200), { onConflict: "sheet_key", ignoreDuplicates: true });
      if (error) return { added: i, error: (lastError = error.message) };
    }
    return { added: fresh.length };
  } catch (e) {
    return { added: 0, error: (lastError = e instanceof Error ? e.message : "Could not read the sheet.") };
  }
}
