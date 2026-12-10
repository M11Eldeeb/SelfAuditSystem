import "server-only";
import ExcelJS from "exceljs";
import { TRANSFER_LABEL, conditionOf, regState } from "./fleet";
import type { FleetRow } from "./fleet-server";

/** A date cell. A time is shown as its Saudi day; a text that is not a date is left out. */
const date = (iso: string | null | undefined) => {
  if (!iso) return null;
  const dayOnly = /^\d{4}-\d{2}-\d{2}$/.test(iso);
  const ms = Date.parse(dayOnly ? `${iso}T00:00:00Z` : iso);
  return Number.isNaN(ms) ? null : new Date(Math.floor((ms + (dayOnly ? 0 : 3 * 3_600_000)) / 86_400_000) * 86_400_000);
};
const REG = { ok: "Valid", soon: "Expires within 60 days", expired: "Expired", none: "Not entered" } as const;
const SERVICE = { ok: "OK", soon: "Soon", due: "Due", unknown: "No mileage" } as const;

type Col = { header: string; width: number; date?: boolean; value: (r: FleetRow, branch: (id: string) => string) => string | number | Date | null | undefined };
const COLS: Col[] = [
  { header: "Plate", width: 13, value: (r) => r.plate },
  { header: "Model", width: 14, value: (r) => r.model },
  { header: "VIN", width: 21, value: (r) => r.vin },
  { header: "Branch", width: 18, value: (r) => r.branchName },
  { header: "State", width: 14, value: (r) => (r.loan ? "On loan" : conditionOf(r.condition).label) },
  { header: "Condition", width: 14, value: (r) => conditionOf(r.condition).label },
  { header: "Condition note", width: 30, value: (r) => r.condition_note },
  { header: "Condition since", width: 15, date: true, value: (r) => date(r.condition_at) },
  { header: "With customer", width: 24, value: (r) => r.loan?.customer_name },
  { header: "Agreement", width: 17, value: (r) => r.loan?.ref },
  { header: "WIP number", width: 12, value: (r) => r.loan?.wip_no },
  { header: "Service advisor", width: 22, value: (r) => r.loan?.advisor_name },
  { header: "On loan since", width: 14, date: true, value: (r) => date(r.loan?.handed_over_at) },
  { header: "Agreement expiry", width: 16, date: true, value: (r) => date(r.loan?.expires_at) },
  { header: "Loan overdue", width: 13, value: (r) => (r.loan?.expires_at ? (Date.parse(r.loan.expires_at) < Date.now() ? "Yes" : "No") : null) },
  { header: "Mileage (km)", width: 13, value: (r) => r.km },
  { header: "Last service (km)", width: 16, value: (r) => r.last_service_km },
  { header: "Last service date", width: 16, date: true, value: (r) => date(r.last_service_at) },
  { header: "Next service (km)", width: 16, value: (r) => r.service.nextKm },
  { header: "Km to service", width: 13, value: (r) => r.service.left },
  { header: "Service status", width: 14, value: (r) => SERVICE[r.service.state] },
  { header: "Registration expiry", width: 18, date: true, value: (r) => date(r.reg_expiry) },
  { header: "Registration status", width: 22, value: (r) => REG[regState(r.reg_expiry).state] },
  { header: "Registration serial", width: 18, value: (r) => r.reg_serial },
  { header: "Registration type", width: 16, value: (r) => r.reg_type },
  { header: "Model year", width: 11, value: (r) => (r.reg_year ? Number(r.reg_year) : null) },
  { header: "Colour", width: 11, value: (r) => r.reg_color },
  { header: "Transfer", width: 36, value: (r, branch) => (r.transfer ? `${TRANSFER_LABEL[r.transfer.status]}: ${branch(r.transfer.from_branch)} to ${branch(r.transfer.to_branch)}` : null) },
];

/** The courtesy cars (as listed on the Vehicles tab) as one Excel sheet. */
export async function vehiclesWorkbook(rows: FleetRow[], branches: { id: string; name: string }[]): Promise<Buffer> {
  const name = new Map(branches.map((b) => [b.id, b.name]));
  const branch = (id: string) => name.get(id) ?? "?";
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Courtesy cars", { views: [{ state: "frozen", xSplit: 1, ySplit: 1 }] });
  ws.columns = COLS.map((c) => ({ header: c.header, width: c.width, style: c.date ? { numFmt: "dd-mmm-yyyy" } : {} }));
  for (const r of rows) ws.addRow(COLS.map((c) => c.value(r, branch) ?? null));
  const head = ws.getRow(1);
  head.height = 22;
  head.eachCell((c) => {
    c.font = { bold: true, color: { argb: "FFFFFFFF" } };
    c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF1D1D1F" } };
    c.alignment = { vertical: "middle" };
  });
  ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: COLS.length } };
  return Buffer.from(await wb.xlsx.writeBuffer());
}
