"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { cleanCard, type Card } from "@/lib/card-reader";
import { CardView, openTop, type TopWindow } from "./card-view";

type Tell = { kind: "card"; card: Card } | { kind: "shown"; id: string } | { kind: "closed"; id: string };
/** The Card Reader page's buttons. */
export const OPEN_TOP_EVENT = "card-reader:top";

/**
 * On every page of the portal, on a PC: the card just read with the person's phone pops up, ready to copy. One tab keeps the
 * live line and tells the others; when no portal tab is in front, the browser shows its own notice (when allowed).
 */
export function CardPopup() {
  const [card, setCard] = useState<Card | null>(null);
  const [top, setTop] = useState<TopWindow | null>(null);
  const topRef = useRef<TopWindow | null>(null);
  const tell = useRef<BroadcastChannel | null>(null);
  useEffect(() => {
    topRef.current = top;
  }, [top]);

  useEffect(() => {
    if (!matchMedia("(pointer: fine)").matches || typeof BroadcastChannel === "undefined") return;
    const tabs = new BroadcastChannel("card-reader");
    tell.current = tabs;
    let gone = false;
    let close: (() => void) | null = null;
    let last = "";
    const shownIds = new Set<string>();
    const show = (c: Card) => {
      setCard(c);
      if (document.visibilityState === "visible" || topRef.current) {
        shownIds.add(c.id);
        tabs.postMessage({ kind: "shown", id: c.id } satisfies Tell);
      }
    };
    tabs.onmessage = (e: MessageEvent<Tell>) => {
      const m = e.data;
      if (m.kind === "card") show(m.card);
      else if (m.kind === "shown") shownIds.add(m.id);
      else setCard((c) => (c?.id === m.id ? null : c));
    };
    const keep = async () => {
      const { openLine } = await import("./live");
      if (gone) return;
      const line = await openLine((event, payload) => {
        if (event !== "card") return;
        const c = cleanCard(payload);
        if (!c) return;
        line?.send("got", { id: c.id });
        if (c.id === last) return; // the phone sends it again until it hears back
        last = c.id;
        tabs.postMessage({ kind: "card", card: c } satisfies Tell);
        show(c);
        setTimeout(() => {
          if (gone || shownIds.has(c.id) || typeof Notification === "undefined" || Notification.permission !== "granted") return;
          const n = new Notification("Registration card", { body: [c.vin, c.plate].filter(Boolean).join("   ·   "), tag: "card-reader", requireInteraction: true, icon: "/app-icon-192.png" });
          n.onclick = () => {
            window.focus();
            n.close();
          };
        }, 500);
      });
      if (gone) line?.close();
      else close = () => line?.close();
    };
    // One tab at a time holds the line; when it closes, another takes it.
    const stop = new AbortController();
    if (navigator.locks)
      void navigator.locks
        .request("card-reader", { signal: stop.signal }, () => {
          if (gone) return; // left before its turn came
          void keep().catch(() => undefined);
          return new Promise<void>((free) => {
            stop.signal.addEventListener("abort", () => free());
            window.addEventListener("pagehide", () => free(), { once: true });
          });
        })
        .catch(() => undefined);
    else void keep().catch(() => undefined);
    const onTop = () =>
      void (topRef.current
        ? topRef.current.close()
        : openTop().then((w) => {
            if (!w) return;
            w.addEventListener("pagehide", () => setTop(null));
            setTop(w);
          }, () => undefined));
    window.addEventListener(OPEN_TOP_EVENT, onTop);
    return () => {
      gone = true;
      stop.abort();
      close?.();
      tabs.close();
      window.removeEventListener(OPEN_TOP_EVENT, onTop);
    };
  }, []);

  const dismiss = () => {
    if (card) tell.current?.postMessage({ kind: "closed", id: card.id } satisfies Tell);
    setCard(null);
  };
  useEffect(() => {
    if (!card) return;
    const key = (e: KeyboardEvent) => e.key === "Escape" && dismiss();
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  });

  return (
    <>
      {card && !top && (
        <div className="fixed end-5 bottom-5 z-[70] w-[26rem] max-w-[calc(100vw-2rem)] space-y-3 rounded-3xl bg-white p-5 shadow-2xl ring-2 ring-brand" role="dialog" aria-label="Registration card read with your phone">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-bold text-neutral-900">Registration card</h2>
            <span className="flex gap-2">
              <button type="button" onClick={() => window.dispatchEvent(new Event(OPEN_TOP_EVENT))} className="rounded-full bg-neutral-100 px-3 py-1.5 text-xs font-semibold text-neutral-700 hover:bg-neutral-200" title="A small window that stays above the other programs">
                Keep on top
              </button>
              <button type="button" onClick={dismiss} aria-label="Close" className="flex h-8 w-8 items-center justify-center rounded-full bg-neutral-100 font-bold text-neutral-700 hover:bg-neutral-200">
                ✕
              </button>
            </span>
          </div>
          <CardView key={card.id} card={card} />
        </div>
      )}
      {top &&
        createPortal(
          <div className="p-4">
            {card ? <CardView key={card.id} card={card} picture={false} /> : <p className="text-sm font-semibold text-neutral-500">Card Reader: waiting for a card from your phone…</p>}
          </div>,
          top.document.body,
        )}
    </>
  );
}
