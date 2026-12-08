import { requireRole } from "@/lib/auth";
import { MaintenancePage } from "@/components/maintenance/maintenance-page";

export default async function QcMaintenancePage() {
  return <MaintenancePage user={await requireRole("quality_controller")} />;
}
