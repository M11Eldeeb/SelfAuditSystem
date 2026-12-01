"use client";

import { useEffect, useRef, useState } from "react";
import QRCode from "qrcode";
import type { Card } from "@/lib/card-reader";
import { CardView } from "./card-view";
import { OPEN_TOP_EVENT } from "./card-popup";
import type { Line } from "./live";

/** The phone: photo, reading, and straight to the same person's PC. Nothing is stored. */
export function CardReader() {
  const [card, setCard] = useState<Card | null>(null);
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState<"sending" | "got" | "waiting" | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [qr, setQr] = useState("");
  const [alerts, setAlerts] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const line = useRef<Promise<Line | null> | null>(null);
  const current = useRef("");
  const heard = useRef(false);

  useEffect(() => {
    // The phone gets the reader and its line ready; the PC shows a code to open this page on the phone.
    if (matchMedia("(pointer: coarse)").matches) {
      void import("./read-card").then((m) => m.warmReader());
      void connect().catch(() => undefined);
    }
    QRCode.toDataURL(location.href.split("#")[0], { margin: 1, width: 280 }).then(setQr, () => undefined);
    const id = setTimeout(() => setAlerts(typeof Notification === "undefined" ? null : Notification.permission), 0);
    return () => {
      clearTimeout(id);
      void line.current?.then((l) => l?.close());
      line.current = null;
    };
  }, []);

  function connect() {
    line.current ??= import("./live").then((m) =>
      m.openLine((event, payload) => {
        if (event !== "got" || payload.id !== current.current) return;
        heard.current = true;
        setSent("got");
      }),
    );
    line.current.catch(() => (line.current = null));
    return line.current;
  }

  // Sent again every 1.5 seconds until the PC says it has it (the PC may be opened a little later).
  useEffect(() => {
    if (!card) return;
    let stop = false;
    heard.current = false;
    const start = Date.now();
    const go = async () => {
      const l = await connect().catch(() => null);
      if (stop || heard.current) return;
      l?.send("card", { ...card });
      if (Date.now() - start > 5000) setSent((s) => (s === "got" ? s : "waiting"));
    };
    void go();
    const id = setInterval(() => {
      if (heard.current || Date.now() - start > 5 * 60_000) clearInterval(id);
      else void go();
    }, 1500);
    return () => {
      stop = true;
      clearInterval(id);
    };
  }, [card]);

  async function take(file: File | undefined) {
    if (!file || busy) return;
    setNote(null);
    setSent(null);
    setBusy(true);
    try {
      const { readCard } = await import("./read-card");
      const c = await readCard(file);
      if (!c.vin && !c.plate) {
        setNote("The VIN was not found. Take it again: the card flat, filling the picture, in good light without a reflection. · لم يتم العثور على رقم الهيكل، أعد التصوير.");
        return;
      }
      current.current = c.id;
      setSent("sending");
      setCard(c);
    } catch {
      setNote("The photo could not be read - try again. · تعذرت القراءة، حاول مرة أخرى.");
    } finally {
      setBusy(false);
      if (input.current) input.current.value = "";
    }
  }

  const status =
    sent === "got"
      ? { cls: "bg-emerald-50 text-emerald-800", text: "On your PC now ✓ · ظهرت على جهازك" }
      : sent === "waiting"
        ? { cls: "bg-amber-50 text-amber-900", text: "Waiting for your PC: open the portal there with this same account. · افتح البوابة على جهازك بنفس الحساب." }
        : sent === "sending"
          ? { cls: "bg-neutral-100 text-neutral-700", text: "Sending to your PC… · جارٍ الإرسال" }
          : null;

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <section className="flex flex-wrap items-center gap-5 rounded-2xl bg-white p-4 shadow-sm ring-1 ring-neutral-200/70 sm:p-5">
        <div className="min-w-0 flex-1 space-y-3">
          <h1 className="text-xl font-bold text-neutral-900">
            Card Reader <span className="ms-1 font-normal text-neutral-500">قارئ الاستمارة</span>
          </h1>
          <p className="text-neutral-600">Photograph the registration card with your phone. The VIN and plate pop up on your PC, on whatever portal page you are, ready to copy.</p>
          <p dir="rtl" className="text-neutral-600">
            صوّر الاستمارة بجوالك، ويظهر رقم الهيكل واللوحة على جهازك في أي صفحة من البوابة، جاهزين للنسخ.
          </p>
          <div className="flex flex-wrap gap-2">
            <button type="button" disabled={busy} onClick={() => input.current?.click()} className="w-full rounded-xl bg-brand px-5 py-4 text-lg font-bold text-white shadow-sm disabled:opacity-60 sm:w-auto">
              {busy ? "Reading the card… · جارٍ القراءة" : "📷 Read a card · تصوير الاستمارة"}
            </button>
            <button type="button" onClick={() => window.dispatchEvent(new Event(OPEN_TOP_EVENT))} className="hidden rounded-xl bg-neutral-900 px-5 py-4 text-base font-bold text-white [@media(pointer:fine)]:block">
              Small window on top
            </button>
            {alerts === "default" && (
              <button type="button" onClick={async () => setAlerts(await Notification.requestPermission())} className="hidden rounded-xl bg-neutral-100 px-5 py-4 text-base font-bold text-neutral-800 [@media(pointer:fine)]:block">
                Turn on alerts
              </button>
            )}
          </div>
          <input ref={input} type="file" accept="image/*" capture="environment" className="hidden" aria-label="Photo of the registration card" onChange={(e) => void take(e.target.files?.[0])} />
          {note && <p className="rounded-xl bg-amber-50 px-3 py-2 text-sm font-semibold text-amber-900">{note}</p>}
          {status && <p className={`rounded-xl px-3 py-2 text-sm font-semibold ${status.cls}`}>{status.text}</p>}
        </div>
        {qr && (
          <div className="hidden text-center text-xs text-neutral-500 [@media(pointer:fine)]:block">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={qr} alt="QR code to open this page on your phone" className="h-36 w-36" />
            Open on your phone
            <br />
            (sign in with your account)
          </div>
        )}
      </section>
      {card && (
        <section className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-neutral-200/70">
          <CardView key={card.id} card={card} />
        </section>
      )}
      <p className="text-center text-xs text-neutral-500">Read by the phone itself and sent straight to your PC. Nothing is stored.</p>
    </div>
  );
}
