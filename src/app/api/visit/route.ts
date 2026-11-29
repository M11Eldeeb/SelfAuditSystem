import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { pageOf } from "@/lib/visits/pages";
import { onlineCount, recordVisit } from "@/lib/visits/server";

export const dynamic = "force-dynamic";

/** A signed-in person opened a page (or it is still on screen: open false). A warranty officer gets the online count back. */
export async function POST(request: Request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Not signed in." }, { status: 401 });
  const body = (await request.json().catch(() => null)) as { path?: unknown; open?: unknown } | null;
  const page = pageOf(body?.path);
  if (page) await recordVisit(user.id, page, body?.open === true);
  return NextResponse.json(user.role === "officer" ? { online: await onlineCount() } : {}, { headers: { "Cache-Control": "no-store" } });
}
