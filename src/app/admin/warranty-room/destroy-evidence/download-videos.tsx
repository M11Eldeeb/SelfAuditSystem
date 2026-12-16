"use client";

import { useState } from "react";
import { Glyph } from "@/components/ui/glyph";
import { startDownload } from "@/lib/downloads/manager";

/**
 * Downloads scrap-evidence videos as normal files: on Chrome / Edge the person picks where to save and they go into
 * one folder; elsewhere each video downloads on its own. Keeps going when another page is opened (progress at the
 * bottom of every page).
 */
export function DownloadVideosButton({ videos, folder, label }: { videos: { id: string; name: string }[]; folder: string; label?: string }) {
  const [started, setStarted] = useState(false);
  if (!videos.length) return null;
  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      <button
        type="button"
        onClick={async () => {
          await startDownload(folder, folder, videos.map((v) => ({ url: `/api/warranty-room/scrap-video/${v.id}?download=1`, name: v.name })));
          setStarted(true);
        }}
        className="inline-flex items-center gap-1.5 rounded-lg bg-neutral-900 px-3 py-1.5 text-xs font-semibold text-white shadow-sm hover:bg-neutral-700"
      >
        <Glyph name="download" />
        {label ?? `Download video${videos.length === 1 ? "" : "s"} (${videos.length})`}
      </button>
      {started && <span className="text-xs text-neutral-500">Downloading - progress is at the bottom of the screen.</span>}
    </span>
  );
}
