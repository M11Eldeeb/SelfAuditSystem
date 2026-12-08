import { requireAdvisorArea } from "@/lib/reception";
import { MaintenancePage } from "@/components/maintenance/maintenance-page";

export default async function AdvisorMaintenancePage() {
  return <MaintenancePage user={await requireAdvisorArea()} />;
}
