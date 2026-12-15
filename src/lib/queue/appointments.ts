import "server-only";
import ExcelJS from "exceljs";
import { createAdminClient } from "@/lib/supabase/admin";
import { fetchLatestMailSpreadsheet, getInvoicingConnection } from "@/lib/invoicing/gmail-reader";
import { JIAD_DEALER_CODE_SUFFIX_MAP } from "@/lib/parse-claims";
import { dealerCodeOf } from "@/lib/complaints/codes";
import { normalizeMobile } from "@/lib/queue/core";
import type { QueueAccess } from "@/lib/queue/server";

/**
 * The DMS appointments sheet ("Appointment Detail ..."): a header row (COMPANY, COMPANY Name, ..., Wip No, Start Date,
 * Time In, Chassis Number, Customer Name, Telephone Number, ...), then per branch a "COMPANY: 2102" line and its rows.
 * The branch is the dealer code at the start of "COMPANY Name" (B7 MG Jed Madinah Rd -> Jeddah Madina Rd). "Time In" is
 * hours.minutes as a number (14.3 = 14:30, 8.45 = 08:45).
 */
const QUERY = `subject:(appointment) has:attachment newer_than:4d`;
const SUBJECT = /appointment/i;

const COLS = {
  company: ["company name"],
  status: ["app status", "status"],
  wip: ["wip no", "wip number", "wip"],
  date: ["start date", "date due in", "appointment date"],
  time: ["time in", "start time", "time"],
  vin: ["chassis number", "vin"],
  name: ["customer name"],
  phone: ["telephone number", "mobile", "phone"],
  description: ["description"],
  reception: ["service reception", "service advisor"],
  code: ["appointment code"],
  agent: ["agent name"],
} as const;

export type ParsedAppointment = {
  /** The branch's dealer code; empty in a one-branch sheet (the "Diary 7 Day Summary"), whose branch the uploader gives. */
  dealer: string;
  wip_no: string;
  appt_date: string; // YYYY-MM-DD
  appt_time: string | null; // HH:MM
  customer_name: string | null;
  mobile: string | null;
  vin: string | null;
  description: string | null;
  service_reception: string | null;
  status_text: string | null;
  appointment_code: string | null;
};

const norm = (s: string) => s.toLowerCase().replace(/\s+/g, " ").trim();

function text(v: ExcelJS.CellValue): string {
  if (v == null) return "";
  if (v instanceof Date) return v.toISOString();
  if (typeof v === "object") {
    const o = v as { text?: string; result?: unknown; richText?: { text: string }[] };
    if (o.richText) return o.richText.map((r) => r.text).join("");
    if (o.text != null) return String(o.text);
    if (o.result != null) return String(o.result);
    return "";
  }
  return String(v);
}

function dateOf(v: ExcelJS.CellValue): string | null {
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  const s = text(v).trim();
  const dmy = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})/);
  if (dmy) return `${dmy[3]}-${dmy[2].padStart(2, "0")}-${dmy[1].padStart(2, "0")}`;
  const iso = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  return iso ? `${iso[1]}-${iso[2]}-${iso[3]}` : null;
}

/** 14.3 -> 14:30, 8.45 -> 08:45, "9:15" -> 09:15, a time cell -> HH:MM; null when it is not a time of day. */
function timeOf(v: ExcelJS.CellValue): string | null {
  let h: number, m: number;
  if (v instanceof Date) {
    h = v.getUTCHours();
    m = v.getUTCMinutes();
  } else if (typeof v === "number") {
    if (v > 0 && v < 1) {
      const mins = Math.round(v * 24 * 60); // a fraction of a day (Excel time)
      h = Math.floor(mins / 60);
      m = mins % 60;
    } else {
      const [hh, mm = "0"] = v.toFixed(2).split(".");
      h = Number(hh);
      m = Number(mm);
    }
  } else {
    const s = text(v).trim();
    const hm = s.match(/^(\d{1,2})[:.](\d{1,2})/) ?? s.match(/^(\d{1,2})$/);
    if (!hm) return null;
    h = Number(hm[1]);
    m = Number((hm[2] ?? "0").padEnd(2, "0").slice(0, 2));
  }
  if (!(h >= 0 && h < 24 && m >= 0 && m < 60)) return null;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

/**
 * The one-branch sheet a branch prints for itself ("Diary 7 Day Summary"): a header row (WIP, Reg no, Time Due In, Name,
 * Make/model, Phone number, Code, Service text, ...), then per day a "Date due in: 03/12/2026" line, its rows and a
 * "Total for ..." line. No branch and no VIN in it. "Time Due In" is hours.minutes (8.27 = 08:27); the phone is
 * "Mobile: 05...".
 */
function parseDiary(ws: ExcelJS.Worksheet): ParsedAppointment[] {
  const out: ParsedAppointment[] = [];
  const col: Record<string, number> = {};
  let date: string | null = null;
  ws.eachRow({ includeEmpty: false }, (row) => {
    const values = row.values as ExcelJS.CellValue[];
    if (!col.wip) {
      const cells = values.map((v) => norm(text(v)));
      if (!cells.includes("time due in")) return;
      const find = (...names: string[]) => names.map((x) => cells.indexOf(x)).find((x) => x > 0) ?? 0;
      Object.assign(col, { wip: find("wip"), time: find("time due in"), name: find("name"), phone: find("phone number", "phone"), code: find("code"), service: find("service text"), reg: find("reg no") });
      return;
    }
    const first = values.map((v) => text(v).trim()).find(Boolean) ?? "";
    const day = first.match(/^date due in:\s*(.+)$/i);
    if (day) {
      date = dateOf(day[1]);
      return;
    }
    const wip = text(values[col.wip]).replace(/\D/g, "").replace(/^0+/, "");
    if (!date || !wip || !/^\d+$/.test(text(values[col.wip]).trim())) return; // "Total for ..." and the other lines
    const clean = (v: ExcelJS.CellValue, n: number) => text(v).replace(/\s+/g, " ").trim().slice(0, n) || null;
    const code = clean(col.code ? values[col.code] : null, 40);
    const reg = clean(col.reg ? values[col.reg] : null, 20);
    const service = clean(col.service ? values[col.service] : null, 280);
    out.push({
      dealer: "",
      wip_no: wip,
      appt_date: date,
      appt_time: timeOf(values[col.time]),
      customer_name: clean(values[col.name], 120),
      mobile: normalizeMobile(text(col.phone ? values[col.phone] : "").match(/(?:\+?966|0)?5\d{8}/)?.[0] ?? ""),
      vin: null,
      description: [service, reg ? `Plate ${reg}` : ""].filter(Boolean).join(" · ") || null,
      service_reception: null,
      status_text: null,
      appointment_code: code && /[a-z0-9]/i.test(code) ? code : null,
    });
  });
  return out;
}

export async function parseAppointmentsSheet(bytes: Buffer | ArrayBuffer): Promise<ParsedAppointment[]> {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(bytes as ArrayBuffer);
  const out: ParsedAppointment[] = [];
  for (const ws of wb.worksheets) {
    const diary = parseDiary(ws);
    if (diary.length) return diary;
    let header = 0;
    const col: Partial<Record<keyof typeof COLS, number>> = {};
    ws.eachRow({ includeEmpty: false }, (row, n) => {
      const values = row.values as ExcelJS.CellValue[];
      if (!header) {
        const cells = values.map((v) => norm(text(v)));
        if (!cells.includes("telephone number") && !cells.includes("wip no")) return;
        header = n;
        for (const [k, names] of Object.entries(COLS) as [keyof typeof COLS, readonly string[]][]) {
          const i = names.map((x) => cells.indexOf(x)).find((x) => x > 0);
          if (i) col[k] = i;
        }
        return;
      }
      const at = (k: keyof typeof COLS) => (col[k] ? values[col[k]!] : null);
      const company = text(at("company")).trim();
      if (/^company:/i.test(company)) return; // the "COMPANY: 2102" line before each branch
      const dealer = dealerCodeOf(company);
      const wip = text(at("wip")).replace(/\D/g, "").replace(/^0+/, "");
      const date = dateOf(at("date"));
      if (!dealer || !wip || !date) return;
      const clean = (v: ExcelJS.CellValue, n: number) => text(v).replace(/\s+/g, " ").trim().slice(0, n) || null;
      out.push({
        dealer,
        wip_no: wip,
        appt_date: date,
        appt_time: timeOf(at("time")),
        customer_name: clean(at("name"), 120),
        mobile: normalizeMobile(text(at("phone"))),
        vin: clean(at("vin"), 30)?.toUpperCase() ?? null,
        description: clean(at("description"), 300),
        service_reception: clean(at("reception"), 120),
        status_text: clean(at("status"), 40),
        appointment_code: clean(at("code"), 40),
      });
    });
    if (out.length) break;
  }
  return out;
}

export const APPOINTMENT_BUCKET = "queue-appointments";

/** Who uploads the appointments sheet: the warranty officers (every branch), and a branch's reception and service managers (their branch). */
export const canUploadAppointments = (a: QueueAccess) => !a.user.viewOnly && (a.admin || (a.role === "manager" && !a.allBranches && !!a.branchId));

/** Keeps the file: the latest one for every branch, or of one branch (the one before is replaced). Null when it could not be kept. */
export async function keepAppointmentsFile(bytes: ArrayBuffer | Buffer, branchId: string | null): Promise<string | null> {
  const path = `latest/${branchId ?? "all"}.xlsx`;
  const body = Buffer.isBuffer(bytes) ? bytes : Buffer.from(bytes);
  const { error } = await createAdminClient().storage.from(APPOINTMENT_BUCKET).upload(path, body, { contentType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", upsert: true });
  return error ? null : path;
}

/**
 * Saves the rows (one per branch + WIP + date; a later file updates the same appointment), of `onlyBranch` when given.
 * Returns rows saved.
 */
export async function saveAppointments(
  rows: ParsedAppointment[],
  source: "mail" | "upload",
  onlyBranch: string | null = null,
  /** The branch of a one-branch sheet's rows (they carry no dealer code). */
  sheetBranch: string | null = null
): Promise<{ saved: number; skipped: number; error?: string }> {
  const admin = createAdminClient();
  const { data: branches } = await admin.from("self_audit_branches").select("id, code");
  const idByCode = new Map((branches ?? []).map((b) => [b.code.toUpperCase(), b.id]));
  const now = new Date().toISOString();
  const seen = new Set<string>();
  const full = [];
  let skipped = 0;
  for (const { dealer, ...r } of rows) {
    const branch_id = dealer ? idByCode.get(JIAD_DEALER_CODE_SUFFIX_MAP[dealer] ?? "") : sheetBranch;
    const key = `${branch_id}|${r.wip_no}|${r.appt_date}`;
    if (!branch_id || (onlyBranch && branch_id !== onlyBranch) || seen.has(key)) {
      skipped++;
      continue;
    }
    seen.add(key);
    full.push({ ...r, branch_id, source, imported_at: now });
  }
  for (let i = 0; i < full.length; i += 500) {
    const { error } = await admin.from("self_audit_queue_appointments").upsert(full.slice(i, i + 500), { onConflict: "branch_id,wip_no,appt_date" });
    if (error) return { saved: i, skipped, error: error.message };
  }
  await verifyByAppointments();
  return { saved: full.length, skipped };
}

/**
 * Tickets of today whose appointment was not in the sheet when the customer joined: verified by themselves once an
 * appointment of today with the same mobile (or WIP) is there. Never throws.
 */
export async function verifyByAppointments(): Promise<void> {
  try {
    const admin = createAdminClient();
    const today = new Date(Date.now() + 3 * 3_600_000).toISOString().slice(0, 10);
    const { data: tickets } = await admin
      .from("self_audit_queue_tickets")
      .select("id, branch_id, mobile, wip_number")
      .eq("appointment_unverified", true)
      .gte("created_at", new Date(`${today}T00:00:00+03:00`).toISOString())
      .in("status", ["waiting", "called", "in_service", "held"]);
    for (const tk of tickets ?? []) {
      const find = () => admin.from("self_audit_queue_appointments").select("id, wip_no, appt_time").eq("branch_id", tk.branch_id).eq("appt_date", today);
      let { data: a } = await find().eq("mobile", tk.mobile).limit(1).maybeSingle();
      if (!a && tk.wip_number) ({ data: a } = await find().eq("wip_no", tk.wip_number).limit(1).maybeSingle());
      if (!a) continue;
      await admin
        .from("self_audit_queue_tickets")
        .update({
          appointment_unverified: false,
          appointment_checked_at: new Date().toISOString(),
          appointment_checked_by: "DMS sheet",
          appointment_id: a.id,
          ...(a.wip_no ? { wip_number: a.wip_no } : {}),
          ...(a.appt_time ? { appointment_at: new Date(`${today}T${String(a.appt_time).slice(0, 5)}:00+03:00`).toISOString() } : {}),
        })
        .eq("id", tk.id)
        .eq("appointment_unverified", true);
    }
  } catch {
    // the advisor verifies them by hand
  }
}

export type AppointmentImportResult =
  | { status: "imported"; fileName: string; receivedAt: string | null; rows: number; skipped: number }
  | { status: "unchanged"; receivedAt: string | null }
  | { status: "not-found" }
  | { status: "not-connected" }
  | { status: "error"; error: string };

/** The newest appointments e-mail, if it is new (or `force`). Used by the hourly job and the Check e-mail button. */
export async function importLatestAppointmentsMail(opts: { force?: boolean; userId?: string | null } = {}): Promise<AppointmentImportResult> {
  if (!(await getInvoicingConnection())) return { status: "not-connected" };
  const admin = createAdminClient();
  const { data: last } = await admin
    .from("self_audit_queue_appointment_imports")
    .select("gmail_message_id, received_at")
    .eq("source", "mail")
    .order("imported_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  try {
    const mail = await fetchLatestMailSpreadsheet(QUERY, opts.force ? null : last?.gmail_message_id, (s) => SUBJECT.test(s));
    if (mail === "unchanged") return { status: "unchanged", receivedAt: last?.received_at ?? null };
    if (!mail) return { status: "not-found" };
    const rows = await parseAppointmentsSheet(mail.bytes);
    if (!rows.length) return { status: "error", error: `No appointments found in "${mail.fileName}" (expected the DMS Appointment Detail sheet).` };
    const r = await saveAppointments(rows, "mail");
    if (r.error) return { status: "error", error: r.error };
    const storage_path = await keepAppointmentsFile(mail.bytes, null);
    await admin.from("self_audit_queue_appointment_imports").insert({
      source: "mail",
      storage_path,
      gmail_message_id: mail.messageId,
      subject: mail.subject.slice(0, 300),
      received_at: mail.receivedAt,
      file_name: mail.fileName.slice(0, 200),
      rows: r.saved,
      imported_by: opts.userId ?? null,
    });
    return { status: "imported", fileName: mail.fileName, receivedAt: mail.receivedAt, rows: r.saved, skipped: r.skipped };
  } catch (e) {
    return { status: "error", error: e instanceof Error ? e.message : "Import failed." };
  }
}
