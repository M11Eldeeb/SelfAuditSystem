import { requireViewer } from "@/lib/auth";
import { listWarrantyActivations } from "@/app/actions/warranty-activation";
import { siteOrigin } from "@/lib/site-origin";
import { ActivationsList } from "@/components/warranty-activation/activations-list";

/** Warranty Activation requests from the customers' form (/activate). */
export default async function WarrantyActivationsPage() {
  const user = await requireViewer("branch_admin");
  const [data, origin] = await Promise.all([listWarrantyActivations(), siteOrigin()]);
  return <ActivationsList {...data} origin={origin} readOnly={!!user.viewOnly || !!user.pageViewOnly} />;
}
