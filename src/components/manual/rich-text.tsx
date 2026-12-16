"use client";

import { createContext, useContext } from "react";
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

/**
 * Inside a guide: "step 7" and a case code such as "1A" (a case whose name starts with it, e.g. "1A - Prior approval")
 * become links that go back to that step / open that case.
 */
export type GuideRefs = { stepIds: string[]; cases: Map<string, string> };
export const GuideRefsContext = createContext<GuideRefs | null>(null);

/** Opens a case (and the cases around it) and scrolls to it, or scrolls to a step; the target flashes. */
export function jumpTo(target: { stepId?: string; caseId?: string }) {
  if (target.caseId) window.dispatchEvent(new CustomEvent("manual-open-case", { detail: target.caseId }));
  setTimeout(() => {
    const el = document.getElementById(target.caseId ? `case-${target.caseId}` : `step-${target.stepId}`);
    if (!el) return;
    el.scrollIntoView({ behavior: "smooth", block: "start" });
    el.classList.add("manual-flash");
    setTimeout(() => el.classList.remove("manual-flash"), 1600);
  }, 60);
}

const REF = /\b([Ss]teps?)\s+(\d{1,2})\b|\b([1-9][A-Z])\b/g;

function Refs({ text }: { text: string }) {
  const refs = useContext(GuideRefsContext);
  if (!refs) return <>{text}</>;
  const out: React.ReactNode[] = [];
  let last = 0;
  for (const m of text.matchAll(REF)) {
    const at = m.index ?? 0;
    const stepId = m[2] ? refs.stepIds[Number(m[2]) - 1] : undefined;
    const caseId = m[3] ? refs.cases.get(m[3]) : undefined;
    if (!stepId && !caseId) continue;
    if (at > last) out.push(text.slice(last, at));
    out.push(
      <button
        key={at}
        type="button"
        onClick={() => jumpTo({ stepId, caseId })}
        title={stepId ? `Go to step ${m[2]}` : `Open case ${m[3]}`}
        className="rounded px-0.5 font-semibold text-[#c4121a] underline decoration-dotted underline-offset-2 hover:bg-[#c4121a]/10 print:no-underline"
      >
        {m[0]}
      </button>,
    );
    last = at + m[0].length;
  }
  if (!out.length) return <>{text}</>;
  if (last < text.length) out.push(text.slice(last));
  return <>{out}</>;
}

const TOKEN = /@\[([^\]|]{1,80})(?:\|([^\]]{1,120}))?\]|(https?:\/\/[^\s<>"']+[^\s<>"'.,;:!?)\]])/g;
const BOLD = /\*\*([^*\n](?:[^*]|\*(?!\*))*?)\*\*/g;

/** Text with **bold** parts (inside them, page links and web addresses still work). */
export function RichText({ text }: { text: string }) {
  const out: React.ReactNode[] = [];
  let last = 0;
  for (const m of text.matchAll(BOLD)) {
    const at = m.index ?? 0;
    if (at > last) out.push(<Links key={`t${at}`} text={text.slice(last, at)} />);
    out.push(
      <strong key={`b${at}`} className="font-bold text-[#1d1d1f]">
        <Links text={m[1]} />
      </strong>,
    );
    last = at + m[0].length;
  }
  if (last < text.length) out.push(<Links key={`t${last}`} text={text.slice(last)} />);
  return <>{out}</>;
}

function Links({ text }: { text: string }) {
  const area = (usePathname() ?? "/").split("/")[1] || "admin";
  const out: React.ReactNode[] = [];
  let last = 0;
  for (const m of text.matchAll(TOKEN)) {
    const at = m.index ?? 0;
    if (at > last) out.push(<Refs key={`r${at}`} text={text.slice(last, at)} />);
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
  if (last < text.length) out.push(<Refs key={`r${last}`} text={text.slice(last)} />);
  return <>{out}</>;
}

/**
 * Bold: wraps the words selected in the box just above in **...** (nothing selected: adds "**bold**" at the end).
 * The button keeps the box's selection (it does not take the focus).
 */
export function BoldButton({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <button
      type="button"
      title="Bold: select words, then click (or write **words**)"
      aria-label="Bold"
      onMouseDown={(e) => e.preventDefault()}
      onClick={(e) => {
        const box = e.currentTarget.closest("[data-rich]")?.parentElement?.querySelector("textarea[data-rich-box]") as HTMLTextAreaElement | null;
        const el = document.activeElement instanceof HTMLTextAreaElement ? document.activeElement : box;
        const a = el && el.value === value ? el.selectionStart : value.length;
        const b = el && el.value === value ? el.selectionEnd : value.length;
        if (a === b) return onChange(`${value}${value && !value.endsWith(" ") ? " " : ""}**bold**`);
        const sel = value.slice(a, b);
        // Already bold: take the ** away.
        const next = /^\*\*[\s\S]*\*\*$/.test(sel) ? sel.slice(2, -2) : `**${sel.trim()}**${/\s$/.test(sel) ? " " : ""}`;
        onChange(value.slice(0, a) + (/^\s/.test(sel) && !next.startsWith(" ") ? " " : "") + next + value.slice(b));
        requestAnimationFrame(() => {
          if (!el) return;
          el.focus();
          el.setSelectionRange(a, a + next.length);
        });
      }}
      className="rounded-md border border-neutral-300 bg-white px-2 py-0.5 text-[13px] font-black text-[#1d1d1f] hover:bg-neutral-50"
    >
      B
    </button>
  );
}

/** Adds a page link to a text in the editor: pick the page, "@[Page name]" is put at the end. With value/onChange: a Bold button too. */
export function LinkPicker({ onPick, value, onChange }: { onPick: (token: string) => void; value?: string; onChange?: (v: string) => void }) {
  return (
    <div data-rich className="flex flex-wrap items-center gap-2 text-[11px] text-[#6e6e73]">
      {value !== undefined && onChange && <BoldButton value={value} onChange={onChange} />}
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
        {value !== undefined && (
          <>
            <code className="rounded bg-neutral-100 px-1">**words**</code> = <b>bold</b>;{" "}
          </>
        )}
        or type <code className="rounded bg-neutral-100 px-1">@[Page name]</code> (other words: <code className="rounded bg-neutral-100 px-1">@[Open WIPs|this page]</code>); web addresses link by themselves.
      </span>
    </div>
  );
}

/** Does the name in @[...] find a page? (the editor warns when not). */
export const findsPage = (name: string) => !!pageFor(name);
