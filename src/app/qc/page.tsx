import { requireRole } from "@/lib/auth";
import { QcListPage } from "@/components/qc/qc-pages";
import { listQcDrafts } from "@/lib/qc/server";
import { SavedQcList } from "@/components/qc/saved-list";
import { newDraftMissing, type NewQcDraftData } from "@/lib/qc/drafts";

const when = (iso: string) => new Date(iso).toLocaleString("en-GB", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Riyadh" });

export default async function QcHome({ searchParams }: { searchParams: Promise<{ status?: string; q?: string; qc?: string }> }) {
  const user = await requireRole("quality_controller");
  const drafts = await listQcDrafts(user);
  return (
    <div className="space-y-5">
      <SavedQcList
        items={drafts.map((d) => {
          const data = d.data as NewQcDraftData & { reopened?: { qcNo?: string } };
          const find = [d.wip, data.wip, data.reopened?.qcNo, data.vin, data.model, data.teamLeader, ...(data.technicians ?? []).map((t) => t.name)].filter(Boolean).join(" ").toLowerCase();
          return { id: d.id, wip: d.wip, when: when(d.updatedAt), result: data.result || "", missing: newDraftMissing(data), qcNo: data.reopened?.qcNo ?? null, model: data.model || null, find };
        })}
      />
      <QcListPage user={user} base="/qc" params={await searchParams} newHref="/qc/new" />
    </div>
  );
}
