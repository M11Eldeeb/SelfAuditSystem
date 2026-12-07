import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { DriveError, driveAccessToken, ensureFolder, getDriveStatus } from "@/lib/google-drive";
import { readableShape, readableTableName } from "@/lib/backup/readable";

/**
 * Nightly data backup to Google Sheets (migration 0219). One spreadsheet per table in the Drive folder
 * "Portal data backup"; each night the rows added or changed since the night before are appended to it, with the
 * time they were backed up in the first column. Nothing already in a sheet is replaced or deleted: a changed row is
 * appended again (its last copy is the newest), a deleted row stays as it was.
 * Each call works for under a minute and saves how far it got, so the next call (every 5 minutes after working
 * hours) carries on where it stopped - the first night copies everything, later nights only the changes.
 */

// Not backed up: sign-in secrets and tokens (they must never sit in a spreadsheet), the browsers' push keys, the
// backup's own bookkeeping, and caches the portal rebuilds by itself.
const SKIP = new Set([
  "self_audit_cron_secret",
  "portal_link_secret",
  "self_audit_google_drive_connection",
  "self_audit_google_sheets_connection",
  "self_audit_docs_connection",
  "self_audit_email_connection",
  "self_audit_invoicing_connection",
  "self_audit_queue_push",
  "self_audit_backup_state",
  "self_audit_already_scrapped_cache",
  "self_audit_do_not_scrap_cache",
  "self_audit_cache_fingerprints",
]);

const SHEETS = "https://sheets.googleapis.com/v4/spreadsheets";
const DRIVE = "https://www.googleapis.com/drive/v3";
const BUDGET_MS = 45_000; // the route may run 60 s
const PAGE = 1500; // rows read from the database at a time
const MAX_CELLS = 9_000_000; // Google allows 10 million cells per spreadsheet
const MAX_CELL_TEXT = 49_000; // and 50,000 characters per cell
const MAX_REQUEST = 4_000_000; // bytes of values per append request

type State = {
  table_name: string;
  spreadsheet_id: string | null;
  part: number;
  tab: string | null;
  columns: string[] | null;
  cells: number;
  since_xid: number | null;
  pass_xid: number | null;
  after_ctid: string | null;
  pass_day: string | null;
  rows_total: number;
  last_rows: number;
  last_run_at: string | null;
  last_error: string | null;
};

export type BackupResult = { ok: boolean; error?: string; done: number; pending: number; appended: number; tables: { table: string; rows: number; error?: string }[] };

async function google<T>(token: string, url: string, init: RequestInit = {}, tries = 3): Promise<T> {
  const res = await fetch(url, { ...init, headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json", ...(init.headers as Record<string, string>) }, cache: "no-store" });
  // Google allows about 60 writes a minute: when it says "too many", wait a little and try again.
  if ((res.status === 429 || res.status >= 500) && tries > 1) {
    await new Promise((r) => setTimeout(r, 4_000));
    return google<T>(token, url, init, tries - 1);
  }
  const json = (await res.json().catch(() => ({}))) as T & { error?: { message?: string } };
  if (!res.ok) throw new DriveError(`Google answered ${res.status}: ${json.error?.message ?? "no details"}`, res.status);
  return json;
}

const cell = (v: unknown): string | number | boolean => {
  if (v === null || v === undefined) return "";
  if (typeof v === "number" || typeof v === "boolean") return v;
  const s = typeof v === "string" ? v : JSON.stringify(v);
  return s.length > MAX_CELL_TEXT ? `${s.slice(0, MAX_CELL_TEXT)}…[cut: ${s.length} characters]` : s;
};

const quoteTab = (tab: string) => `'${tab.replace(/'/g, "''")}'`;

/** A new spreadsheet in the backup folder, its one tab sized to the table's columns. */
async function newSpreadsheet(token: string, folderId: string, name: string, tab: string, width: number): Promise<string> {
  // One left over from a run that stopped half-way is used again, so the folder never has two of the same name.
  const q = `'${folderId}' in parents and name = '${name.replace(/['\\]/g, "")}' and mimeType = 'application/vnd.google-apps.spreadsheet' and trashed = false`;
  const found = await google<{ files?: { id: string }[] }>(token, `${DRIVE}/files?${new URLSearchParams({ q, fields: "files(id)", pageSize: "1", supportsAllDrives: "true", includeItemsFromAllDrives: "true", corpora: "allDrives" })}`);
  const file = found.files?.[0] ?? (await google<{ id: string }>(token, `${DRIVE}/files?supportsAllDrives=true&fields=id`, {
    method: "POST",
    body: JSON.stringify({ name, mimeType: "application/vnd.google-apps.spreadsheet", parents: [folderId] }),
  }));
  const meta = await google<{ sheets: { properties: { sheetId: number } }[] }>(token, `${SHEETS}/${file.id}?fields=sheets.properties.sheetId`);
  await google(token, `${SHEETS}/${file.id}:batchUpdate`, {
    method: "POST",
    body: JSON.stringify({
      requests: [
        { updateSheetProperties: { properties: { sheetId: meta.sheets[0].properties.sheetId, title: tab, gridProperties: { rowCount: 2, columnCount: width, frozenRowCount: 1 } }, fields: "title,gridProperties(rowCount,columnCount,frozenRowCount)" } },
      ],
    }),
  });
  return file.id;
}

async function addTab(token: string, spreadsheetId: string, tab: string, width: number) {
  await google(token, `${SHEETS}/${spreadsheetId}:batchUpdate`, {
    method: "POST",
    body: JSON.stringify({ requests: [{ addSheet: { properties: { title: tab, gridProperties: { rowCount: 2, columnCount: width, frozenRowCount: 1 } } } }] }),
  });
}

async function append(token: string, spreadsheetId: string, tab: string, rows: (string | number | boolean)[][], header: string[] | null) {
  // A fresh tab has two empty rows: the header goes into it, then the rows are appended below.
  if (header) await google(token, `${SHEETS}/${spreadsheetId}/values/${encodeURIComponent(`${quoteTab(tab)}!A1`)}?valueInputOption=RAW`, { method: "PUT", body: JSON.stringify({ values: [header] }) });
  let i = 0;
  while (i < rows.length) {
    const chunk: (string | number | boolean)[][] = [];
    let size = 0;
    while (i < rows.length && (chunk.length === 0 || size < MAX_REQUEST)) {
      size += JSON.stringify(rows[i]).length;
      chunk.push(rows[i++]);
    }
    await google(token, `${SHEETS}/${spreadsheetId}/values/${encodeURIComponent(`${quoteTab(tab)}!A1`)}:append?valueInputOption=RAW&insertDataOption=INSERT_ROWS`, { method: "POST", body: JSON.stringify({ values: chunk }) });
  }
}

const sameColumns = (a: string[] | null, b: string[]) => !!a && a.length === b.length && a.every((c, i) => c === b[i]);

/** Appends one page of rows to the table's sheet: a new tab when its columns changed, a new spreadsheet before the cell limit. */
async function write(token: string, folderId: string, st: State, name: string, columns: string[], header: string[], values: (string | number | boolean)[][], stamp: string) {
  const width = header.length;
  let fresh = false;
  if (!st.spreadsheet_id || st.cells + (values.length + 1) * width > MAX_CELLS) {
    if (st.spreadsheet_id) st.part += 1;
    st.tab = "data";
    st.spreadsheet_id = await newSpreadsheet(token, folderId, st.part > 1 ? `${name} (part ${st.part})` : name, st.tab, width);
    st.cells = width;
    st.columns = columns;
    fresh = true;
  } else if (!sameColumns(st.columns, columns)) {
    // The table's columns changed (a portal update): its rows carry on in a new tab with the new header.
    st.tab = `data from ${stamp.slice(0, 16)}`;
    await addTab(token, st.spreadsheet_id, st.tab, width);
    st.cells += width;
    st.columns = columns;
    fresh = true;
  }
  await append(token, st.spreadsheet_id!, st.tab!, values, fresh ? header : null);
  st.cells += values.length * width;
}

const utcDay = () => new Date().toISOString().slice(0, 10);

/**
 * The two copies: "exact" (every column as stored, for restoring the database) and "readable" (references written as
 * names, plain headers, Saudi time - for working from Excel if the portal is ever down).
 */
export type BackupMode = "exact" | "readable";

// The readable copy also leaves out the portal's own bookkeeping, which means nothing outside it.
const SKIP_READABLE = new Set([
  ...SKIP,
  "self_audit_claim_hashes",
  "self_audit_upload_batch_kept_claims",
  "self_audit_drive_folders",
  "self_audit_page_visits",
  "self_audit_login_failures",
  "self_audit_view_as_log",
  "self_audit_docs_index",
  "self_audit_docs_sync",
  "self_audit_sub_dealer_sync",
  "self_audit_feature_flags",
  "self_audit_mail_templates",
  "self_audit_mail_settings",
  "self_audit_email_log",
  "self_audit_qc_exports",
]);

type Shape = (columns: string[], rows: Record<string, unknown>[], stamp: string, firstCopy: boolean) => { header: string[]; values: (string | number | boolean)[][] };

const exactShape: Shape = (columns, rows, stamp) => ({
  header: ["backed_up_at", ...columns],
  values: rows.map((r) => [stamp, ...columns.map((c) => cell(r[c]))]),
});

const MODES: Record<BackupMode, { prefix: string; folderKey: string; folder: string; rpc: string; skip: Set<string>; name: (table: string) => string; shape: Shape }> = {
  exact: { prefix: "", folderKey: "backup:root", folder: "Portal data backup", rpc: "backup_rows", skip: SKIP, name: (t) => t, shape: exactShape },
  readable: { prefix: "readable:", folderKey: "backup:readable", folder: "Portal data backup (readable)", rpc: "backup_readable_rows", skip: SKIP_READABLE, name: readableTableName, shape: readableShape },
};

export async function runDataBackup(modeKey: BackupMode = "exact"): Promise<BackupResult> {
  const mode = MODES[modeKey];
  const started = Date.now();
  const left = () => BUDGET_MS - (Date.now() - started);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const admin = createAdminClient() as any;
  const result: BackupResult = { ok: true, done: 0, pending: 0, appended: 0, tables: [] };

  const drive = await getDriveStatus();
  if (!drive) return { ...result, ok: false, error: "Google Drive is not connected." };
  let token: string;
  let folderId: string;
  try {
    token = await driveAccessToken();
    folderId = await ensureFolder(mode.folderKey, mode.folder, drive.rootFolderId);
  } catch (e) {
    return { ...result, ok: false, error: e instanceof Error ? e.message : String(e) };
  }

  const [{ data: tables, error: tErr }, { data: saved }, { data: snap }] = await Promise.all([
    admin.rpc("backup_tables"),
    admin.from("self_audit_backup_state").select("*"),
    admin.rpc("backup_snapshot_xid"),
  ]);
  if (tErr || !tables) return { ...result, ok: false, error: tErr?.message ?? "Could not list the tables." };
  const states = new Map<string, State>(((saved ?? []) as State[]).map((s) => [s.table_name, s]));
  const today = utcDay();
  const save = (st: State) => admin.from("self_audit_backup_state").upsert({ ...st, last_run_at: new Date().toISOString() });

  for (const { table_name, columns } of tables as { table_name: string; columns: string[] }[]) {
    if (mode.skip.has(table_name)) continue;
    const key = mode.prefix + table_name;
    const st: State = states.get(key) ?? {
      table_name: key, spreadsheet_id: null, part: 1, tab: null, columns: null, cells: 0, since_xid: null, pass_xid: null, after_ctid: null, pass_day: null, rows_total: 0, last_rows: 0, last_run_at: null, last_error: null,
    };
    if (st.pass_xid == null) {
      if (st.pass_day === today) {
        result.done++;
        continue; // tonight's pass is finished
      }
      if (left() < 5_000) {
        result.pending++;
        continue;
      }
      st.pass_xid = Number(snap);
      st.after_ctid = null;
      st.pass_day = today;
      st.last_rows = 0;
    }
    let rows = 0;
    try {
      while (left() > 8_000) {
        const { data, error } = await admin.rpc(mode.rpc, { p_table: table_name, p_since: st.since_xid, p_after: st.after_ctid, p_limit: PAGE });
        if (error) throw new Error(error.message);
        const page = ((data?.rows ?? []) as [string, Record<string, unknown>][]);
        if (!page.length) {
          st.since_xid = st.pass_xid; // done: tomorrow starts from tonight's snapshot
          st.pass_xid = null;
          st.after_ctid = null;
          break;
        }
        const stamp = new Date().toISOString().replace("T", " ").slice(0, 19);
        const shaped = mode.shape(columns, page.map((p) => p[1]), stamp, st.since_xid == null);
        await write(token, folderId, st, mode.name(table_name), columns, shaped.header, shaped.values, stamp);
        st.after_ctid = page[page.length - 1][0];
        st.rows_total += page.length;
        st.last_rows += page.length;
        rows += page.length;
        st.last_error = null;
        await save(st);
      }
      st.last_error = null;
    } catch (e) {
      st.last_error = (e instanceof Error ? e.message : String(e)).slice(0, 500);
      result.ok = false;
    }
    await save(st);
    result.appended += rows;
    if (rows || st.last_error) result.tables.push({ table: table_name, rows, ...(st.last_error ? { error: st.last_error } : {}) });
    // Out of time, the pass carries on at the next call.
    if (st.pass_xid == null) result.done++;
    else result.pending++;
  }
  return result;
}
