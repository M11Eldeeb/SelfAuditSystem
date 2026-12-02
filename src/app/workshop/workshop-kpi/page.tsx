import { requireRole } from "@/lib/auth";
import { WorkshopKpiPage } from "@/components/workshop-kpi/workshop-kpi-page";

/** Dashboard > Service > Workshop KPI: technicians' productivity, efficiency and utilisation, and their available hours. */
export default async function Page({ searchParams }: { searchParams: Promise<{ branch?: string; period?: string; tab?: string; month?: string }> }) {
  const user = await requireRole("workshop_supervisor");
  return (
    <div className="relative left-1/2 w-[min(96rem,calc(100vw-var(--sidebar-w,0px)-2rem))] -translate-x-1/2">
      <WorkshopKpiPage user={user} base="/workshop/workshop-kpi" params={await searchParams} />
    </div>
  );
}
