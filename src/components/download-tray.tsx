"use client";

import { useEffect, useSyncExternalStore } from "react";
import { busy, downloadStore } from "@/lib/downloads/manager";

/** The downloads in progress, bottom corner of every page (they go on when another page is opened). */
export function DownloadTray() {
  const jobs = useSyncExternalStore(downloadStore.subscribe, downloadStore.get, downloadStore.getServer);
  const running = jobs.some((j) => j.state === "running");

  // Closing or reloading the tab would stop the download: the browser asks first.
  useEffect(() => {
    if (!running) return;
    const warn = (e: BeforeUnloadEvent) => {
      if (!busy()) return;
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [running]);

  if (!jobs.length) return null;
  return (
    <div className="fixed end-4 bottom-4 z-[60] w-80 max-w-[calc(100vw-2rem)] space-y-2 print:hidden">
      {jobs.map((j) => {
        const pct = Math.round((j.done / Math.max(1, j.total)) * 100);
        return (
          <div key={j.id} role="status" className="rounded-2xl bg-white p-3 shadow-lg ring-1 ring-black/10 dark:bg-neutral-900 dark:ring-white/10">
            <div className="flex items-start gap-2">
              <span aria-hidden className="text-lg leading-none">
                {j.state === "running" ? "⬇" : j.state === "done" ? "✓" : "⚠"}
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold text-neutral-900 dark:text-white">{j.title}</p>
                <p className="text-xs text-neutral-500">
                  {j.state === "running" ? `${j.done} of ${j.total} files - you can open other pages` : j.message}
                </p>
              </div>
              {j.state !== "running" && (
                <button type="button" onClick={() => downloadStore.dismiss(j.id)} aria-label="Close" className="rounded px-1 text-neutral-400 hover:text-neutral-700">
                  ✕
                </button>
              )}
            </div>
            {j.state === "running" && (
              <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-neutral-200">
                <div className="h-full rounded-full bg-[#c4121a] transition-all" style={{ width: `${pct}%` }} />
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
