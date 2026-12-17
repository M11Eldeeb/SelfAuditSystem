import Link from "next/link";
import { requireRole } from "@/lib/auth";
import { qcHintCandidates } from "@/app/actions/qc-hints";
import { QcHintPicker } from "@/components/qc/qc-hint-picker";

/** The warranty officers pick which claimed parts the quality controllers see as "common items to check". */
export default async function QcHintsPage() {
  const user = await requireRole("officer");
  const r = await qcHintCandidates();
  return (
    <div className="space-y-4">
      <div>
        <Link href="/admin/quality-control" className="text-sm text-neutral-500 hover:text-neutral-800">
          &larr; Quality Control
        </Link>
        <h1 className="mt-1 text-xl font-bold tracking-tight text-neutral-900">Hints for the quality controllers</h1>
        <p className="mt-1 max-w-3xl text-sm text-neutral-600">
          When a quality controller picks the vehicle model on the QC form, the parts ticked here that were most claimed on that model are shown as
          &quot;common items to check&quot; (up to 12). Tick only the hidden parts - not the visible or easily traced ones. Nothing is shown until you
          tick it. You can write a short text for the controller (for example &quot;Steering gear - noise / play&quot;).
        </p>
      </div>
      {r.error ? (
        <p className="rounded-xl bg-amber-50 p-4 text-sm text-amber-900 ring-1 ring-amber-200">{r.error}</p>
      ) : (
        <QcHintPicker list={r.list ?? []} readOnly={!!(user.viewOnly || user.viewedBy)} />
      )}
    </div>
  );
}
