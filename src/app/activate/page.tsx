import type { Metadata } from "next";
import { activeBranches } from "@/lib/warranty-activation/server";
import { ActivationForm } from "@/components/warranty-activation/activation-form";

export const metadata: Metadata = { title: "MG Warranty Activation | تفعيل الضمان", robots: { index: false } };

/** The customer's Warranty Activation form (no sign-in). `?b=<branch code>` picks the service center, `?lang=en` English. */
export default async function ActivatePage({ searchParams }: { searchParams: Promise<{ b?: string; lang?: string }> }) {
  const [{ b, lang }, branches] = await Promise.all([searchParams, activeBranches()]);
  return <ActivationForm branches={branches.map(({ code, name, name_ar }) => ({ code, name, name_ar }))} presetBranch={branches.some((x) => x.code === b) ? b! : ""} initialLang={lang === "en" ? "en" : "ar"} />;
}
