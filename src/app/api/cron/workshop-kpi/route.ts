import { NextResponse } from "next/server";
import { isCronAuthorized } from "@/lib/cron-auth";
import { importLatestTechMail } from "@/lib/workshop-kpi/import";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** Every hour in the morning (migration 0216): reads the newest Daily Technician Report e-mail when there is a new one. */
export async function GET(request: Request) {
  if (!(await isCronAuthorized(request))) return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  return NextResponse.json(await importLatestTechMail());
}
