import { NextResponse } from "next/server";
import { isCronAuthorized } from "@/lib/cron-auth";
import { runDataBackup } from "@/lib/backup/sheets-backup";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** Every 5 minutes after working hours (migration 0219): appends the rows added or changed since last night to the backup sheets in Google Drive. */
export async function GET(request: Request) {
  if (!(await isCronAuthorized(request))) return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  return NextResponse.json(await runDataBackup());
}
