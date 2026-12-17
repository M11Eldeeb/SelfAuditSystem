import "server-only";
import type { CurrentUser } from "@/lib/auth";
import type { NavLink } from "@/components/nav-menu";
import { feedbackLink } from "@/lib/feedback-server";
import { cxOpenablePages, cxPageHref, levelOf } from "@/lib/page-access";

/** The complaints team's menu: its own pages, then the warranty officer's pages opened to it on Page access (view only). */
export async function cxNav(user: CurrentUser): Promise<NavLink[]> {
  const feedback = await feedbackLink(user.id, "/cx/feedback");
  const opened = cxOpenablePages()
    .filter((p) => levelOf(user.pageAccess, cxPageHref(p.key)) !== "hidden")
    .map((p) => ({ href: cxPageHref(p.key), label: p.label }));
  return [
    { href: "/cx", label: "Complaints" },
    { href: "/cx/kpi", label: "Lead time KPI" },
    { href: "/cx/manual", label: "Warranty Manual" },
    ...opened,
    feedback,
  ];
}
