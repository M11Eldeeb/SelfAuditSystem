// Complaint cases (complaints team <-> service advisor): the fixed lists, shared by the browser and the server.

export const CX_DOCS = [
  { key: "repair_agreement", label: "Repair Agreement" },
  { key: "job_card", label: "Job Card" },
  { key: "job_card_writeup", label: "Job Card write-up" },
  { key: "gate_pass", label: "Gate Pass" },
  { key: "part_request", label: "Part Request" },
  { key: "goodwill", label: "Goodwill Agreement" },
  { key: "customer_communication", label: "Customer Communication" },
  { key: "other", label: "Other" },
] as const;
export type CxDocKey = (typeof CX_DOCS)[number]["key"];
export const cxDocLabel = (key: string) => CX_DOCS.find((d) => d.key === key)?.label ?? key;
export const isCxDoc = (key: string): key is CxDocKey => CX_DOCS.some((d) => d.key === key);

/** A complaint should be answered and closed within this many hours of being sent to the advisor. */
export const CX_DUE_HOURS = 24;

export const CX_STATUS_LABEL: Record<string, string> = {
  with_advisor: "With the service advisor",
  submitted: "Answered - to review",
  closed: "Closed",
};

/** One WIP of a case: the documents needed, who sends them (default: the case's advisor) and when he submitted them. */
export type CxRequest = { wip: string; docs: string[]; note?: string; advisorId?: string; submittedAt?: string; reply?: string; /** Documents returned for correction: doc key -> why and when. */ fix?: Record<string, { reason: string; at: string }> };

/** One document the complaints team returns for correction. */
export type CxFix = { wip: string; doc: string; reason: string };
export type CxEvent = { at: string; by: string; kind: "created" | "submitted" | "returned" | "closed" | "reopened" | "note"; note?: string };

export const CX_MAX_FILE_BYTES = 500 * 1024 * 1024;
export const CX_MAX_FILES = 80;
export const CX_ALLOWED = /^(image\/|video\/|application\/pdf$)/;

/** A WIP number: exactly 5 digits. */
export const cleanWip = (s: string) => {
  const d = String(s ?? "").trim();
  return /^\d{5}$/.test(d) ? d : null;
};

/** Who sends a WIP's documents: its own advisor, else the case's. */
export const assigneeOf = (c: { advisor_id: string | null }, r: { advisorId?: string }) => r.advisorId || c.advisor_id;

const RIYADH = { timeZone: "Asia/Riyadh", day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", hour12: true } as const;
/** A time stamp in Saudi time, e.g. "17 Dec 2026, 09:40 am". */
export const fmtWhen = (iso: string) => new Date(iso).toLocaleString("en-GB", RIYADH);

/** Time left (or late) to the due time, as "5 h 20 min left" / "3 h late". */
export function dueText(dueAt: string, now = Date.now()): { text: string; late: boolean; soon: boolean } {
  const ms = new Date(dueAt).getTime() - now;
  const abs = Math.abs(ms);
  const h = Math.floor(abs / 3_600_000);
  const m = Math.floor((abs % 3_600_000) / 60_000);
  const t = h >= 24 ? `${Math.floor(h / 24)} d ${h % 24} h` : h ? `${h} h ${m} min` : `${m} min`;
  return ms >= 0 ? { text: `${t} left`, late: false, soon: ms < 4 * 3_600_000 } : { text: `${t} late`, late: true, soon: false };
}
