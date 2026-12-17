import "server-only";
import type { CurrentUser } from "@/lib/auth";
import type { NavLink } from "@/components/nav-menu";
import type { RailKpi } from "@/lib/rail";
import { getNotifications } from "@/lib/notifications";
import { inquiriesBadge } from "@/lib/technical-inquiries-server";
import { AMS_LINK } from "@/lib/site";
import { feedbackLink } from "@/lib/feedback-server";
import { kpiLinks } from "@/lib/rail-kpis";
import { tabsFor } from "@/components/dashboard/tabs";
import { getRejectedClaimsAccess } from "@/lib/rejected-claims-server";
import { techClaimsWaiting } from "@/lib/tech-claims/server";
import { createClient } from "@/lib/supabase/server";
import { branchHasSubDealer } from "@/lib/dashboard/sub-dealer-access";
import { isCourtesyReception, isReception, isReceptionManager } from "@/lib/reception";
import { getQueueAccess, queueBranches, type QueueAccess, type QueueBranch } from "@/lib/queue/server";
import { SPARE_PARTS_OPEN } from "@/lib/queue/core";
import { QUEUE_GROUP } from "@/lib/rail";
import { hasCx, myOpenCxCount } from "@/lib/cx/server";

/** "Complaint cases" for a person who was ever sent a customer complaint (the badge: the ones waiting for him). */
async function cxLinks(user: CurrentUser): Promise<NavLink[]> {
  if (!(await hasCx(user.id))) return [];
  const open = await myOpenCxCount(user.id);
  return [{ href: "/complaint", label: "Complaint cases", ...(open ? { badge: String(open) } : {}) }];
}

/**
 * The portal menu of each area (the links, the dashboards and the bell), in one place: the area layouts use it, and so does the
 * customer queue, which shows the person's own portal menu with the queue's pages as one folder (no "Back to portal").
 */
export type PortalNav = {
  links: NavLink[];
  kpis: RailKpi[];
  notifications?: Awaited<ReturnType<typeof getNotifications>>;
  roleDetail?: string;
};

const ADMIN_LINKS: NavLink[] = [
  { href: "/admin/dashboard", label: "Dashboard" },
  { href: "/admin/msi", label: "Major Service Indicators" },
  { href: "/admin/query", label: "Query", group: "Warranty" },
  {
    // Overview, Self Audit, Internal Audit and their results are one tab.
    href: "/admin/audits",
    label: "Audits",
    match: ["/admin/cycles", "/admin/internal-audit", "/admin/results", "/admin/review"],
    group: "Warranty",
  },
  { href: "/admin/warranty-room", label: "Warranty Room", group: "Warranty" },
  { ...AMS_LINK, group: "Warranty" },
  { href: "/admin/sub-dealer", label: "Sub-Dealer Analytics", group: "Warranty" },
  { href: "/admin/reconciliation", label: "Reconciliation", group: "Warranty" },
  { href: "/admin/technician-claims", label: "Technician Claims", group: "Warranty" },
  { href: "/admin/rejected-claims", label: "Rejected Claims", group: "Warranty" },
  { href: "/admin/technical-inquiries", label: "Technical Inquiries & Verification Codes", group: "Warranty" },
  { href: "/admin/documents", label: "Warranty and Technical Documents", group: "Warranty" },
  { href: "/admin/manual", label: "Warranty Manual", group: "Warranty" },
  { href: "/admin/warranty-activations", label: "Warranty Information Update", group: "Warranty" },
  { href: "/admin/complaints", label: "Complaints" },
  { href: "/admin/vor-parts", label: "VOR Part Query" },
  { href: "/admin/open-wips", label: "Open WIPs" },
  { href: "/admin/maintenance-schedule", label: "Maintenance Schedule and Oil Specification" },
  { href: "/admin/courtesy-cars", label: "Courtesy Cars" },
  { href: "/admin/card-reader", label: "Card Reader" },
  { href: "/admin/quality-control", label: "Quality Control" },
  { href: "/admin/page-access", label: "Page access", bottom: true },
  { href: "/admin/feedbacks", label: "Feedbacks", bottom: true },
];

/** The manager (every branch, view only) sees what matters to a manager: the dashboard and a few working pages. */
const MANAGER_LINKS: NavLink[] = [
  { href: "/admin/dashboard", label: "Dashboard" },
  { href: "/admin/msi", label: "Major Service Indicators" },
  { href: "/admin/complaints", label: "Complaints" },
  { href: "/admin/vor-parts", label: "VOR Part Query" },
  { href: "/admin/open-wips", label: "Open WIPs" },
  { href: "/admin/maintenance-schedule", label: "Maintenance Schedule and Oil Specification" },
  { href: "/admin/courtesy-cars", label: "Courtesy Cars" },
  { href: "/admin/manual", label: "Warranty Manual" },
];

/** The national manager (every branch, view only): the officer's dashboard and a shorter menu. */
const NATIONAL_LINKS: NavLink[] = [
  { href: "/admin/dashboard", label: "Dashboard" },
  { href: "/admin/msi", label: "Major Service Indicators" },
  { href: "/admin/query", label: "Query" },
  { href: "/admin/open-wips", label: "Open WIPs" },
  { href: "/admin/maintenance-schedule", label: "Maintenance Schedule and Oil Specification" },
  { href: "/admin/complaints", label: "Complaints" },
  { href: "/admin/courtesy-cars", label: "Courtesy Cars" },
  { href: "/admin/documents", label: "Warranty and Technical Documents" },
  { href: "/admin/manual", label: "Warranty Manual" },
  { ...AMS_LINK },
];

// The dashboards: each dashboard tab is its own page; Audits, Sub-Dealer Analytics and Major Service Indicators are pages too.
const AUDITS_KPI = { href: "/admin/audits", label: "Audits", dept: "warranty" as const };
const SUB_DEALER_KPI = { href: "/admin/sub-dealer", label: "Sub-Dealer Analytics", dept: "warranty" as const };
const INQUIRY_REPORTS_KPI = { href: "/admin/technical-inquiries/reports", label: "Technical Inquiries & Verification Codes", dept: "technical" as const };

/** The customer queue's own pages for this person (their desks, analytics, appointments, team ...), as one menu folder. */
export function queueLinks(a: QueueAccess, branches: QueueBranch[]): NavLink[] {
  const links: NavLink[] = [];
  if (a.allBranches) links.push({ href: "/queue", label: "Queue overview" });
  else {
    const branch = branches.find((b) => b.id === a.branchId);
    if (branch) {
      const base = `/queue/${branch.queue_code}`;
      const desk = a.role !== "receptionist";
      if (a.role === "receptionist" || a.role === "manager") links.push({ href: `${base}/reception`, label: "Reception" });
      if (desk && a.role !== "parts_advisor") links.push({ href: base, label: "Service desk" });
      if (desk && a.role !== "advisor" && (SPARE_PARTS_OPEN || a.role === "parts_advisor")) links.push({ href: `${base}/parts`, label: "Spare parts desk" });
      if (desk) links.push({ href: `${base}/analytics`, label: "Queue analytics" });
      if (a.role === "manager") {
        links.push({ href: `${base}/customers`, label: "Customers" });
        links.push({ href: `${base}/settings`, label: "Queue settings" });
        links.push({ href: `/q/display/${branch.queue_code}`, label: "TV display" });
      }
    }
  }
  links.push({ href: "/queue/appointments", label: "Appointments" });
  links.push({ href: "/queue/team", label: "Team" });
  if (a.admin) links.push({ href: "/queue/admin", label: "Queue admin" });
  return links.map((l) => ({ ...l, group: QUEUE_GROUP }));
}

/**
 * The Service and Complaints dashboards of an area (`base` "/admin", "/audit", "/advisor"): Major Service Indicators, Open WIPs,
 * Courtesy Cars, the Customer Queue's analytics (for people in the queue), and the two complaints views; and the queue's
 * pages for the menu (a "Customer Queue" folder inside Service).
 */
async function serviceMenu(base: string): Promise<{ kpis: RailKpi[]; queue: NavLink[] }> {
  const kpis: RailKpi[] = [
    { href: `${base}/msi`, label: "Major Service Indicators", dept: "service" },
    { href: `${base}/open-wips`, label: "Open WIPs", dept: "service" },
    { href: `${base}/courtesy-cars?view=dashboard`, label: "Courtesy Cars", dept: "service" },
    ...(base === "/advisor" ? [] : [{ href: `${base}/workshop-kpi`, label: "Workshop KPI", dept: "service" as const }]),
  ];
  let queue: NavLink[] = [];
  const q = await getQueueAccess();
  if (q) {
    const branches = await queueBranches();
    queue = queueLinks(q, branches);
    if (q.allBranches) kpis.push({ href: "/queue", label: "Customer Queue", dept: "service" });
    else {
      const code = branches.find((b) => b.id === q.branchId)?.queue_code;
      if (code) kpis.push({ href: `/queue/${code}/analytics`, label: "Customer Queue", dept: "service" });
    }
  }
  kpis.push(
    { href: `${base}/complaints?tab=moc`, label: "MOC · SAIC · CRM", dept: "complaints" },
    { href: `${base}/complaints?tab=internal`, label: "Internal", dept: "complaints" }
  );
  return { kpis, queue };
}

/** The menu's links with the queue folder before the bottom ones. */
const withQueue = (links: NavLink[], queue: NavLink[]) => [...links.filter((l) => !l.bottom), ...queue, ...links.filter((l) => l.bottom)];

/** The warranty officer, the manager and the national manager (the /admin area); `user` as requireRole("officer") gives it. */
export async function adminNav(user: CurrentUser): Promise<PortalNav> {
  if (user.managerKind === "manager" || user.managerKind === "national_manager") {
    const [feedback, service] = await Promise.all([feedbackLink(user.id, "/admin/my-feedback"), serviceMenu("/admin")]);
    const national = user.managerKind === "national_manager";
    return {
      links: withQueue([...(national ? NATIONAL_LINKS : MANAGER_LINKS), feedback], service.queue),
      // The bell: courtesy car registration cards (filled right after the page opens).
      notifications: national ? { count: 0, items: [] } : undefined,
      kpis: national
        ? kpiLinks({ base: "/admin/dashboard", tabs: tabsFor(true, false, true), quality: true, extra: [SUB_DEALER_KPI, ...service.kpis] })
        : kpiLinks({ base: "/admin/dashboard", tabs: tabsFor(true, true), subDealer: true, extra: service.kpis }),
    };
  }
  const [notifications, inquiryBadge, service] = await Promise.all([getNotifications(user), inquiriesBadge(user), serviceMenu("/admin")]);
  // The Technical Inquiries tab carries the number of cases waiting for the technical team.
  const links = ADMIN_LINKS.map((l) => (l.href === "/admin/technical-inquiries" ? { ...l, badge: inquiryBadge } : l));
  // A technical team member with view-all access keeps a way back to his own pages (where he can act).
  if (user.viewOnly) links.push({ href: "/technical/technical-inquiries", label: "My technical pages" });
  return {
    links: withQueue(links, service.queue),
    notifications,
    kpis: kpiLinks({ base: "/admin/dashboard", tabs: tabsFor(true, false), quality: true, extra: [AUDITS_KPI, SUB_DEALER_KPI, ...service.kpis, INQUIRY_REPORTS_KPI] }),
  };
}

const BRANCH_ADMIN_LINKS: NavLink[] = [
  { href: "/audit/dashboard", label: "Dashboard" },
  // Audits, Results and the Audit Schedule are tabs inside My Audits.
  { href: "/audit", label: "My Audits", match: ["/audit/results", "/audit/audit-schedule"], group: "Warranty" },
  { href: "/audit/warranty-room", label: "Warranty Room", group: "Warranty" },
  { ...AMS_LINK, group: "Warranty" },
  { href: "/audit/technician-claims", label: "Technician Claims", group: "Warranty" },
  { href: "/audit/rejected-claims", label: "Rejected Claims", group: "Warranty" },
  { href: "/audit/technical-inquiries", label: "Technical Inquiries & Verification Codes", group: "Warranty" },
  { href: "/audit/documents", label: "Warranty and Technical Documents", group: "Warranty" },
  { href: "/audit/manual", label: "Warranty Manual", group: "Warranty" },
  { href: "/audit/warranty-activations", label: "Warranty Information Update", group: "Warranty" },
  { href: "/audit/complaints", label: "Complaints" },
  { href: "/audit/vor-parts", label: "VOR Part Query" },
  { href: "/audit/open-wips", label: "Open WIPs" },
  { href: "/audit/maintenance-schedule", label: "Maintenance Schedule and Oil Specification" },
  { href: "/audit/courtesy-cars", label: "Courtesy Cars" },
  { href: "/audit/quality-control", label: "Quality Control" },
  { href: "/audit/feedback", label: "Feedback", bottom: true },
];

/** The service manager (his own branch, view only) sees what matters to a manager: the dashboard and a few working pages. */
const SERVICE_MANAGER_LINKS: NavLink[] = [
  { href: "/audit/dashboard", label: "Dashboard" },
  { href: "/audit/msi", label: "Major Service Indicators" },
  { href: "/audit/query", label: "Query" },
  { href: "/audit/complaints", label: "Complaints" },
  { href: "/audit/vor-parts", label: "VOR Part Query" },
  { href: "/audit/open-wips", label: "Open WIPs" },
  { href: "/audit/maintenance-schedule", label: "Maintenance Schedule and Oil Specification" },
  { href: "/audit/courtesy-cars", label: "Courtesy Cars" },
  { href: "/audit/manual", label: "Warranty Manual" },
  { href: "/audit/warranty-activations", label: "Warranty Information Update" },
  { href: "/audit/feedback", label: "Feedback", bottom: true },
];

/** The branch admin and the service manager (the /audit area); `user` as requireRole("branch_admin") gives it. */
export async function auditNav(user: CurrentUser): Promise<PortalNav> {
  if (user.managerKind === "service_manager") {
    const supabase = await createClient();
    const [notifications, { data: branch }, subDealer, service, cx] = await Promise.all([
      getNotifications(user),
      supabase.from("self_audit_branches").select("name").eq("id", user.branch_id!).maybeSingle(),
      branchHasSubDealer(supabase, user.branch_id),
      serviceMenu("/audit"),
      cxLinks(user),
    ]);
    return {
      links: withQueue([...SERVICE_MANAGER_LINKS, ...cx], service.queue),
      notifications,
      roleDetail: branch?.name,
      kpis: kpiLinks({ base: "/audit/dashboard", tabs: tabsFor(false, true, false, true), subDealer, quality: true, extra: service.kpis }),
    };
  }
  const [notifications, diaryAccess, inquiryBadge, claimsWaiting, service, cx] = await Promise.all([
    getNotifications(user),
    getRejectedClaimsAccess(user),
    inquiriesBadge(user),
    techClaimsWaiting(user),
    serviceMenu("/audit"),
    cxLinks(user),
  ]);
  // Until the diary is unlocked for branch admins its tab carries a "Soon" tag.
  const links = BRANCH_ADMIN_LINKS.map((l) =>
    l.href === "/audit/rejected-claims" && diaryAccess !== "full"
      ? { ...l, badge: "Soon" }
      : l.href === "/audit/technical-inquiries"
        ? { ...l, badge: inquiryBadge } // "Soon" while locked, otherwise the number of cases waiting for this workshop's reply
        : l.href === "/audit/technician-claims" && claimsWaiting
          ? { ...l, badge: String(claimsWaiting) } // technician claims waiting for review
          : l
  );
  // The branch admin has no Major Service Indicators page: the other Service dashboards only.
  // A warranty admin who also repairs: his technician claims.
  if (user.tech_submit) links.push({ href: "/technician", label: "My technician claims" });
  links.push(...cx);
  return { links: withQueue(links, service.queue), notifications, kpis: kpiLinks({ base: "/audit/dashboard", tabs: tabsFor(false, false), quality: true, extra: service.kpis.filter((k) => !k.href.endsWith("/msi")) }) };
}

/** The service advisor: his branch's dashboard (read only), Complaints, VOR Part Query, Open WIPs and Courtesy Cars. */
const ADVISOR_LINKS: NavLink[] = [
  { href: "/advisor/dashboard", label: "Dashboard" },
  { href: "/advisor/msi", label: "Major Service Indicators" },
  { href: "/advisor/complaints", label: "Complaints" },
  { href: "/advisor/vor-parts", label: "VOR Part Query" },
  { href: "/advisor/open-wips", label: "Open WIPs" },
  { href: "/advisor/maintenance-schedule", label: "Maintenance Schedule and Oil Specification" },
  { href: "/advisor/courtesy-cars", label: "Courtesy Cars" },
  { href: "/advisor/card-reader", label: "Card Reader" },
  { href: "/advisor/manual", label: "Warranty Manual" },
];

/** The service advisor area; the reception team of the customer queue uses the same pages (and Query) - see lib/reception. */
export async function advisorNav(user: CurrentUser): Promise<PortalNav> {
  const [feedback, notifications, service, cx] = await Promise.all([feedbackLink(user.id, "/advisor/feedback"), getNotifications(user), serviceMenu("/advisor"), cxLinks(user)]);
  // The reception team (customer queue): the same pages without the branch dashboard, plus Query.
  const reception = isReception(user);
  // A queue account given courtesy car access (e.g. a receptionist): Courtesy Cars only.
  if (isCourtesyReception(user)) return { links: withQueue([...ADVISOR_LINKS.filter((l) => l.href === "/advisor/courtesy-cars"), feedback], service.queue), notifications, kpis: [] };
  const links = reception ? [...ADVISOR_LINKS.filter((l) => l.href !== "/advisor/dashboard"), { href: "/advisor/query", label: "Query" }] : isReceptionManager(user) ? [...ADVISOR_LINKS, { href: "/advisor/query", label: "Query" }] : ADVISOR_LINKS;
  // The reception team has no branch dashboard: the Service and Complaints dashboards; the reception manager also the warranty Overview.
  const overview: RailKpi[] = user.queue_role === "manager" ? [{ href: "/advisor/dashboard?tab=overview", label: "Overview", title: "Warranty KPI overview", dept: "warranty" }] : [];
  return {
    links: withQueue([...links, ...cx, feedback], service.queue),
    notifications,
    kpis: reception ? [...overview, ...service.kpis] : kpiLinks({ base: "/advisor/dashboard", tabs: tabsFor(false, false), extra: service.kpis }),
  };
}

/**
 * The person's own portal menu from their account (as the customer queue sees it), or null when their portal area has no
 * place for the queue (they keep the queue's own menu).
 */
export async function portalNavFor(user: CurrentUser): Promise<PortalNav | null> {
  if (user.role === "officer") return adminNav(user);
  if (user.role === "manager" || user.role === "national_manager") return adminNav({ ...user, role: "officer", viewOnly: true, managerKind: user.role });
  if (user.role === "service_manager") return auditNav({ ...user, role: "branch_admin", viewOnly: true, managerKind: "service_manager" });
  if (user.role === "branch_admin") return auditNav(user);
  if (user.role === "service_advisor" || isReception(user) || isCourtesyReception(user)) return advisorNav(user);
  return null;
}
