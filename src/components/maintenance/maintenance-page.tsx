import type { CurrentUser } from "@/lib/auth";
import { listMaintAccess, listMaintModels, maintRights } from "@/lib/maintenance/server";
import { MAINT_TITLE } from "@/lib/maintenance/specs";
import { MaintenanceView } from "./maintenance-view";

/** The page in every area (Service). Who sees it, its part numbers, and who edits: set per role by the warranty officers. */
export async function MaintenancePage({ user }: { user: CurrentUser }) {
  const rights = await maintRights(user);
  if (!rights.view)
    return (
      <div className="space-y-2">
        <h1 className="text-xl font-bold tracking-tight text-neutral-900">{MAINT_TITLE}</h1>
        <p className="rounded-xl bg-neutral-50 p-4 text-sm text-neutral-600 ring-1 ring-neutral-200">This page is not open for your role. Ask the warranty officer if you need it.</p>
      </div>
    );
  return <MaintenanceView models={await listMaintModels({ parts: rights.parts })} canEdit={rights.edit} access={rights.manage ? await listMaintAccess() : null} />;
}
