import { requireViewer } from "@/lib/auth";
import { listWarrantyActivations } from "@/app/actions/warranty-activation";
import { siteOrigin } from "@/lib/site-origin";
import { syncWaSheet } from "@/lib/warranty-activation/sheet";
import { ActivationsList } from "@/components/warranty-activation/activations-list";

/** Warranty Activation requests from the customers' form (/activate). */
export default async function WarrantyActivationsPage() {
  const user = await requireViewer("branch_admin");
  // The old Google Form's new answers are copied in first (at most every 5 minutes).
  const sync = await syncWaSheet();
  const [data, origin] = await Promise.all([listWarrantyActivations(), siteOrigin()]);
  return <ActivationsList {...data} origin={origin} readOnly={!!user.viewOnly || !!user.pageViewOnly} weekly={user.managerKind === "service_manager"} sheetError={user.role === "officer" ? sync.error : undefined} />;
}
