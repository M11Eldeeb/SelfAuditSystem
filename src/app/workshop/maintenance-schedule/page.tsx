import { requireAnyRole } from "@/lib/auth";
import { MaintenancePage } from "@/components/maintenance/maintenance-page";

export default async function WorkshopMaintenancePage() {
  return <MaintenancePage user={await requireAnyRole(["workshop_supervisor", "team_leader"])} />;
}
