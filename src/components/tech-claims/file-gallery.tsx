"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { Glyph } from "@/components/ui/glyph";
import { fmtBytes } from "./upload";

type GalleryFile = { id: string; name: string; mimeType: string; size: number };

const DEFAULT_BASE = "/api/tech-claims/file";
const makeUrl = (base: string) => (id: string, download = false) => `${base}/${id}${download ? "?download=1" : ""}`;
const kindOf = (mime: string) => (mime.startsWith("image/") ? "image" : mime.startsWith("video/") ? "video" : mime === "application/pdf" ? "pdf" : "none");

/** Full-screen preview of one file (as in Warranty and Technical Documents), with previous / next through the claim's files. */
function Preview({ files, index, onIndex, onClose, base }: { files: GalleryFile[]; index: number; onIndex: (i: number) => void; onClose: () => void; base: string }) {
  const fileUrl = makeUrl(base);
  const f = files[index];
  const k = kindOf(f.mimeType);
  const prev = useCallback(() => onIndex((index - 1 + files.length) % files.length), [index, files.length, onIndex]);
  const next = useCallback(() => onIndex((index + 1) % files.length), [index, files.length, onIndex]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      else if (e.key === "ArrowRight") next();
      else if (e.key === "ArrowLeft") prev();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose, next, prev]);
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-2 sm:p-6" onClick={onClose} role="dialog" aria-modal="true" aria-label={f.name}>
      <div className="flex h-full max-h-[92vh] w-full max-w-6xl flex-col overflow-hidden rounded-xl bg-white shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-neutral-200 px-4 py-3">
          <div className="min-w-0">
            <div className="truncate font-semibold text-neutral-900" title={f.name}>
              <Glyph name={k === "image" ? "image" : k === "video" ? "video" : k === "pdf" ? "pdf" : "file"} className="mr-1.5 text-neutral-500" />
              {f.name}
            </div>
            <div className="text-xs text-neutral-500">
              {index + 1} of {files.length} · {fmtBytes(f.size)}
            </div>
          </div>
          <div className="flex items-center gap-2">
            {files.length > 1 && (
              <>
                <button type="button" onClick={prev} aria-label="Previous file" className="rounded-lg border border-neutral-300 px-2.5 py-1.5 text-xs font-semibold text-neutral-700 hover:bg-neutral-50">
                  ‹ Previous
                </button>
                <button type="button" onClick={next} aria-label="Next file" className="rounded-lg border border-neutral-300 px-2.5 py-1.5 text-xs font-semibold text-neutral-700 hover:bg-neutral-50">
                  Next ›
                </button>
              </>
            )}
            <a href={fileUrl(f.id, true)} className="rounded-lg bg-brand px-3 py-1.5 text-xs font-semibold text-white hover:bg-brand-dark">
              <Glyph name="download" className="mr-1.5" />
              Download
            </a>
            <button type="button" onClick={onClose} className="rounded-lg bg-neutral-900 px-3 py-1.5 text-xs font-semibold text-white">
              Close
            </button>
          </div>
        </div>
        <div className="min-h-0 flex-1 bg-neutral-100">
          {k === "pdf" && <iframe key={f.id} src={fileUrl(f.id)} title={f.name} className="h-full w-full" />}
          {k === "image" && <ImageView key={f.id} src={fileUrl(f.id)} alt={f.name} />}
          {k === "video" && <VideoView key={f.id} src={fileUrl(f.id)} download={fileUrl(f.id, true)} />}
          {k === "none" && (
            <div className="flex h-full flex-col items-center justify-center gap-3 p-6 text-center text-sm text-neutral-600">
              This file type cannot be shown in the browser.
              <a href={fileUrl(f.id, true)} className="rounded-lg bg-brand px-4 py-2 text-sm font-semibold text-white hover:bg-brand-dark">
                Download {f.name}
              </a>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

/** A photo in the preview: fitted to the window; a click zooms in on that point (2.5 times, scroll to move), another zooms out. */
function ImageView({ src, alt }: { src: string; alt: string }) {
  const box = useRef<HTMLDivElement>(null);
  const [at, setAt] = useState<{ x: number; y: number; w: number; h: number } | null>(null);
  useLayoutEffect(() => {
    const b = box.current;
    if (!b || !at) return;
    b.scrollLeft = at.x * at.w - b.clientWidth / 2;
    b.scrollTop = at.y * at.h - b.clientHeight / 2;
  }, [at]);
  // Without a pointer (keyboard) the zoom goes to the middle.
  const toggle = (img: HTMLElement, point?: { x: number; y: number }) => {
    if (at) return setAt(null);
    const r = img.getBoundingClientRect();
    setAt({ x: point ? (point.x - r.left) / r.width : 0.5, y: point ? (point.y - r.top) / r.height : 0.5, w: r.width * 2.5, h: r.height * 2.5 });
  };
  return (
    <div ref={box} className={`flex h-full w-full p-4 ${at ? "overflow-auto" : "items-center justify-center overflow-hidden"}`}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={src}
        alt={alt}
        role="button"
        tabIndex={0}
        aria-label={`${alt} - ${at ? "zoom out" : "zoom in"}`}
        aria-pressed={!!at}
        onClick={(e) => toggle(e.currentTarget, { x: e.clientX, y: e.clientY })}
        onKeyDown={(e) => {
          if (e.key !== "Enter" && e.key !== " ") return;
          e.preventDefault();
          toggle(e.currentTarget);
        }}
        style={at ? { width: at.w, height: at.h } : undefined}
        className={at ? "m-auto block max-w-none shrink-0 cursor-zoom-out" : "max-h-full max-w-full cursor-zoom-in object-contain"}
      />
    </div>
  );
}

/**
 * A video in the preview. A video this browser can play only as sound (no picture - e.g. an iPhone HEVC video on a
 * computer without the HEVC codec) says so, instead of a black screen.
 */
function VideoView({ src, download }: { src: string; download: string }) {
  const [noPicture, setNoPicture] = useState(false);
  return (
    <div className="relative h-full w-full">
      <video
        src={src}
        controls
        preload="metadata"
        playsInline
        onLoadedMetadata={(e) => setNoPicture(e.currentTarget.videoWidth === 0)}
        className="h-full w-full bg-black"
      />
      {noPicture && (
        <div className="absolute inset-x-0 top-0 m-3 rounded-lg bg-amber-50 px-4 py-3 text-sm text-amber-900 shadow">
          This browser can play only the sound of this video (its picture format, usually iPhone HEVC, is not supported here).{" "}
          <a href={download} className="font-semibold underline">
            Download it
          </a>{" "}
          and open it with VLC, or open it on a phone.
        </div>
      )}
    </div>
  );
}

/** The claim's files: photo / video tiles and a PDF list - a click opens the preview. */
/** `base`: the file route (default the technician claims' one; quality control uses /api/qc/file). */
export function TechClaimFileGallery({ files, base = DEFAULT_BASE }: { files: GalleryFile[]; base?: string }) {
  const fileUrl = makeUrl(base);
  const media = files.filter((f) => f.mimeType.startsWith("image/") || f.mimeType.startsWith("video/"));
  const docs = files.filter((f) => !media.includes(f));
  const ordered = [...media, ...docs];
  const [open, setOpen] = useState<number | null>(null);
  const show = (f: GalleryFile) => setOpen(ordered.indexOf(f));

  return (
    <>
      {media.length > 0 && (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {media.map((f) => (
            <button key={f.id} type="button" onClick={() => show(f)} className="group space-y-1 text-left">
              <div className="relative overflow-hidden rounded-lg bg-neutral-100">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={`${fileUrl(f.id)}?thumb=1`} alt={f.name} loading="lazy" className="aspect-video w-full object-cover transition group-hover:scale-[1.02]" />
                {f.mimeType.startsWith("video/") && (
                  <span className="absolute inset-0 flex items-center justify-center">
                    <span className="flex h-11 w-11 items-center justify-center rounded-full bg-black/55 text-white">
                      <svg width="18" height="18" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
                        <path d="M6 4l10 6-10 6z" />
                      </svg>
                    </span>
                  </span>
                )}
              </div>
              <div className="truncate text-xs text-neutral-500">
                {f.name} · {fmtBytes(f.size)}
              </div>
            </button>
          ))}
        </div>
      )}
      {docs.length > 0 && (
        <ul className="divide-y divide-neutral-100 rounded-lg border border-neutral-100 text-sm">
          {docs.map((f) => (
            <li key={f.id}>
              <button type="button" onClick={() => show(f)} className="flex w-full items-center gap-2 px-3 py-2 text-left hover:bg-neutral-50">
                <Glyph name="pdf" className="text-neutral-500" />
                <span className="min-w-0 flex-1 truncate hover:text-brand">{f.name}</span>
                <span className="text-xs text-neutral-500">{fmtBytes(f.size)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {open != null && ordered[open] && <Preview files={ordered} index={open} onIndex={setOpen} onClose={() => setOpen(null)} base={base} />}
    </>
  );
}
