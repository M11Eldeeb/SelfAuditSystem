import { requireRole } from "@/lib/auth";
import { MaintenancePage } from "@/components/maintenance/maintenance-page";

export default async function AuditMaintenancePage() {
  return <MaintenancePage user={await requireRole("branch_admin")} />;
}
