import { requireRole } from "@/lib/auth";
import { MaintenancePage } from "@/components/maintenance/maintenance-page";

export default async function AdminMaintenancePage() {
  return <MaintenancePage user={await requireRole("officer")} />;
}
