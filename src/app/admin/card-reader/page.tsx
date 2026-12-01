import { requireRole } from "@/lib/auth";
import { myCardScans } from "@/app/actions/card-scans";
import { CardReader } from "@/components/card-reader/card-reader";

export default async function AdminCardReaderPage() {
  const user = await requireRole("officer");
  return <CardReader initial={await myCardScans()} canEdit={!user.viewOnly} />;
}
