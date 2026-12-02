import ExcelJS from "exceljs";
import { dealerCodeOf } from "@/lib/complaints/codes";

// The DMS "Technicians Activity Report" in any sheet of a workbook (the daily e-mail's file has a daily "Tech" sheet and a
// month-to-date "Total" sheet; a report saved straight from the DMS has one). Each report: its period (From / To on the first
// row) and one row per technician: Code, Name, Type, Team, Sold, Taken, Efficiency, Attended, To Jobs, To Idle, ..., Branch Code.

export type TechRow = { dealer: string; code: string; name: string; team: string | null; sold: number; taken: number; attended: number; toJobs: number; toIdle: number };
export type TechReport = { sheet: string; from: string; to: string; rows: TechRow[] };

const text = (v: ExcelJS.CellValue): string => {
  if (v == null) return "";
  if (v instanceof Date) return v.toISOString();
  if (typeof v === "object") {
    const o = v as { result?: unknown; text?: unknown; richText?: { text: string }[] };
    if (o.result !== undefined) return String(o.result ?? "");
    if (o.richText) return o.richText.map((r) => r.text).join("");
    if (o.text !== undefined) return String(o.text);
  }
  return String(v).trim();
};
const num = (v: ExcelJS.CellValue): number => {
  const raw = typeof v === "object" && v && "result" in (v as object) ? (v as { result: unknown }).result : v;
  const n = typeof raw === "number" ? raw : Number(String(raw ?? "").replace(/,/g, ""));
  return Number.isFinite(n) ? n : 0;
};
/** A date cell (or "29/11/2026", "2026-11-29") as YYYY-MM-DD. */
function day(v: ExcelJS.CellValue): string | null {
  const raw = typeof v === "object" && v && !(v instanceof Date) && "result" in (v as object) ? (v as { result: unknown }).result : v;
  if (raw instanceof Date) return new Date(raw.getTime() + 12 * 3600_000).toISOString().slice(0, 10);
  if (typeof raw === "number" && raw > 40000 && raw < 60000) return new Date(Date.UTC(1899, 11, 30) + raw * 86_400_000).toISOString().slice(0, 10);
  const s = String(raw ?? "").trim();
  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m) return `${m[1]}-${m[2].padStart(2, "0")}-${m[3].padStart(2, "0")}`;
  m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})/);
  if (m) return `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;
  return null;
}

export async function parseTechReports(bytes: ArrayBuffer | Buffer): Promise<TechReport[]> {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(bytes as ArrayBuffer);
  const out: TechReport[] = [];
  for (const ws of wb.worksheets) {
    // The header row: Code, Name ... Sold, Taken ... Attended, To Jobs.
    let head = 0;
    const col: Record<string, number> = {};
    for (let r = 1; r <= Math.min(ws.rowCount, 30) && !head; r++) {
      const cells = (ws.getRow(r).values as ExcelJS.CellValue[]) ?? [];
      const at = (re: RegExp) => cells.findIndex((c) => re.test(text(c).toLowerCase()));
      const sold = at(/^sold$/);
      const taken = at(/^taken$/);
      const code = at(/^code$/);
      if (sold > 0 && taken > 0 && code > 0) {
        head = r;
        Object.assign(col, { code, name: at(/^name$/), type: at(/^type$/), team: at(/^team$/), sold, taken, attended: at(/^attended$/), toJobs: at(/^to jobs$/), toIdle: at(/^to idle$/), branch: at(/^branch( code)?$/) });
      }
    }
    if (!head) continue;
    // The period: "From:" and "To:" in the rows above.
    let from: string | null = null;
    let to: string | null = null;
    for (let r = 1; r < head; r++) {
      const cells = (ws.getRow(r).values as ExcelJS.CellValue[]) ?? [];
      cells.forEach((c, i) => {
        const t = text(c).toLowerCase();
        if (/^from:?$/.test(t)) from ??= day(cells[i + 1]) ?? day(cells[i + 2]);
        if (/^to:?$/.test(t)) to ??= day(cells[i + 1]) ?? day(cells[i + 2]);
      });
    }
    if (!from || !to || from > to) continue;
    const rows: TechRow[] = [];
    let block: string | null = null; // the branch heading the rows below it
    for (let r = head + 1; r <= ws.rowCount; r++) {
      const v = (ws.getRow(r).values as ExcelJS.CellValue[]) ?? [];
      const code = text(v[col.code]);
      const name = col.name > 0 ? text(v[col.name]) : "";
      if (/^grand totals?$/i.test(code)) break;
      if (!name) {
        const d = dealerCodeOf(code);
        if (d) block = d;
        continue; // a branch or team heading, or its total
      }
      if (col.type > 0 && text(v[col.type]) && !/^t$/i.test(text(v[col.type]))) continue; // technicians only
      const dealer = (col.branch > 0 && dealerCodeOf(text(v[col.branch]))) || block;
      if (!dealer || !code) continue;
      rows.push({
        dealer,
        code: code.replace(/\.0+$/, ""),
        name: name.replace(/\s+/g, " ").trim(),
        team: col.team > 0 ? text(v[col.team]) || null : null,
        sold: num(v[col.sold]),
        taken: num(v[col.taken]),
        attended: col.attended > 0 ? num(v[col.attended]) : 0,
        toJobs: col.toJobs > 0 ? num(v[col.toJobs]) : 0,
        toIdle: col.toIdle > 0 ? num(v[col.toIdle]) : 0,
      });
    }
    if (rows.length) out.push({ sheet: ws.name, from, to, rows });
  }
  return out;
}
