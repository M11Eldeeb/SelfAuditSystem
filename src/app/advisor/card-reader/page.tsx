import { requireAdvisorArea } from "@/lib/reception";
import { myCardScans } from "@/app/actions/card-scans";
import { CardReader } from "@/components/card-reader/card-reader";

/** The service advisor and the reception: read a registration card with the phone, copy its details on the PC. */
export default async function AdvisorCardReaderPage() {
  const user = await requireAdvisorArea();
  return <CardReader initial={await myCardScans()} canEdit={!user.viewOnly} />;
}
