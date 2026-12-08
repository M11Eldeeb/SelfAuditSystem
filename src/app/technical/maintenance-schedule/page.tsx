import { requireRole } from "@/lib/auth";
import { MaintenancePage } from "@/components/maintenance/maintenance-page";

export default async function TechnicalMaintenancePage() {
  return <MaintenancePage user={await requireRole("technical")} />;
}
