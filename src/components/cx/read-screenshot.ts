// Free, in-browser reading of the complaints system's screenshot (Tesseract.js: English + Arabic, no server, no cost).
// What it finds is only a first fill of the form - the complaints team checks and corrects every field.
import type { Worker } from "tesseract.js";

let workerPromise: Promise<Worker> | null = null;

function worker(): Promise<Worker> {
  if (!workerPromise) {
    workerPromise = import("tesseract.js").then(({ createWorker }) => createWorker(["eng", "ara"]));
    workerPromise.catch(() => (workerPromise = null));
  }
  return workerPromise;
}

/** Larger and grayscale: small screen text reads much better. */
function prepare(src: string): Promise<HTMLCanvasElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const scale = img.width < 1800 ? 2 : 1;
      const canvas = document.createElement("canvas");
      canvas.width = img.width * scale;
      canvas.height = img.height * scale;
      const ctx = canvas.getContext("2d")!;
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      const data = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const px = data.data;
      // Grayscale, then black text on white (Otsu threshold; light text on a dark background is inverted).
      const hist = new Array<number>(256).fill(0);
      for (let i = 0; i < px.length; i += 4) {
        const g = Math.round(0.299 * px[i] + 0.587 * px[i + 1] + 0.114 * px[i + 2]);
        px[i] = g;
        hist[g]++;
      }
      const total = px.length / 4;
      let sumAll = 0;
      for (let t = 0; t < 256; t++) sumAll += t * hist[t];
      let wB = 0;
      let sumB = 0;
      let best = 0;
      let threshold = 128;
      for (let t = 0; t < 256; t++) {
        wB += hist[t];
        if (!wB || wB === total) continue;
        sumB += t * hist[t];
        const mB = sumB / wB;
        const mF = (sumAll - sumB) / (total - wB);
        const between = wB * (total - wB) * (mB - mF) ** 2;
        if (between > best) {
          best = between;
          threshold = t;
        }
      }
      let dark = 0;
      for (let i = 0; i < px.length; i += 4) if (px[i] <= threshold) dark++;
      const invert = dark > total / 2;
      for (let i = 0; i < px.length; i += 4) {
        const black = (px[i] <= threshold) !== invert;
        px[i] = px[i + 1] = px[i + 2] = black ? 0 : 255;
      }
      ctx.putImageData(data, 0, 0);
      resolve(canvas);
    };
    img.onerror = reject;
    img.src = src;
  });
}

export type ReadFields = Partial<{
  caseNo: string;
  ticketNo: string;
  title: string;
  description: string;
  vin: string;
  plate: string;
  model: string;
  modelYear: string;
  branch: string;
  advisor: string;
  validity: string;
}>;

const ARABIC = /[\u0600-\u06FF]/;

const LABEL = /^(model( year)?|branch(es)?|plate id|chassis #?|complaint validity|service advisor|status|priority)\s*[:*]?\s*$/i;

/** The value after a label: on the same line ("Plate ID 2012 RGR" -> "2012 RGR") or, in copied text, on the next line. */
function after(lines: string[], label: RegExp): string | undefined {
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    const m = l.match(label);
    if (m) {
      const v = l.slice((m.index ?? 0) + m[0].length).replace(/^[\s:*#|.\-]+/, "").replace(/\s*[|▼▾]\s*$/i, "").trim();
      if (v) return v;
      const next = lines[i + 1]?.replace(/^[\s:*]+/, "").trim();
      if (next && !LABEL.test(next)) return next;
    }
  }
  return undefined;
}

// The VIN's 9th character is a check digit (ISO 3779; Chinese VINs have it): it shows a misread character.
const TRANSLIT: Record<string, number> = { A: 1, B: 2, C: 3, D: 4, E: 5, F: 6, G: 7, H: 8, J: 1, K: 2, L: 3, M: 4, N: 5, P: 7, R: 9, S: 2, T: 3, U: 4, V: 5, W: 6, X: 7, Y: 8, Z: 9 };
const WEIGHTS = [8, 7, 6, 5, 4, 3, 2, 10, 0, 9, 8, 7, 6, 5, 4, 3, 2];
export function vinCheckOk(v: string): boolean {
  if (!/^[A-HJ-NPR-Z0-9]{17}$/.test(v)) return false;
  let sum = 0;
  for (let i = 0; i < 17; i++) sum += (/\d/.test(v[i]) ? Number(v[i]) : TRANSLIT[v[i]]) * WEIGHTS[i];
  const r = sum % 11;
  return v[8] === (r === 10 ? "X" : String(r));
}
const LOOKALIKE: Record<string, string[]> = { "0": ["D", "8"], "1": ["7"], "2": ["Z"], "3": ["8"], "4": ["A"], "5": ["S", "6"], "6": ["G", "5", "8"], "7": ["1", "T"], "8": ["B", "3", "6", "0"], "9": ["4"], A: ["4"], B: ["8"], D: ["0"], G: ["6", "C"], S: ["5"], T: ["7"], Z: ["2"], C: ["G"], N: ["H", "M"], H: ["N"], M: ["N", "W"], W: ["M", "V"], V: ["W", "Y"], Y: ["V"], E: ["F"], F: ["E"] };

/** A 17-character VIN from what was read: I/O/Q (never in a VIN) become 1/0/0; one misread look-alike is fixed by the check digit. */
function fixVin(raw: string): string | null {
  const s = raw.toUpperCase().replace(/[^A-Z0-9]/g, "").replace(/[IO]/g, (c) => (c === "I" ? "1" : "0")).replace(/Q/g, "0");
  for (let i = 0; i + 17 <= s.length; i++) {
    const v = s.slice(i, i + 17);
    // Positions 13-17 are the serial number: digits on MG (and almost every make).
    if (!/^[A-HJ-NPR-Z0-9]{12}\d{5}$/.test(v.replace(/[DS]/g, (c) => (c === "D" ? "0" : "5")))) continue;
    const serialFixed = v.slice(0, 12) + v.slice(12).replace(/D/g, "0").replace(/S/g, "5");
    if (vinCheckOk(serialFixed)) return serialFixed;
    const fixes: string[] = [];
    for (let p = 0; p < 17; p++)
      for (const alt of LOOKALIKE[serialFixed[p]] ?? []) {
        const t = serialFixed.slice(0, p) + alt + serialFixed.slice(p + 1);
        if (vinCheckOk(t) && !fixes.includes(t)) fixes.push(t);
      }
    if (fixes.length === 1) return fixes[0];
    return serialFixed; // not proven - the team checks it
  }
  return null;
}

/** Reads the fields out of the text of a screenshot, or of text copied from the complaints system (exact). */
export function parseComplaintText(text: string): ReadFields {
  const lines = text.split(/\n+/).map((l) => l.replace(/[ \t\u00a0]+/g, " ").trim()).filter(Boolean);
  const out: ReadFields = {};

  const chassis = after(lines, /(chassis|vin)\s*(#|no\.?)?/i);
  const vin = (chassis && fixVin(chassis)) ?? lines.map((l) => fixVin(l.replace(/\s+/g, ""))).find((v) => v && vinCheckOk(v));
  if (vin) out.vin = vin;
  const plate = after(lines, /plate\s*id/i);
  if (plate) out.plate = plate.replace(/[^\dA-Za-z\u0600-\u06FF ]/g, "").trim();
  const year = after(lines, /model\s*year/i)?.match(/(19|20)\d{2}/);
  if (year) out.modelYear = year[0];
  const model = after(lines, /^model\b(?!\s*year)/i)?.match(/MG\s?[A-Z0-9 ]{1,12}/i)?.[0] ?? lines.map((l) => l.match(/\bmodel\b(?!\s*year)\s*[:*]?\s*(MG\s?[A-Z0-9 ]{1,12})/i)?.[1]).find(Boolean);
  if (model) out.model = model.trim();
  const branch = after(lines, /\bbranch(es)?\b/i);
  if (branch) out.branch = branch.replace(/[\u0600-\u06FF\u200e\u200f].*$/, "").trim();
  const advisor = after(lines, /service\s*advisor/i);
  if (advisor) out.advisor = advisor.replace(/[^A-Za-z\u0600-\u06FF .'-]/g, "").trim();
  const validity = after(lines, /complaint\s*validity/i);
  if (validity) out.validity = /not\s*valid/i.test(validity) ? "Not Valid" : /valid/i.test(validity) ? "Valid" : validity;
  // The header: "#81341 114590966 - <category>".
  const header = lines.find((l) => /#\s?\d{4,7}\s+\d{6,12}/.test(l));
  const h = header?.match(/#\s?(\d{4,7})\s+(\d{6,12})\s*[-–]?\s*(.*)$/);
  if (h) {
    out.ticketNo = h[1];
    out.caseNo = h[2];
    if (h[3]?.trim()) out.title = h[3].trim();
  } else {
    const t = text.match(/#\s?(\d{4,7})\b/);
    if (t) out.ticketNo = t[1];
    const c = text.match(/\b(1\d{8})\b/);
    if (c) out.caseNo = c[1];
  }

  // The description: the longest run of Arabic lines (the whole complaint text, its first line included).
  const blocks: string[][] = [];
  let cur: string[] = [];
  for (const l of lines) {
    const arabicLetters = l.replace(/[^\u0600-\u06FF]/g, "").length;
    if (l !== header && ARABIC.test(l) && arabicLetters >= 6 && arabicLetters >= l.replace(/[^A-Za-z]/g, "").length) cur.push(l);
    else if (cur.length) {
      blocks.push(cur);
      cur = [];
    }
  }
  if (cur.length) blocks.push(cur);
  const best = blocks.sort((a, b) => b.join(" ").length - a.join(" ").length)[0];
  if (best) out.description = best.join("\n");
  return out;
}

/** Reads one screenshot (data URL or object URL). onProgress: 0..1. */
export async function readScreenshot(src: string, onProgress?: (p: number) => void): Promise<string> {
  onProgress?.(0.05);
  const w = await worker();
  onProgress?.(0.3);
  const { data } = await w.recognize(await prepare(src));
  onProgress?.(1);
  return data.text;
}
