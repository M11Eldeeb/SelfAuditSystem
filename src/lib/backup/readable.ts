/**
 * How the readable backup writes a table (migration 0220): plain-language headers, references already turned into
 * names by the database (backup_readable_rows), times in Saudi time, Yes / No, codes such as "in_progress" as
 * "In progress", and lists / details as text. The internal id goes last as "Record ID", only so that a row that
 * was backed up again after a change can be matched with its earlier copy.
 */

type Value = string | number | boolean;

const MAX_CELL_TEXT = 49_000;
// Columns that only the portal uses: the original upload row (kept in the exact backup) and search helpers.
const LEAVE_OUT = new Set(["raw_row", "raw", "search_text", "search", "fts"]);
const WORDS: Record<string, string> = { wip: "WIP", vin: "VIN", qc: "QC", id: "ID", ids: "IDs", ai: "AI", rca: "RCA", url: "URL", sms: "SMS", kpi: "KPI", msi: "MSI", ia: "IA", dms: "DMS", pdf: "PDF", gws: "GWS" };

/** "advisor_id" -> "Advisor", "created_by" -> "Created by", "wip_no" -> "WIP No." */
export function readableHeader(column: string): string {
  const parts = column.replace(/_id$/, "").split("_").filter(Boolean);
  const text = parts.map((w, i) => (w === "no" && i === parts.length - 1 ? "No." : (WORDS[w] ?? w))).join(" ");
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** "self_audit_queue_tickets" -> "Queue tickets", "sub_dealer_claims" -> "Sub dealer claims" */
export function readableTableName(table: string): string {
  return readableHeader(table.replace(/^self_audit_/, ""));
}

const ISO_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?([+-]\d{2}(:\d{2})?|Z)$/;
const CODE = /^[a-z]+(_[a-z0-9]+)+$/;
const WORDY_COLUMN = /status|result|type|kind|role|stage|state|service|purpose|reason|outcome|decision|priority|level|category/;

const saudiTime = (iso: string) => new Date(new Date(iso).getTime() + 3 * 3600_000).toISOString().slice(0, 16).replace("T", " ");
const words = (code: string) => {
  const t = code.split("_").map((w) => WORDS[w] ?? w).join(" ");
  return t.charAt(0).toUpperCase() + t.slice(1);
};

function text(v: unknown, column: string, depth = 0): string {
  if (v === null || v === undefined || v === "") return "";
  if (typeof v === "boolean") return v ? "Yes" : "No";
  if (typeof v === "number") return String(v);
  if (typeof v === "string") {
    if (ISO_TIME.test(v)) return saudiTime(v);
    if (CODE.test(v)) return words(v);
    if (/^[a-z]{2,20}$/.test(v) && WORDY_COLUMN.test(column)) return words(v);
    return v;
  }
  if (Array.isArray(v)) return v.map((x) => text(x, column, depth + 1)).filter(Boolean).join(depth ? ", " : " | ");
  if (typeof v === "object") {
    if (depth > 1) return JSON.stringify(v);
    return Object.entries(v as Record<string, unknown>)
      .map(([k, x]) => [readableHeader(k), text(x, k, depth + 1)])
      .filter(([, x]) => x)
      .map(([k, x]) => `${k}: ${x}`)
      .join("; ");
  }
  return String(v);
}

function value(v: unknown, column: string): Value {
  if (typeof v === "number") return v;
  const s = text(v, column);
  return s.length > MAX_CELL_TEXT ? `${s.slice(0, MAX_CELL_TEXT)}… [cut]` : s;
}

export function readableShape(columns: string[], rows: Record<string, unknown>[], stamp: string, firstCopy: boolean): { header: string[]; values: Value[][] } {
  const shown = columns.filter((c) => c !== "id" && !LEAVE_OUT.has(c));
  const hasId = columns.includes("id");
  const hasCreated = columns.includes("created_at");
  const backup = saudiTime(`${stamp.replace(" ", "T")}Z`);
  const recent = Date.now() - 36 * 3600_000;
  const entry = (r: Record<string, unknown>) => {
    if (firstCopy) return "First copy";
    if (!hasCreated) return "New or changed";
    const created = Date.parse(String(r.created_at ?? ""));
    return Number.isFinite(created) && created >= recent ? "New" : "Changed";
  };
  return {
    header: ["Backup date", "Entry", ...shown.map(readableHeader), ...(hasId ? ["Record ID"] : [])],
    values: rows.map((r) => [backup, entry(r), ...shown.map((c) => value(r[c], c)), ...(hasId ? [String(r.id ?? "")] : [])]),
  };
}
