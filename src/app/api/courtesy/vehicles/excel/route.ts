import { NextResponse } from "next/server";
import { courtesyStaff } from "@/lib/courtesy/agreements-server";
import { canManageFleet, canRequestTransfer, loadFleet } from "@/lib/courtesy/fleet-server";
import { vehiclesWorkbook } from "@/lib/courtesy/vehicles-excel";
import { FLEET_FILTERS } from "@/components/courtesy/fleet-pages";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * The courtesy cars as Excel (?f= the Vehicles tab's filter): warranty officers and national managers every branch, a
 * branch's managers their own.
 */
export async function GET(request: Request) {
  const s = await courtesyStaff();
  if (!canManageFleet(s.user) && !canRequestTransfer(s.user)) return NextResponse.json({ error: "Not available for this account." }, { status: 403 });
  const id = new URL(request.url).searchParams.get("f") ?? "";
  const f = FLEET_FILTERS.find((x) => x.id === id) ?? FLEET_FILTERS[0];
  const { rows, branches } = await loadFleet(s.branchId);
  const bytes = await vehiclesWorkbook(rows.filter(f.test), branches);
  const day = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Riyadh" });
  const name = `Courtesy cars${f.id ? ` - ${f.label.replace(/[\\/:*?"<>|]+/g, "-")}` : ""} ${day}.xlsx`;
  return new NextResponse(bytes as unknown as BodyInit, {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(name)}`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
