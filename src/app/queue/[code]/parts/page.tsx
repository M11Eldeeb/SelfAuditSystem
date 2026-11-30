import { getDeskBoard } from "@/app/actions/queue";
import { queuePage } from "@/lib/queue/pages";
import { Desk } from "@/components/queue/desk";
import { SPARE_PARTS_OPEN } from "@/lib/queue/core";
import { BranchTabs } from "@/components/queue/branch-tabs";

/** The branch's spare parts desk (its own queue; service advisors never see it). */
export default async function PartsDeskPage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const { a, branch } = await queuePage(code, "parts");
  const board = await getDeskBoard(branch.id, "parts");
  if ("error" in board) return <p className="text-sm text-red-600">{board.error}</p>;
  return (
    <>
      <BranchTabs code={branch.queue_code} name={branch.name} active="parts" manager={a.role === "manager"} role={a.role} />
      {!SPARE_PARTS_OPEN && (
        <div className="mb-5 rounded-2xl bg-amber-50 p-5 text-amber-900 ring-1 ring-amber-200">
          <p className="text-lg font-bold">The spare parts queue is on hold</p>
          <p className="text-sm">Customers cannot join it now.</p>
          <p className="mt-1 font-semibold" dir="rtl">طابور قطع الغيار متوقف حالياً</p>
        </div>
      )}
      {(SPARE_PARTS_OPEN || board.waiting.length + board.active.length + board.held.length > 0) && <Desk branch={{ id: branch.id, name: branch.name, code: branch.queue_code }} kind="parts" initial={board} />}
    </>
  );
}
