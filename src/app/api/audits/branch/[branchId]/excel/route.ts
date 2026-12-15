import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { loadBranchAnalytics } from "@/lib/branch-analytics";
import { branchAnalyticsWorkbook } from "@/lib/branch-analytics-excel";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** One branch's audit analytics (score history, departments, high and low points) as an Excel workbook. Officers only, like the Audits pages. */
export async function GET(_request: Request, { params }: { params: Promise<{ branchId: string }> }) {
  const { branchId } = await params;
  const user = await getCurrentUser();
  if (!user || user.must_change_password) return NextResponse.json({ error: "Not signed in." }, { status: 401 });
  if (user.role !== "officer") return NextResponse.json({ error: "Only warranty officers can export audit analytics." }, { status: 403 });
  if (!/^[0-9a-f-]{36}$/i.test(branchId)) return NextResponse.json({ error: "Not found." }, { status: 404 });

  const analytics = await loadBranchAnalytics(await createClient(), branchId);
  if (!analytics) return NextResponse.json({ error: "Not found." }, { status: 404 });
  const bytes = await branchAnalyticsWorkbook(analytics);
  const name = `${analytics.branch.name} - audit analytics - ${new Date().toISOString().slice(0, 10)}.xlsx`;
  return new NextResponse(bytes as unknown as BodyInit, {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(name)}`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
