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
      for (let i = 0; i < px.length; i += 4) px[i] = px[i + 1] = px[i + 2] = 0.299 * px[i] + 0.587 * px[i + 1] + 0.114 * px[i + 2];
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

const ARABIC = /[؀-ۿ]/;

/** The value after a label on the same line ("Plate ID 2012 RGR" -> "2012 RGR"). */
function after(lines: string[], label: RegExp): string | undefined {
  for (const l of lines) {
    const m = l.match(label);
    if (m) {
      const v = l.slice((m.index ?? 0) + m[0].length).replace(/^[\s:*#|.\-]+/, "").replace(/\s*[|▼▾v]\s*$/i, "").trim();
      if (v) return v;
    }
  }
  return undefined;
}

/** Reads the fields out of the text of one or more screenshots. */
export function parseComplaintText(text: string): ReadFields {
  const lines = text.split(/\n+/).map((l) => l.replace(/\s+/g, " ").trim()).filter(Boolean);
  const all = lines.join(" ");
  const out: ReadFields = {};

  const vin = all.toUpperCase().replace(/[^A-Z0-9 ]/g, " ").match(/\b(?:LSJ|LSG|SDP|LVV|LS5)[A-HJ-NPR-Z0-9]{14}\b/) ?? all.toUpperCase().replace(/\s+/g, "").match(/[A-HJ-NPR-Z0-9]{17}/);
  if (vin) out.vin = vin[0];
  const plate = after(lines, /plate\s*id/i);
  if (plate) out.plate = plate.replace(/[^\dA-Za-z؀-ۿ ]/g, "").trim();
  const year = after(lines, /model\s*year/i)?.match(/(19|20)\d{2}/);
  if (year) out.modelYear = year[0];
  const model = lines.map((l) => l.match(/\bmodel\b(?!\s*year)\s*[:*]?\s*(MG\s?[A-Z0-9 ]{1,12})/i)?.[1]).find(Boolean);
  if (model) out.model = model.trim();
  const branch = after(lines, /\bbranch(es)?\b/i);
  if (branch) out.branch = branch;
  const advisor = after(lines, /service\s*advisor/i);
  if (advisor) out.advisor = advisor.replace(/[^A-Za-z؀-ۿ .'-]/g, "").trim();
  const validity = after(lines, /complaint\s*validity/i);
  if (validity) out.validity = /not/i.test(validity) ? "Not Valid" : /valid/i.test(validity) ? "Valid" : validity;
  const ticket = all.match(/#\s?(\d{4,7})\b/);
  if (ticket) out.ticketNo = ticket[1];
  const caseNo = all.match(/\b(1\d{8})\b/);
  if (caseNo) out.caseNo = caseNo[1];

  // The description: the Arabic lines of the complaint text (the longest Arabic block).
  const blocks: string[][] = [];
  let cur: string[] = [];
  for (const l of lines) {
    if (ARABIC.test(l) && l.replace(/[^؀-ۿ]/g, "").length >= 6) cur.push(l);
    else if (cur.length) {
      blocks.push(cur);
      cur = [];
    }
  }
  if (cur.length) blocks.push(cur);
  const best = blocks.sort((a, b) => b.join(" ").length - a.join(" ").length)[0];
  if (best) {
    // A short first Arabic line above the text is usually the category ("خلافات تعاقدية ...").
    if (best.length > 2 && best[0].length < 70) {
      out.title = best[0];
      out.description = best.slice(1).join("\n");
    } else out.description = best.join("\n");
  }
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
