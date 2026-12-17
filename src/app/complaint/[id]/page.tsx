import { notFound, redirect } from "next/navigation";
import { getCurrentUser, homePathFor } from "@/lib/auth";
import { NavBar } from "@/components/nav-bar";
import { portalNavFor } from "@/lib/portal-nav";
import { getCase } from "@/lib/cx/server";
import { CxCaseView } from "@/components/cx/case-view";

export const dynamic = "force-dynamic";

/** The service advisor's page of a complaint sent to him (the e-mail's button opens it): attach the documents, submit. */
export default async function ComplaintPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await getCurrentUser();
  if (!user) redirect(`/login?next=/complaint/${id}`);
  if (user.role === "complaints_team") redirect(`/cx/${id}`);
  const c = await getCase(user, id);
  if (!c) notFound();
  const nav = await portalNavFor(user);
  return (
    <div className="app-shell-bg flex min-h-screen flex-col">
      <NavBar user={user} links={nav?.links ?? [{ href: homePathFor(user.role), label: "Home" }]} notifications={nav?.notifications} kpis={nav?.kpis} roleDetail={nav?.roleDetail} />
      <main className="mx-auto w-full max-w-4xl flex-1 px-4 py-6">
        <CxCaseView c={c} mode="advisor" me={user.id} />
      </main>
    </div>
  );
}
