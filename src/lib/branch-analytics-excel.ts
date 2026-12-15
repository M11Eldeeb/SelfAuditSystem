import "server-only";
import ExcelJS from "exceljs";
import type { AuditPoint, BranchAnalytics, DepartmentTrend } from "@/lib/branch-analytics";

// A branch's audit analytics as an Excel workbook (kept apart so the pages do not load exceljs).

function header(ws: ExcelJS.Worksheet) {
  const head = ws.getRow(1);
  head.font = { bold: true, color: { argb: "FFFFFFFF" } };
  head.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF16191D" } };
  head.alignment = { vertical: "middle" };
  ws.views = [{ state: "frozen", ySplit: 1 }];
}

/** Green from 90, amber from 75, red below - the same bands as the score badges on the site. */
function paint(cell: ExcelJS.Cell, pct: number | null | undefined) {
  if (pct == null) return;
  const argb = pct >= 90 ? "FFD1FAE5" : pct >= 75 ? "FFFEF3C7" : "FFFEE2E2";
  cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb } };
}

function pointsSheet(wb: ExcelJS.Workbook, name: string, rows: AuditPoint[]) {
  const ws = wb.addWorksheet(name);
  ws.columns = [
    { header: "Source", key: "source", width: 16 },
    { header: "Department", key: "department", width: 24 },
    { header: "Checkpoint", key: "label", width: 70 },
    { header: "Average %", key: "pct", width: 12 },
    { header: "Latest %", key: "latest", width: 11 },
    { header: "Audits counted", key: "audits", width: 15 },
    { header: "Recommendation", key: "advice", width: 70 },
  ];
  header(ws);
  for (const r of rows) {
    const row = ws.addRow({ ...r, latest: r.latest ?? "", advice: r.advice ?? "" });
    row.getCell("label").alignment = { wrapText: true, vertical: "top" };
    row.getCell("advice").alignment = { wrapText: true, vertical: "top" };
    paint(row.getCell("pct"), r.pct);
    paint(row.getCell("latest"), r.latest);
  }
}

function trendSheet(wb: ExcelJS.Workbook, name: string, t: DepartmentTrend) {
  const ws = wb.addWorksheet(name);
  ws.columns = [{ header: "Department", key: "d", width: 26 }, ...t.columns.map((c, i) => ({ header: c, key: `c${i}`, width: 11 }))];
  header(ws);
  for (const r of t.rows) {
    const row = ws.addRow({ d: r.label, ...Object.fromEntries(r.values.map((v, i) => [`c${i}`, v ?? ""])) });
    r.values.forEach((v, i) => paint(row.getCell(i + 2), v));
  }
}

export async function branchAnalyticsWorkbook(a: BranchAnalytics): Promise<ArrayBuffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = "MG Warranty Management";
  wb.created = new Date();

  const summary = wb.addWorksheet("Summary");
  summary.columns = [{ key: "k", width: 30 }, { key: "v", width: 60 }];
  const line = (k: string, v: string | number | null) => summary.addRow({ k, v: v ?? "" }).getCell("k").font = { bold: true };
  line("Branch", a.branch.name);
  line("Exported", new Date().toLocaleString("en-GB", { timeZone: "Asia/Riyadh" }));
  line("Standing (all-time average)", a.rank ? `#${a.rank} of ${a.ranked}` : "Not ranked (closed branch)");
  line("All-time average %", a.average);
  line("Audits on file", a.auditCount);
  line("Latest score %", a.latest ? `${a.latest.score} (${a.latest.label}, ${a.latest.date})` : "");
  line("Best score %", a.best ? `${a.best.score} (${a.best.label}, ${a.best.date})` : "");
  line("Lowest score %", a.worst ? `${a.worst.score} (${a.worst.label}, ${a.worst.date})` : "");
  if (a.latestDepartments) {
    summary.addRow({});
    summary.addRow({ k: `Departments - ${a.latestDepartments.source}, ${a.latestDepartments.date}`, v: "" }).getCell("k").font = { bold: true };
    for (const d of a.latestDepartments.rows) {
      const row = summary.addRow({ k: d.label, v: d.pct });
      paint(row.getCell("v"), d.pct);
      row.getCell("v").alignment = { horizontal: "left" };
    }
  }

  const history = wb.addWorksheet("Score history");
  history.columns = [
    { header: "Date", key: "date", width: 13 },
    { header: "Type", key: "kind", width: 14 },
    { header: "Audit", key: "label", width: 44 },
    { header: "Score %", key: "score", width: 11 },
  ];
  header(history);
  for (const p of [...a.points].reverse()) {
    const row = history.addRow({ date: p.date, kind: p.kind === "self" ? "Self audit" : "Internal audit", label: p.label, score: p.score });
    paint(row.getCell("score"), p.score);
  }

  pointsSheet(wb, "Low points", a.lows);
  pointsSheet(wb, "High points", a.highs);
  pointsSheet(wb, "All checkpoints", a.all);
  trendSheet(wb, "Self audit departments", a.selfDepartments);
  trendSheet(wb, "Internal audit departments", a.internalDepartments);

  return (await wb.xlsx.writeBuffer()) as ArrayBuffer;
}
