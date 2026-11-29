"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";

const BEAT_MS = 4 * 60_000;
let last = { path: "", at: 0 };

/**
 * Reports the page a signed-in person opens (and that it is still on screen, every 4 minutes) for the user activity page.
 * For the warranty officers it also shows how many accounts are online now, linking to that page.
 */
export function VisitTracker({ showOnline }: { showOnline: boolean }) {
  const pathname = usePathname();
  const [online, setOnline] = useState<number | null>(null);

  useEffect(() => {
    let stopped = false;
    const report = async (open: boolean) => {
      try {
        const res = await fetch("/api/visit", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ path: pathname, open }), keepalive: true });
        const data = res.ok ? ((await res.json()) as { online?: number | null }) : {};
        if (!stopped && typeof data.online === "number") setOnline(data.online);
      } catch {
        // Offline: nothing to report.
      }
    };
    // The same page mounted again at once (e.g. the menu redrawn) is one visit.
    const again = last.path === pathname && Date.now() - last.at < 5000;
    last = { path: pathname, at: Date.now() };
    void report(!again);
    const beat = () => {
      if (document.visibilityState === "visible") void report(false);
    };
    const timer = setInterval(beat, BEAT_MS);
    return () => {
      stopped = true;
      clearInterval(timer);
    };
  }, [pathname]);

  if (!showOnline || online === null) return null;
  return (
    <Link
      href="/admin/activity"
      title="User activity: who is online and which pages are visited"
      aria-label={`${online} online now - open user activity`}
      className="flex h-9 items-center gap-1.5 rounded-lg px-2.5 text-[13px] font-medium whitespace-nowrap text-neutral-600 transition hover:bg-[var(--surface)] hover:text-neutral-900 hover:shadow-sm"
    >
      <span className="h-2 w-2 rounded-full bg-emerald-500" aria-hidden="true" />
      <span className="tabular-nums">{online}</span>
      <span className="hidden md:inline">online</span>
    </Link>
  );
}
