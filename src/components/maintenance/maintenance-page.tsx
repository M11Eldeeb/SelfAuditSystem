import type { CurrentUser } from "@/lib/auth";
import { canEditMaint, listMaintModels } from "@/lib/maintenance/server";
import { MaintenanceView } from "./maintenance-view";

/** The page in every area (Service): everyone reads it; warranty officers and the technical team edit it. */
export async function MaintenancePage({ user }: { user: CurrentUser }) {
  return <MaintenanceView models={await listMaintModels()} canEdit={canEditMaint(user)} />;
}
