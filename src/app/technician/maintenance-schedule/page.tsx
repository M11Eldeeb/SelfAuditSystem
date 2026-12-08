import { requireTechnician } from "@/lib/tech-claims/access";
import { MaintenancePage } from "@/components/maintenance/maintenance-page";

export default async function TechnicianMaintenancePage() {
  return <MaintenancePage user={await requireTechnician()} />;
}
