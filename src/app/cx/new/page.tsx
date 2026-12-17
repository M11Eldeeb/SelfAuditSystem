import { cxOptions } from "@/app/actions/cx";
import { NewCxCase } from "@/components/cx/new-case";

export const dynamic = "force-dynamic";

export default async function NewCxPage() {
  const options = await cxOptions();
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold tracking-tight text-neutral-900">New complaint</h1>
      <NewCxCase options={options} />
    </div>
  );
}
