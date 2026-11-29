"use client";

import { useSyncExternalStore } from "react";

const read = () => document.cookie.split("; ").find((c) => c.startsWith("viewing-as="))?.slice("viewing-as=".length) ?? "";
/** Looked at again every 15 seconds: the hour may run out. */
const subscribe = (cb: () => void) => {
  const id = setInterval(cb, 15_000);
  return () => clearInterval(id);
};

/** On every page while a warranty officer views as another account: whose pages these are, and Exit. */
export function ViewAsBanner() {
  const raw = useSyncExternalStore(subscribe, read, () => "");
  if (!raw) return null;
  let name = "";
  let role = "";
  let exp = 0;
  try {
    const v = JSON.parse(decodeURIComponent(raw)) as { name?: string; role?: string; exp?: number };
    name = String(v.name ?? "");
    role = String(v.role ?? "").replace(/_/g, " ");
    exp = Number(v.exp ?? 0);
  } catch {
    // shown without the name
  }
  const until = exp ? new Date(exp).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Riyadh" }) : "";
  return (
    <div role="status" className="fixed inset-x-3 bottom-3 z-[90] mx-auto flex max-w-xl items-center justify-between gap-3 rounded-2xl bg-neutral-900 px-4 py-3 text-sm text-white shadow-2xl ring-1 ring-white/15 print:hidden">
      <span className="min-w-0">
        <span className="block truncate font-semibold">
          Viewing as {name}
          {role && <span className="font-normal opacity-70"> · {role}</span>}
        </span>
        <span className="block text-xs opacity-70">Nothing you do is saved{until && ` · until ${until}`}</span>
      </span>
      <form method="post" action="/api/view-as" className="shrink-0">
        <button type="submit" className="rounded-lg bg-white px-4 py-2 font-semibold text-neutral-900 hover:bg-neutral-200">
          Exit
        </button>
      </form>
    </div>
  );
}
