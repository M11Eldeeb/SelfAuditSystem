import Link from "next/link";
import { notFound } from "next/navigation";
import { requireRole } from "@/lib/auth";
import { getCase } from "@/lib/cx/server";
import { CxCaseView } from "@/components/cx/case-view";

export const dynamic = "force-dynamic";

export default async function CxCasePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await requireRole("complaints_team");
  const c = await getCase(user, id);
  if (!c) notFound();
  return (
    <div className="space-y-3">
      <Link href="/cx" className="text-sm font-semibold text-neutral-600 hover:underline">
        ← Complaints
      </Link>
      <CxCaseView c={c} mode="team" me={user.id} />
    </div>
  );
}
