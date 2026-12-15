"use client";

import { useState } from "react";
import { Glyph } from "@/components/ui/glyph";
import { startDownload } from "@/lib/downloads/manager";

/**
 * One click: every photo, video and PDF of the claim, as normal files (no ZIP). On a computer with Chrome or Edge the
 * person picks where to save and the files go into a folder named after the claim; elsewhere each file is downloaded on
 * its own (the browser may ask once to allow several downloads). Files with the same name get "(2)", "(3)"...
 * The download keeps going when another page is opened (lib/downloads/manager; progress at the bottom of every page).
 */
export function DownloadAllButton({ files, zipName }: { files: { id: string; name: string }[]; zipName: string }) {
  const [started, setStarted] = useState(false);
  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      <button
        type="button"
        disabled={!files.length}
        onClick={async () => {
          await startDownload(zipName, zipName, files.map((f) => ({ url: `/api/tech-claims/file/${f.id}`, name: f.name })));
          setStarted(true);
        }}
        className="inline-flex items-center gap-1.5 rounded-lg bg-brand px-3 py-1.5 text-sm font-semibold text-white hover:bg-brand-dark disabled:opacity-60"
      >
        <Glyph name="download" />
        {`Download all (${files.length})`}
      </button>
      {started && <span className="text-xs text-neutral-500">Downloading - you can open other pages; progress is at the bottom of the screen.</span>}
    </span>
  );
}
