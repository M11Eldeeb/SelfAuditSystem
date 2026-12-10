"use client";

import { useEffect, useState } from "react";

const EVERY_MS = 5 * 60_000;

/**
 * After a new version of the portal goes live, a page opened before it can no longer save ("Server Action ... was not
 * found on the server"). When the page comes back on screen (and every 5 minutes) it asks for the live version; if it
 * changed, a banner asks to reload. It never reloads by itself - a form being filled stays as it is.
 */
export function UpdateBanner() {
  const [stale, setStale] = useState(false);
  useEffect(() => {
    let mine: string | null = null;
    let stopped = false;
    const check = async () => {
      if (stopped || document.visibilityState !== "visible") return;
      try {
        const r = await fetch("/api/version", { cache: "no-store" });
        const { v } = (await r.json()) as { v?: string };
        if (!v) return;
        if (mine == null) mine = v;
        else if (v !== mine) setStale(true);
      } catch {
        // offline: try again later
      }
    };
    void check();
    const timer = setInterval(() => void check(), EVERY_MS);
    const onShow = () => void check();
    document.addEventListener("visibilitychange", onShow);
    return () => {
      stopped = true;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onShow);
    };
  }, []);
  if (!stale) return null;
  return (
    <div className="fixed inset-x-0 bottom-0 z-[100] flex flex-wrap items-center justify-center gap-3 bg-neutral-900 px-4 py-3 text-sm text-white shadow-2xl print:hidden">
      <span>
        The portal was updated - reload the page before you save. · تم تحديث النظام - أعد تحميل الصفحة قبل الحفظ.
      </span>
      <button type="button" onClick={() => window.location.reload()} className="rounded-lg bg-white px-4 py-1.5 font-semibold text-neutral-900">
        Reload · تحديث
      </button>
    </div>
  );
}
