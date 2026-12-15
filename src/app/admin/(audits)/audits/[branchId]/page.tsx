import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { loadBranchAnalytics } from "@/lib/branch-analytics";
import { BranchAnalyticsView } from "@/components/audits/branch-analytics-view";

export default async function BranchAuditAnalyticsPage({ params }: { params: Promise<{ branchId: string }> }) {
  const { branchId } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(branchId)) notFound();
  const a = await loadBranchAnalytics(await createClient(), branchId);
  if (!a) notFound();
  return <BranchAnalyticsView a={a} />;
}
