import type { ReactNode } from "react";
import { requireRole } from "@/lib/auth";
import { NavBar } from "@/components/nav-bar";
import { feedbackLink } from "@/lib/feedback-server";

/**
 * The MG complaints team: customer complaints from the complaints system, sent to the service advisor for the documents
 * of each WIP; the team reviews the answer and closes or returns the case. Plus Feedback, as every role has.
 */
export default async function CxLayout({ children }: { children: ReactNode }) {
  const user = await requireRole("complaints_team");
  const feedback = await feedbackLink(user.id, "/cx/feedback");
  return (
    <div className="app-shell-bg flex min-h-screen flex-col">
      <NavBar
        user={user}
        links={[
          { href: "/cx", label: "Complaints" },
          { href: "/cx/new", label: "New complaint" },
          { href: "/cx/kpi", label: "Lead time KPI" },
          { href: "/cx/manual", label: "Warranty Manual" },
          feedback,
        ]}
      />
      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-6">{children}</main>
    </div>
  );
}
