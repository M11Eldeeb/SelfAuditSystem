import { requireRole } from "@/lib/auth";
import { CardReader } from "@/components/card-reader/card-reader";

/** Read a registration card with the phone; its VIN and plate pop up on the same person's PC. */
export default async function CardReaderPage() {
  await requireRole("officer");
  return <CardReader />;
}
