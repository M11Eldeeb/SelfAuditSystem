import type { Metadata } from "next";
import { LocationsPage } from "@/components/warranty-activation/locations-page";

export const metadata: Metadata = { title: "MG Service Centers | مراكز خدمة MG", description: "Jiad Modern Motors - MG service centers in Saudi Arabia" };

/** The MG service centers for the customers (no sign-in): nearest to me, directions, map, toll-free number. `?lang=en`. */
export default async function Locations({ searchParams }: { searchParams: Promise<{ lang?: string }> }) {
  const { lang } = await searchParams;
  return <LocationsPage initialLang={lang === "en" ? "en" : "ar"} />;
}
