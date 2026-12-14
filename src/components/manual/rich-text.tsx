"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { PAGES } from "@/lib/page-access";

// Links in the Warranty Manual's text: @[Page name] opens that portal page (in the reader's own area, e.g. /advisor/open-wips),
// @[Page name|text to show] shows other words, and a web address (https://...) opens in a new tab.

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

/** The page a name stands for: its label or key, or the label that starts with / contains the words typed. */
function pageFor(name: string) {
  const n = norm(name);
  if (!n) return null;
  return (
    PAGES.find((p) => norm(p.label) === n || norm(p.key) === n) ??
    PAGES.find((p) => norm(p.label).startsWith(n)) ??
    PAGES.find((p) => norm(p.label).includes(n)) ??
    // Loose: every typed word is in the label (a typo in one word still finds "Maintenance Schedule and Oil Specification").
    PAGES.find((p) => {
      const words = n.split(" ").filter((w) => w.length > 2);
      const label = norm(p.label);
      return words.length > 1 && words.filter((w) => label.includes(w)).length >= Math.ceil(words.length * 0.6);
    }) ??
    null
  );
}

/** The page's address in this area (/admin, /audit, /advisor ...). */
function hrefFor(page: (typeof PAGES)[number], area: string): string {
  if (page.key === "quality-control" && area === "qc") return "/qc";
  const own = page.patterns.find((p) => p === `/${area}` || p.startsWith(`/${area}/`));
  if (own) return own.replace(/\$$/, "").replace(/\/\*$/, "");
  const any = page.patterns.find((p) => p.startsWith("*/"));
  if (any) return `/${area}${any.slice(1)}`;
  return page.patterns[0].replace(/\$$/, "");
}

const TOKEN = /@\[([^\]|]{1,80})(?:\|([^\]]{1,120}))?\]|(https?:\/\/[^\s<>"']+[^\s<>"'.,;:!?)\]])/g;

export function RichText({ text }: { text: string }) {
  const area = (usePathname() ?? "/").split("/")[1] || "admin";
  const out: React.ReactNode[] = [];
  let last = 0;
  for (const m of text.matchAll(TOKEN)) {
    const at = m.index ?? 0;
    if (at > last) out.push(text.slice(last, at));
    if (m[3]) {
      out.push(
        <a key={at} href={m[3]} target="_blank" rel="noreferrer" className="font-medium text-[#c4121a] underline underline-offset-2">
          {m[3]}
        </a>,
      );
    } else {
      const page = pageFor(m[1]);
      const shown = (m[2] ?? m[1]).trim();
      out.push(
        page ? (
          <Link key={at} href={hrefFor(page, area)} className="font-semibold text-[#c4121a] underline underline-offset-2">
            {shown}
          </Link>
        ) : (
          <span key={at} className="font-semibold">
            {shown}
          </span>
        ),
      );
    }
    last = at + m[0].length;
  }
  if (last < text.length) out.push(text.slice(last));
  return <>{out}</>;
}

/** Adds a page link to a text in the editor: pick the page, "@[Page name]" is put at the end. */
export function LinkPicker({ onPick }: { onPick: (token: string) => void }) {
  return (
    <div className="flex flex-wrap items-center gap-2 text-[11px] text-[#6e6e73]">
      <select
        value=""
        onChange={(e) => {
          if (e.target.value) onPick(`@[${e.target.value}]`);
        }}
        className="rounded-lg border border-neutral-300 bg-white px-2 py-1 text-[12px] text-[#3a3a3c]"
        aria-label="Link a page"
      >
        <option value="">🔗 Link a page…</option>
        {PAGES.map((p) => (
          <option key={p.key} value={p.label}>
            {p.label}
          </option>
        ))}
      </select>
      <span>
        or type <code className="rounded bg-neutral-100 px-1">@[Page name]</code> (other words: <code className="rounded bg-neutral-100 px-1">@[Open WIPs|this page]</code>); web addresses link by themselves.
      </span>
    </div>
  );
}

/** Does the name in @[...] find a page? (the editor warns when not). */
export const findsPage = (name: string) => !!pageFor(name);
