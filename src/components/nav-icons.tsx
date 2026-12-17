// Menu icons: one simple line style (1.6 stroke, 20 px), matched to the sidebar text. Picked from the link's address.

const P: Record<string, string> = {
  // Dashboard: a gauge with its needle.
  dashboard: "M3.5 14.5a6.5 6.5 0 1113 0M10 14.5l3-4.2M6.2 10.4l.8.6M10 8v1M3.5 14.5h1.5M15 14.5h1.5M10 15.5a1 1 0 100-2 1 1 0 000 2z",
  // Courtesy car: a car seen from the side with a hand-over arrow above it.
  courtesy: "M2.5 14v-2.5l2.2-3.5h7.6l3 3.5h2.2V14h-1.3M7.8 14h4.4M6 15.5a1.5 1.5 0 100-3 1.5 1.5 0 000 3zM14 15.5a1.5 1.5 0 100-3 1.5 1.5 0 000 3zM5.5 4.5h8M11.5 2.5l2 2-2 2",
  audits: "M7 3.5h6M7.5 2.5h5v2h-5zM5 3.5H4.5v14h11v-14H15M7 10l2 2 4-4",
  results: "M4 16.5V9M8.5 16.5V4M13 16.5v-5M17 16.5H3",
  schedule: "M3.5 5.5h13v11h-13zM3.5 8.5h13M7 3.5v3M13 3.5v3M6.5 11.5h2M11.5 11.5h2M6.5 14h2",
  room: "M3 6.5l7-3.5 7 3.5v8l-7 3.5-7-3.5zM3 6.5l7 3.5 7-3.5M10 10v8",
  returns: "M7.5 5.5L4 9l3.5 3.5M4 9h8.5a3.5 3.5 0 010 7H9",
  rejected: "M10 17a7 7 0 100-14 7 7 0 000 14zM7.5 7.5l5 5M12.5 7.5l-5 5",
  inquiries: "M4 4.5h12v8.5H9l-3.5 3v-3H4zM7 8h6M7 10.5h4",
  documents: "M2.5 5.5a1 1 0 011-1h4l1.5 2h7.5a1 1 0 011 1v8a1 1 0 01-1 1h-13a1 1 0 01-1-1z",
  complaints: "M3.5 8v4h2.5l6 3.5v-11L6 8zM14.5 7.5a3.5 3.5 0 010 5M6 12l1 4.5h2L8.5 12",
  vor: "M8.5 14.5a6 6 0 100-12 6 6 0 000 12zM13 13l4.5 4.5M6 8.5h5M8.5 6v5",
  wips: "M3 13.5l1.5-4.5h11l1.5 4.5v2.5H3zM5.5 16v1.5M14.5 16v1.5M6 12.5h.01M14 12.5h.01M7 6.5V4h6v2.5",
  shield: "M10 2.5l6 2.5v4.5c0 4-2.6 6.8-6 8-3.4-1.2-6-4-6-8V5zM7.3 10l1.9 1.9 3.6-3.8",
  key: "M12.5 3.5a4 4 0 11-3.4 6.1L3.5 15.2v1.8h2.2v-1.5h1.5V14h1.5l1.6-1.6A4 4 0 0112.5 3.5zM13.5 6.5h.01",
  feedback: "M3.5 4.5h13v9h-6l-4 3v-3h-3zM7 9h.01M10 9h.01M13 9h.01",
  wrench: "M12.5 3.5a3.5 3.5 0 00-3.2 4.9L3.8 13.9a1.4 1.4 0 002 2l5.5-5.5a3.5 3.5 0 004.9-3.2l-2 2-2-.5-.5-2z",
  list: "M7.5 5.5h9M7.5 10h9M7.5 14.5h9M4 5.5h.01M4 10h.01M4 14.5h.01",
  plus: "M10 4v12M4 10h12",
  money: "M3 5.5h14v9H3zM10 12a2 2 0 100-4 2 2 0 000 4zM5.5 8v4M14.5 8v4",
  code: "M10 3.5l1.6 3.3 3.6.5-2.6 2.5.6 3.6L10 11.7l-3.2 1.7.6-3.6-2.6-2.5 3.6-.5z",
  home: "M3.5 9L10 3.5 16.5 9v7.5h-13z",
  submit: "M4 15.5h12M10 13.5V4M6.5 7.5L10 4l3.5 3.5",
  query: "M8.5 14.5a6 6 0 100-12 6 6 0 000 12zM13 13l4.5 4.5M6 7.5h5M6 10h3.5",
  // Quality seal: a rosette with a check mark and two ribbons.
  quality: "M10 13a5 5 0 100-10 5 5 0 000 10zM7.8 8.1l1.5 1.5 2.9-3M7.2 12.2L6 17.5l4-2 4 2-1.2-5.3",
  // Customer queue: a ticket with a number line; people; a TV; a gear; a parts box.
  queue: "M3.5 6.5h13v2a1.5 1.5 0 000 3v2h-13v-2a1.5 1.5 0 000-3zM12.5 6.5v7M6 9h4M6 11h3",
  people: "M7.5 9a2.5 2.5 0 100-5 2.5 2.5 0 000 5zM3 16c0-2.5 2-4.5 4.5-4.5S12 13.5 12 16M13.5 9a2 2 0 100-4M14.5 11.6c1.6.4 2.5 2 2.5 4.4",
  tv: "M3 4.5h14v9H3zM7 16.5h6M10 13.5v3",
  gear: "M10 12.5a2.5 2.5 0 100-5 2.5 2.5 0 000 5zM10 2.5v2M10 15.5v2M2.5 10h2M15.5 10h2M4.7 4.7l1.4 1.4M13.9 13.9l1.4 1.4M4.7 15.3l1.4-1.4M13.9 6.1l1.4-1.4",
  box: "M3.5 6.5L10 3l6.5 3.5v7L10 17l-6.5-3.5zM3.5 6.5L10 10l6.5-3.5M10 10v7",
  // Warranty Manual: an open book with lines on its pages.
  manual: "M10 5.5c-1.6-1.2-3.8-1.8-6.5-1.5v11c2.7-.3 4.9.3 6.5 1.5 1.6-1.2 3.8-1.8 6.5-1.5V4c-2.7-.3-4.9.3-6.5 1.5zM10 5.5v11M5.5 7.5c1 0 1.9.2 2.6.6M5.5 10c1 0 1.9.2 2.6.6M14.5 7.5c-1 0-1.9.2-2.6.6M14.5 10c-1 0-1.9.2-2.6.6",
  // Page access: a padlock with an eye-slot keyhole.
  access: "M5 9h10v8H5zM7 9V6.5a3 3 0 016 0V9M10 12v2.5M10 12a.01.01 0 100 .01",
};

function keyFor(href: string, label: string): string {
  const h = href.toLowerCase();
  const l = label.toLowerCase();
  if (h === "#folder") return "documents";
  if (h === "#group") return l === "dashboards" ? "dashboard" : "shield";
  if (l.startsWith("ams")) return "submit";
  if (l.startsWith("submit")) return "plus";
  if (h.includes("tab=quality")) return "quality";
  if (h.endsWith("/manual")) return "manual";
  if (h.includes("page-access")) return "access";
  if (h.includes("warranty-activations")) return "shield";
  if (h.startsWith("/queue") || h.startsWith("/q/")) {
    if (h.includes("/display")) return "tv";
    if (h.endsWith("/settings") || h.endsWith("/admin")) return "gear";
    if (h.endsWith("/parts")) return "box";
    if (h.endsWith("/team") || h.endsWith("/customers")) return "people";
    if (h.endsWith("/analytics")) return "results";
    if (h.endsWith("/appointments")) return "schedule";
    return "queue";
  }
  if (h === "/technician" || l === "my claims") return "list";
  if (h.endsWith("/query")) return "query";
  if (h === "/qs") return "dashboard";
  if (h === "/cx" || h.startsWith("/complaint")) return "list";
  if (h === "/cx/new") return "query";
  if (h === "/cx/kpi") return "dashboard";
  if (h.includes("quality-control") || h === "/qc" || h.startsWith("/qc/analysis") || h === "/qs/reports" || l === "qc records") return "quality";
  if (h.includes("/msi")) return "results";
  if (h.includes("dashboard") || h.includes("sub-dealer")) return "dashboard";
  if (h.includes("schedule")) return "schedule";
  if (h.includes("results")) return "results";
  if (h.includes("technician-claims")) return "wrench";
  if (h.includes("warranty-room")) return "room";
  if (h.includes("part-returns")) return "returns";
  if (h.includes("rejected")) return "rejected";
  if (h.includes("inquir") || h.includes("verification")) return "inquiries";
  if (h.includes("documents")) return "documents";
  if (h.includes("complaints")) return "complaints";
  if (h.includes("vor-parts")) return "vor";
  if (h.includes("open-wips")) return "wips";
  if (h.includes("courtesy")) return "courtesy";
  if (h.includes("card-reader")) return "documents";
  if (h.includes("feedback")) return "feedback";
  if (h.includes("reconciliation")) return "money";
  if (h.includes("audit") || h === "/audit") return "audits";
  if (h.startsWith("/technical")) return "code";
  return "home";
}

export function NavIcon({ href, label, size = 18 }: { href: string; label: string; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="shrink-0 opacity-90">
      <path d={P[keyFor(href, label)]} />
    </svg>
  );
}

/** An icon picked by its key (the rail's department buttons), same line style as NavIcon. */
export function KeyIcon({ name, size = 20 }: { name: string; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="shrink-0">
      <path d={P[name] ?? P.list} />
    </svg>
  );
}
