import { requireAnyRole } from "@/lib/auth";
import { ManualView } from "@/components/manual/manual-view";

/** Warranty Manual: warranty officers; other roles once the officers open it on Page access (lib/page-access). */
export default async function ManualPage() {
  await requireAnyRole(["workshop_supervisor", "team_leader"]);
  return <ManualView />;
}
