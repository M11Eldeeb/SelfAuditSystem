"use client";

// Downloads that keep going when the person opens another page of the portal: the work runs here, outside any page
// (a page that is left only stops showing it), and the progress card (components/download-tray) is on every page.
// Closing or reloading the tab would stop it - the browser asks first while something is downloading.

type DirHandle = {
  getDirectoryHandle: (name: string, o?: { create?: boolean }) => Promise<DirHandle>;
  getFileHandle: (name: string, o?: { create?: boolean }) => Promise<{ createWritable: () => Promise<WritableStream<Uint8Array> & { close?: () => Promise<void> }> }>;
};
export type PickerWindow = Window & { showDirectoryPicker?: (o?: { mode?: "readwrite"; id?: string }) => Promise<DirHandle> };

export type DownloadJob = {
  id: string;
  title: string;
  total: number;
  done: number;
  state: "running" | "done" | "failed";
  message: string | null;
};

type FileItem = { url: string; name: string };

let jobs: DownloadJob[] = [];
const listeners = new Set<() => void>();
const emit = () => {
  jobs = [...jobs];
  for (const l of listeners) l();
};
const update = (id: string, patch: Partial<DownloadJob>) => {
  jobs = jobs.map((j) => (j.id === id ? { ...j, ...patch } : j));
  emit();
};

export const downloadStore = {
  subscribe(l: () => void) {
    listeners.add(l);
    return () => listeners.delete(l);
  },
  get: () => jobs,
  getServer: () => [] as DownloadJob[],
  dismiss(id: string) {
    jobs = jobs.filter((j) => j.id !== id || j.state === "running");
    emit();
  },
};

export const busy = () => jobs.some((j) => j.state === "running");

const safe = (s: string) => s.replace(/[\\/:*?"<>|]+/g, "_").trim() || "file";
function uniqueNames(files: FileItem[]) {
  const used = new Map<string, number>();
  return files.map((f) => {
    const name = safe(f.name);
    const n = (used.get(name) ?? 0) + 1;
    used.set(name, n);
    return n === 1 ? name : name.replace(/(\.[^.]+)?$/, ` (${n})$1`);
  });
}

/**
 * Downloads every file: into a folder named `folder` that the person picks (Chrome / Edge on a computer), else each
 * file to the Downloads folder. Must be called from a click (the folder picker needs it). Returns at once after the
 * picker; the files keep coming whatever page is open.
 */
export async function startDownload(title: string, folder: string, files: FileItem[]): Promise<void> {
  if (!files.length) return;
  const pick = (window as PickerWindow).showDirectoryPicker?.bind(window);
  let dir: DirHandle | null = null;
  if (pick) {
    try {
      const root = await pick({ mode: "readwrite", id: "tech-claim-files" });
      dir = await root.getDirectoryHandle(safe(folder), { create: true });
    } catch {
      return; // cancelled
    }
  }
  const id = crypto.randomUUID();
  jobs = [...jobs, { id, title, total: files.length, done: 0, state: "running", message: null }];
  emit();
  const names = uniqueNames(files);
  void (async () => {
    try {
      for (let i = 0; i < files.length; i++) {
        if (dir) {
          const res = await fetch(files[i].url);
          if (!res.ok || !res.body) throw new Error(`Could not read "${files[i].name}" from Google Drive.`);
          const handle = await dir.getFileHandle(names[i], { create: true });
          await res.body.pipeTo(await handle.createWritable());
        } else {
          const a = document.createElement("a");
          a.href = `${files[i].url}${files[i].url.includes("?") ? "&" : "?"}download=1`;
          a.download = names[i];
          document.body.appendChild(a);
          a.click();
          a.remove();
          await new Promise((r) => setTimeout(r, 900)); // browsers drop clicks that come too fast
        }
        update(id, { done: i + 1 });
      }
      update(id, { state: "done", message: dir ? `Saved in the folder "${safe(folder)}".` : "Sent to your Downloads folder." });
    } catch (e) {
      update(id, { state: "failed", message: e instanceof Error ? e.message : "The download failed - please try again." });
    }
  })();
}
