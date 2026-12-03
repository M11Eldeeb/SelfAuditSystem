import { getReceptionBoard } from "@/app/actions/queue-reception";
import { queuePage } from "@/lib/queue/pages";
import { BranchTabs } from "@/components/queue/branch-tabs";
import { ReceptionDesk } from "@/components/queue/reception-desk";
import { isQuickOnly } from "@/lib/queue/core";

/** The reception screen: add customers who cannot join by themselves, and today's line. */
export default async function ReceptionPage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const { a, branch } = await queuePage(code, "reception");
  const board = await getReceptionBoard(branch.id);
  if ("error" in board) return <p className="text-sm text-red-600">{board.error}</p>;
  return (
    <>
      {a.role === "manager" ? <BranchTabs code={branch.queue_code} name={branch.name} active="reception" manager role={a.role} /> : <h1 className="mb-5 text-2xl font-bold tracking-tight text-neutral-900">{branch.name}</h1>}
      <ReceptionDesk branch={{ id: branch.id, open: branch.queue_status === "open", quickOnly: isQuickOnly(branch.queue_code) }} canAdd={!a.user.viewOnly} initial={board} />
    </>
  );
}
