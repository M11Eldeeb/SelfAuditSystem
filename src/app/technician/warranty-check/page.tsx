import { requireTechnician } from "@/lib/tech-claims/access";
import { getTechLang } from "@/lib/i18n/tech-server";
import { WarrantyCheck } from "@/components/technician/warranty-check";

/** Technicians: photo of the VIN -> the VIN as text, to paste in GWS (Query > Vehicle Query > WTY Info) and check the warranty. */
export default async function WarrantyCheckPage() {
  await requireTechnician();
  return <WarrantyCheck lang={await getTechLang()} />;
}
