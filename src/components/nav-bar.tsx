"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import type { CurrentUser } from "@/lib/auth";
import { NotificationBell } from "@/components/notification-bell";
import { SettingsMenu } from "@/components/settings-menu";
import { NavList, type NavLink } from "@/components/nav-menu";
import { DeptSidebar } from "@/components/rail/dept-sidebar";
import { DashboardBar } from "@/components/rail/dashboard-bar";
import { VisitTracker } from "@/components/visits/visit-tracker";
import { ArrivalPrompt } from "@/components/queue/presence";
import { CardPopup } from "@/components/card-reader/card-popup";
import { QcFindingsAlert } from "@/components/qc/qc-findings-alert";
import { canReadCards } from "@/lib/card-reader";
import { AssistantWidget } from "@/components/assistant/assistant-widget";
import { SIDEBAR_KEY } from "@/lib/site";
import { homeHrefFor } from "@/lib/home/layout";
import { levelOf } from "@/lib/page-access";
import type { RailKpi } from "@/lib/rail";
import { saveNavLayout } from "@/app/actions/nav-layout";
import type { NavLayout } from "@/lib/nav-layout";

type NavNotifications = {
  count: number;
  items: {
    id: string;
    kind: "feedback" | "reply" | "audit" | "task" | "returned" | "courtesy";
    title: string;
    detail: string;
    href: string;
    at: string;
    ageDays?: number;
    urgent?: boolean;
  }[];
};

/**
 * Desktop sidebar: docked on the left and shown by default; people can hide it (the choice is kept in this browser).
 * The <html data-sidebar="closed"> attribute drives the layout (globals.css) and is set before first paint by
 * SIDEBAR_INIT_SCRIPT (root layout), so the page never jumps.
 */
const DESKTOP = "(min-width: 1280px)"; // keep in sync with globals.css (docked sidebar)

// Longest matching href wins, so a parent index route (e.g. "/admin") does
// not stay highlighted once you're on a more specific nested route (e.g.
// "/admin/cycles") that also starts with "/admin".
// A link may carry a query ("/admin/dashboard?tab=quality"): it is the current one only while the page has that query,
// and then it beats the plain link to the same page.
function activeHrefFor(pathname: string, links: NavLink[], search: URLSearchParams | null) {
  const matches = links.flatMap((link) => {
    const [path, query] = link.href.split("?");
    const want = query ? new URLSearchParams(query) : null;
    if (want && ![...want].every(([k, v]) => search?.get(k) === v)) return [];
    return [path, ...(link.match ?? [])]
      .filter((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`))
      .map((prefix) => ({ href: link.href, length: prefix.length + (want ? 1000 : 0) }));
  });
  return matches.sort((a, b) => b.length - a.length)[0]?.href;
}

// Officers manage branches and users (and their own password, from their row
// there); everyone else has just their own password.
function settingsLinksFor(user: CurrentUser): NavLink[] {
  return user.role === "officer" && !user.managerKind
    ? [
        { href: "/admin/branches", label: "Branches & Users" },
        { href: "/admin/emails", label: "Email settings" },
        ...(user.viewOnly ? [] : [{ href: "/admin/activity", label: "User activity" }, { href: "/admin/view-as", label: "View as another role" }]),
      ]
    : [{ href: "/account/password", label: "Change password" }];
}

function SidebarIcon() {
  return (
    <svg width="19" height="19" viewBox="0 0 20 20" fill="none" aria-hidden="true">
      <rect x="2.75" y="3.75" width="14.5" height="12.5" rx="2.25" stroke="currentColor" strokeWidth="1.5" />
      <path d="M7.75 4v12" stroke="currentColor" strokeWidth="1.5" />
    </svg>
  );
}

const ROLE_LABEL: Record<string, string> = {
  officer: "Warranty officer",
  branch_admin: "Warranty admin",
  service_manager: "Service manager",
  manager: "Manager",
  national_manager: "National Manager",
  data_analyst: "Data Analyst",
  technical: "Technical team",
  workshop_supervisor: "Workshop supervisor",
  team_leader: "Team leader",
  technician: "Technician",
  claims_reviewer: "Technician claims reviewer",
  service_advisor: "Service advisor",
  queue_user: "Queue",
  quality_controller: "Quality controller",
  quality_supervisor: "Quality supervisor",
  complaints_team: "Complaints team",
};

export function NavBar({
  user,
  links: areaLinks,
  notifications,
  roleDetail,
  kpis,
  home,
}: {
  user: CurrentUser;
  links: NavLink[];
  /** The dashboards this role can open, for the desktop rail's KPIs menu (each opens as its own page). */
  kpis?: RailKpi[];
  /** Initial bell state from the server; omit for roles that have no notifications. */
  notifications?: NavNotifications;
  /** The Home page of the menu when it is not this area's own (the customer queue inside the portal: the person's portal home). */
  home?: string;
  /** Shown after the role under the name, e.g. the service manager's branch (instead of "view only"). */
  roleDetail?: string;
}) {
  const pathname = usePathname();
  const search = useSearchParams();
  // The customer queue (its own area): a link in every menu for the people who work in it.
  const queueAccess = !!user.queue_role || user.role === "service_advisor" || user.role === "service_manager" || user.role === "officer" || user.role === "national_manager" || user.role === "manager";
  const withQueue = queueAccess && !pathname.startsWith("/queue") && !areaLinks.some((l) => l.href.startsWith("/queue"))
    ? [...areaLinks.filter((l) => !l.bottom), { href: "/queue", label: "Customer Queue" }, ...areaLinks.filter((l) => l.bottom)]
    : areaLinks;
  // Every area has a Home page (widgets and the person's own figures): first in the menu.
  const homeHref = home ?? homeHrefFor(pathname);
  const allLinks = homeHref && !withQueue.some((l) => l.href === homeHref) ? [{ href: homeHref, label: "Home" }, ...withQueue] : withQueue;
  // Pages the warranty officers hid for this role are left out (lib/page-access).
  const links = user.pageAccess ? allLinks.filter((l) => levelOf(user.pageAccess, l.href) !== "hidden") : allLinks;
  const kpiList = (kpis ?? []).filter((k) => levelOf(user.pageAccess, k.href) !== "hidden");
  // Each account arranges its own menu (kept on the account): drag entries into an order and into folders.
  const [layout, setLayout] = useState<NavLayout | null>((user.nav_layout as NavLayout | null) ?? null);
  const [organize, setOrganize] = useState(false);
  const [, startSave] = useTransition();
  const changeLayout = (next: NavLayout | null) => {
    setLayout(next);
    startSave(async () => {
      await saveNavLayout(next);
    });
  };
  const [open, setOpen] = useState(false); // phone / tablet drawer
  const [signingOut, setSigningOut] = useState(false);
  const [lastPathname, setLastPathname] = useState(pathname);

  // Close the drawer after navigating. Adjusting state during render (rather
  // than in an effect) avoids a cascading re-render.
  if (pathname !== lastPathname) {
    setLastPathname(pathname);
    setOpen(false);
  }

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("keydown", onKey);
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = previousOverflow;
    };
  }, [open]);

  /** Desktop: hide / show the docked sidebar. Phone: open the drawer. */
  function toggleMenu() {
    if (!window.matchMedia(DESKTOP).matches) return setOpen(true);
    const root = document.documentElement;
    const closed = root.dataset.sidebar !== "closed";
    if (closed) root.dataset.sidebar = "closed";
    else delete root.dataset.sidebar;
    try {
      localStorage.setItem(SIDEBAR_KEY, closed ? "closed" : "open");
    } catch {
      // private window: the choice lasts for this page only
    }
  }

  const activeHref = activeHrefFor(pathname, links, search);
  const mainLinks = links.filter((l) => !l.bottom);
  const bottomLinks = links.filter((l) => l.bottom);
  const activeLink = links.find((l) => l.href === activeHref);
  const activeLabel = activeLink?.title ?? activeLink?.label;
  const displayName = user.full_name?.trim() || user.email;
  const roleLabel = `${ROLE_LABEL[user.cxViewer ? "complaints_team" : (user.managerKind ?? user.role)] ?? ""}${roleDetail ? ` · ${roleDetail}` : user.managerKind === "manager" || user.managerKind === "national_manager" ? " · all branches" : user.viewOnly ? " · view only" : ""}`;
  const initials = displayName
    .split(/[\s@.]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase())
    .join("");

  // "Menu" and the button that turns arranging on: drag entries to reorder them, drop them on a folder, make folders.
  const organizeBar = (
    <div className="flex items-center justify-between gap-2 px-6 pb-1.5">
      <p className="text-[12px] font-medium text-neutral-500">{organize ? "Drag to arrange" : "Menu"}</p>
      <div className="flex items-center gap-1">
        {organize && layout && (
          <button type="button" onClick={() => changeLayout(null)} className="rounded-md px-1.5 py-0.5 text-[12px] font-medium text-neutral-500 hover:bg-neutral-900/[0.05] hover:text-neutral-900" title="Back to the standard menu">
            Reset
          </button>
        )}
        <button
          type="button"
          onClick={() => setOrganize((v) => !v)}
          aria-pressed={organize}
          title={organize ? "Done arranging" : "Arrange the menu: reorder entries and make folders"}
          className={`rounded-md px-1.5 py-0.5 text-[12px] font-medium transition ${organize ? "bg-neutral-900 text-white" : "text-neutral-500 hover:bg-neutral-900/[0.05] hover:text-neutral-900"}`}
        >
          {organize ? "Done" : "Arrange"}
        </button>
      </div>
    </div>
  );

  const brand = (
    <Link href="/" className="flex min-w-0 items-center gap-2.5">
      <Image src="/mg-logo.png" alt="MG" width={1037} height={1024} priority className="h-9 w-auto shrink-0" />
      <span className="min-w-0 leading-tight">
        <span className="block truncate text-[16px] font-semibold text-neutral-900">MG Warranty</span>
        <span className="block truncate text-[13px] text-neutral-500">Management</span>
      </span>
    </Link>
  );

  const account = (
    <div className="flex items-center gap-3 px-3 py-2.5">
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-neutral-900/[0.07] text-[13px] font-semibold text-neutral-700">{initials}</span>
      <span className="min-w-0 leading-tight">
        <span className="block truncate text-[14px] font-medium text-neutral-900" title={user.email}>
          {displayName}
        </span>
        {roleLabel && <span className="block truncate text-[13px] text-neutral-500">{roleLabel}</span>}
      </span>
    </div>
  );

  return (
    <>
      {/* Desktop (1280 px and up): the docked sidebar, links sorted into departments. Below that the drawer further down is the menu. */}
      <DeptSidebar
        links={links}
        kpis={kpiList}
        activeHref={activeHrefFor(pathname, [...links, ...kpiList], search)}
        header={
          <div className="flex items-center justify-between gap-2 px-5 pt-5 pb-4">
            {brand}
            <button
              type="button"
              onClick={toggleMenu}
              aria-label="Hide sidebar"
              title="Hide sidebar"
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-neutral-500 transition hover:bg-neutral-900/[0.05] hover:text-neutral-900"
            >
              <SidebarIcon />
            </button>
          </div>
        }
        footer={<div className="mx-3 mb-3 rounded-2xl bg-neutral-900/[0.035] p-1">{account}</div>}
      />

      {/* Top bar: a floating glass toolbar lined up with the sidebar panel - the page title on the left, the account
          controls grouped in one capsule on the right (Apple toolbars: few items, grouped, quiet). */}
      <header className="sticky top-0 z-20 px-3 pt-3 print:hidden">
        <div className="app-glass flex h-[52px] items-center justify-between gap-3 rounded-2xl pr-1.5 pl-2 shadow-[0_6px_24px_-12px_rgba(0,0,0,0.14)] ring-1 ring-neutral-900/[0.06]">
          <div className="flex min-w-0 items-center gap-2">
            <button
              type="button"
              onClick={toggleMenu}
              aria-label="Show or hide the menu"
              aria-expanded={open}
              aria-controls="app-drawer"
              title="Show / hide menu"
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-neutral-600 transition hover:bg-neutral-900/[0.05] hover:text-neutral-900"
            >
              <span className="xl:hidden">
                <svg width="19" height="19" viewBox="0 0 20 20" fill="none" aria-hidden="true">
                  <path d="M3 5.5h14M3 10h14M3 14.5h14" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
                </svg>
              </span>
              <span className="hidden xl:block">
                <SidebarIcon />
              </span>
            </button>
            {/* The brand shows here only while the sidebar (which carries it) is not on screen. */}
            <span className="app-topbar-brand flex min-w-0 items-center pr-1">{brand}</span>
            {activeLabel && (
              <span className="hidden min-w-0 items-center gap-3 sm:flex">
                <span className="app-topbar-brand h-5 w-px shrink-0 bg-neutral-900/10" aria-hidden="true" />
                <h2 className="truncate text-[17px] font-semibold tracking-[-0.01em] text-neutral-900">{activeLabel}</h2>
              </span>
            )}
          </div>
          <div className="flex shrink-0 items-center gap-0.5 rounded-xl bg-neutral-900/[0.04] p-0.5">
            {/* Page visits (user activity); the warranty officers see how many are online. */}
            <VisitTracker showOnline={user.role === "officer" && !user.viewOnly} />
            {notifications && (
              <NotificationBell
                initial={notifications}
                technician={user.role === "technician"}
                feedbackHref={user.role === "officer" ? (user.managerKind ? "/admin/my-feedback" : "/admin/feedbacks") : "/audit/feedback"}
                feedbackLabel={user.role === "officer" ? "All feedback" : "My feedback"}
                tasksHref={user.role === "officer" ? "/admin/tasks" : "/audit/tasks"}
              />
            )}
            <SettingsMenu links={settingsLinksFor(user)} />
            <span className="mx-0.5 h-5 w-px bg-neutral-900/10" aria-hidden="true" />
            <form method="post" action="/api/auth/sign-out" onSubmit={() => setSigningOut(true)}>
              <button
                type="submit"
                disabled={signingOut}
                aria-label="Sign out"
                title="Sign out"
                className="flex h-9 items-center gap-1.5 rounded-lg px-2.5 text-[13px] font-medium whitespace-nowrap text-neutral-600 transition hover:bg-[var(--surface)] hover:text-neutral-900 hover:shadow-sm active:scale-95 disabled:opacity-60"
              >
                <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M9.5 4.5h-3A1.5 1.5 0 005 6v12a1.5 1.5 0 001.5 1.5h3M14.5 16.5L19 12l-4.5-4.5M19 12H9.5" />
                </svg>
                <span className={signingOut ? "inline" : "hidden md:inline"}>{signingOut ? "Signing out…" : "Sign out"}</span>
              </button>
            </form>
          </div>
        </div>
      </header>

      {/* Page access set by the warranty officers: a page not open for the role, or one it may only look at. */}
      {(search?.get("noAccess") || user.pageViewOnly || search?.get("viewOnly")) && (
        <div className="mx-auto mt-2 w-full max-w-7xl px-4 print:hidden">
          <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900 ring-1 ring-amber-200">
            {search?.get("noAccess") ? "That page is not open for your role - ask the warranty officer if you need it." : search?.get("viewOnly") ? "View only: nothing was changed." : "View only: you can look at this page but not change anything."}
          </p>
        </div>
      )}

      {/* On a dashboard: pick the department, then the dashboard. */}
      {kpiList.length > 1 && <DashboardBar kpis={kpiList} />}

      {/* Customer queue advisors: "have you arrived?" in the morning and after the break. */}
      {!user.must_change_password && canReadCards(user) && <CardPopup />}
      {/* QC items (repair / replace) to agree with the customer: the service advisor sees them on every page. */}
      {!user.must_change_password && (!user.viewOnly || user.pageViewOnly) && user.branch_id && (user.role === "service_advisor" || user.role === "service_manager" || user.queue_role === "advisor" || user.queue_role === "manager") && <QcFindingsAlert />}
      {!user.must_change_password && user.branch_id && (user.queue_role === "advisor" || user.queue_role === "parts_advisor" || (user.role === "service_advisor" && !user.queue_role)) && <ArrivalPrompt />}

      {/* The portal assistant (chat): warranty officers, the national manager and service managers. */}
      {!user.must_change_password &&
        ((user.role === "officer" && user.managerKind !== "manager") || user.role === "national_manager" || user.role === "service_manager" || user.managerKind === "service_manager") && (
          <AssistantWidget firstName={(user.full_name ?? user.email).split(/[\s@.]/)[0]} />
        )}

      {/* Phone / tablet drawer: always mounted so it can animate both in and out; inert while closed keeps it out of tab
          order and from assistive tech. It sits outside <header> on purpose: the header's backdrop-filter would
          otherwise become the containing block of this fixed overlay and shrink it to the bar. */}
      <div className={`fixed inset-0 z-40 xl:hidden print:hidden ${open ? "" : "pointer-events-none"}`} inert={!open}>
        <button
          type="button"
          tabIndex={-1}
          aria-label="Close menu"
          onClick={() => setOpen(false)}
          className={`absolute inset-0 bg-black/30 transition-opacity duration-300 motion-reduce:transition-none ${open ? "opacity-100" : "opacity-0"}`}
        />
        <aside
          id="app-drawer"
          aria-label="Main menu"
          className={`absolute top-2 bottom-2 left-2 flex w-72 max-w-[85vw] flex-col rounded-2xl bg-[var(--surface)] shadow-2xl ring-1 ring-neutral-900/[0.06] transition-transform duration-300 ease-out motion-reduce:transition-none ${
            open ? "translate-x-0" : "-translate-x-[110%]"
          }`}
        >
          <div className="flex items-center justify-between gap-2 px-3.5 pt-3.5 pb-3">
            {brand}
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="Close menu"
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-neutral-500 transition hover:bg-neutral-900/[0.05] hover:text-neutral-900"
            >
              <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                <path d="M3.5 3.5l9 9M12.5 3.5l-9 9" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
              </svg>
            </button>
          </div>
          {organizeBar}
          <nav className="flex-1 overflow-y-auto px-2 pb-2">
            <NavList links={mainLinks} activeHref={activeHref} animateIn={open} layout={layout} organize={organize} onLayoutChange={changeLayout} />
          </nav>
          {bottomLinks.length > 0 && (
            <div className="px-2 pb-1">
              <NavList links={bottomLinks} activeHref={activeHref} />
            </div>
          )}
          <div className="border-t border-neutral-900/[0.06] p-1.5">{account}</div>
        </aside>
      </div>
    </>
  );
}
