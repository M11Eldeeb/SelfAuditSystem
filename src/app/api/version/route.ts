import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

/** The live deployment: an open page compares it with its own to see that the portal was updated (UpdateBanner). */
export function GET() {
  return NextResponse.json({ v: process.env.VERCEL_DEPLOYMENT_ID ?? "dev" }, { headers: { "Cache-Control": "no-store" } });
}
