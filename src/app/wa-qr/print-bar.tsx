"use client";

import { useRouter } from "next/navigation";

/** The sticker page's options (branch, size, how many) and the Print button; not printed. */
export function PrintBar({ branches, branch, all, size, sizes, count, perPage, url }: { branches: { code: string; name: string }[]; branch: string; all: boolean; size: number; sizes: number[]; count: number; perPage: number; url: string }) {
  const router = useRouter();
  const go = (p: { b?: string; cm?: number; n?: number }) => {
    const q = new URLSearchParams();
    const b = p.b ?? branch;
    if (b) q.set("b", b);
    q.set("cm", String(p.cm ?? size));
    if (p.n) q.set("n", String(p.n));
    router.replace(`/wa-qr?${q}`);
  };
  const field = "rounded-lg border border-neutral-300 bg-white px-2 py-1.5 text-sm";
  return (
    <div className="sticky top-0 z-10 mb-4 border-b border-black/5 bg-white/90 px-4 py-3 backdrop-blur print:hidden">
      <div className="mx-auto flex max-w-[190mm] flex-wrap items-center gap-3">
        <h1 className="text-base font-bold text-[#1d1d1f]">Warranty Information Update QR stickers</h1>
        <label className="flex items-center gap-1.5 text-sm text-[#3a3a3c]">
          Branch
          <select className={field} value={branch} onChange={(e) => go({ b: e.target.value })}>
            {all && <option value="">General (customer picks)</option>}
            {branches.map((b) => (
              <option key={b.code} value={b.code}>
                {b.name}
              </option>
            ))}
          </select>
        </label>
        <label className="flex items-center gap-1.5 text-sm text-[#3a3a3c]">
          Size
          <select className={field} value={size} onChange={(e) => go({ cm: Number(e.target.value) })}>
            {sizes.map((s) => (
              <option key={s} value={s}>
                {s} × {s} cm
              </option>
            ))}
          </select>
        </label>
        <label className="flex items-center gap-1.5 text-sm text-[#3a3a3c]">
          Stickers
          <input type="number" min={1} max={60} defaultValue={count} onBlur={(e) => go({ n: Number(e.target.value) || perPage })} className={`${field} w-20`} />
        </label>
        <button type="button" onClick={() => window.print()} className="ms-auto rounded-xl bg-[#c4121a] px-4 py-2 text-sm font-semibold text-white hover:bg-[#a50f16]">
          🖨 Print
        </button>
        <p className="w-full truncate text-xs text-[#6e6e73]" dir="ltr">
          {url}
        </p>
      </div>
    </div>
  );
}
