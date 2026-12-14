import { NextResponse } from "next/server";
import ExcelJS from "exceljs";
import { getCurrentUser } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { dashboardClaims } from "@/lib/dashboard/kpis";
import { resolveMonthRange } from "@/lib/dashboard/range";
import { cleanSettlement } from "@/lib/dashboard/cache";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const UUID = /^[0-9a-f-]{36}$/i;
// Every branch (the branches picked, else every active one): the warranty officers and the managers over all branches.
const ALL_BRANCHES = new Set(["officer", "manager", "national_manager"]);
// Their own branch only.
const OWN_BRANCH = new Set(["branch_admin", "service_manager", "workshop_supervisor", "service_advisor", "queue_user"]);

const num = (v: string | number | null | undefined) => {
  const n = typeof v === "number" ? v : Number(String(v ?? "").replace(/,/g, ""));
  return Number.isFinite(n) && String(v ?? "").trim() !== "" ? n : null;
};
const day = (v: string | null | undefined) => (v ? String(v).slice(0, 10).replace(/\//g, "-") : "");

/** The claims behind a warranty dashboard (its branches, repair-end months or settlement number) as an Excel file. */
export async function GET(request: Request) {
  const user = await getCurrentUser();
  if (!user || user.must_change_password) return NextResponse.json({ error: "Not signed in." }, { status: 401 });
  const all = ALL_BRANCHES.has(user.role) || !!user.view_all;
  if (!all && !OWN_BRANCH.has(user.role)) return NextResponse.json({ error: "Not allowed." }, { status: 403 });
  const p = new URL(request.url).searchParams;
  const { from, to } = resolveMonthRange({ from: p.get("from") ?? undefined, to: p.get("to") ?? undefined });
  const settlement = cleanSettlement(p.get("settlement") ?? undefined);

  const admin = createAdminClient();
  const { data: branches } = await admin.from("self_audit_branches").select("id, name, active").order("name");
  const picked = p.getAll("branch").filter((b) => UUID.test(b));
  const scope = all
    ? (branches ?? []).filter((b) => (picked.length ? picked.includes(b.id) : b.active))
    : (branches ?? []).filter((b) => b.id === user.branch_id);
  if (!scope.length) return NextResponse.json({ error: "No branch to export." }, { status: 404 });
  const name = new Map(scope.map((b) => [b.id, b.name]));

  const claims = await dashboardClaims(admin, scope.map((b) => b.id), from, to, settlement);
  claims.sort((a, b) => String(a.repair_end_date ?? "").localeCompare(String(b.repair_end_date ?? "")));

  const wb = new ExcelJS.Workbook();
  wb.creator = "MG Warranty portal";
  const ws = wb.addWorksheet("Claims");
  ws.columns = [
    { header: "Claim no.", key: "claim", width: 18 },
    { header: "Branch", key: "branch", width: 18 },
    { header: "WIP", key: "wip", width: 10 },
    { header: "VIN", key: "vin", width: 20 },
    { header: "Model", key: "model", width: 14 },
    { header: "Labor code", key: "labor", width: 14 },
    { header: "Labor", key: "laborName", width: 30 },
    { header: "Main part", key: "part", width: 30 },
    { header: "Part no.", key: "partNo", width: 16 },
    { header: "Reception date", key: "reception", width: 14 },
    { header: "Repair end", key: "repairEnd", width: 12 },
    { header: "First submit", key: "submit", width: 12 },
    { header: "Verification", key: "verification", width: 12 },
    { header: "Settlement date", key: "settled", width: 14 },
    { header: "Settlement no.", key: "order", width: 18 },
    { header: "Status", key: "status", width: 18 },
    { header: "Claim amount", key: "amount", width: 13 },
    { header: "Adjusted amount", key: "adjusted", width: 15 },
  ];
  for (const c of claims) {
    ws.addRow({
      claim: c.claim_number,
      branch: name.get(c.branch_id) ?? "",
      wip: c.work_order_no ?? "",
      vin: c.vin ?? "",
      model: c.vehicle_model ?? "",
      labor: c.labor_code ?? "",
      laborName: c.labor_name ?? "",
      part: c.part_name ?? c.main_part_name ?? "",
      partNo: c.part_no ?? "",
      reception: day(c.creation_date),
      repairEnd: day(c.repair_end_date),
      submit: day(c.first_submit),
      verification: day(c.verification),
      settled: day(c.settlement),
      order: c.settlement_order ?? "",
      status: c.status ?? "",
      amount: num(c.claim_amount),
      adjusted: num(c.adjusted),
    });
  }
  for (const k of ["amount", "adjusted"]) ws.getColumn(k).numFmt = "#,##0.00";
  const head = ws.getRow(1);
  head.font = { bold: true, color: { argb: "FFFFFFFF" } };
  head.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF16191D" } };
  ws.views = [{ state: "frozen", ySplit: 1 }];
  ws.autoFilter = { from: "A1", to: "R1" };

  const bytes = Buffer.from(await wb.xlsx.writeBuffer());
  const label = settlement ? `settlement ${settlement}` : from === to ? from : `${from} to ${to}`;
  return new NextResponse(bytes as unknown as BodyInit, {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(`Warranty claims ${label}.xlsx`.replace(/[\\/]/g, "-"))}`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
