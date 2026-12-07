// Reads the VIN from a photo of the VIN plate / sticker / windscreen, on the phone (Tesseract.js: free, nothing is sent
// anywhere). The photo is read several ways (turned, enlarged, black-and-white); the VIN's check digit then tells which
// reading is right and puts small misreadings right (lib/vin/vin-repair).
import type { Worker } from "tesseract.js";
import { bestVin, vinCandidates } from "@/lib/vin/vin-repair";

let workerPromise: Promise<Worker> | null = null;
function worker(): Promise<Worker> {
  if (!workerPromise) {
    workerPromise = import("tesseract.js").then(async ({ createWorker }) => {
      const w = await createWorker("eng");
      await w.setParameters({ tessedit_char_whitelist: "ABCDEFGHJKLMNPRSTUVWXYZ0123456789IOQ" });
      return w;
    });
    workerPromise.catch(() => (workerPromise = null));
  }
  return workerPromise;
}

function load(file: Blob): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = URL.createObjectURL(file);
  });
}

type Pass = { rot: 0 | 90 | 270; width: number; thr: number; psm: "6" | "11" };

/** The photo turned, sized, grey with stretched contrast, and (thr > 0) black and white. */
function prepare(img: HTMLImageElement, p: Pass): HTMLCanvasElement {
  const turned = p.rot !== 0;
  const w0 = turned ? img.height : img.width;
  const h0 = turned ? img.width : img.height;
  const scale = p.width / w0;
  const c = document.createElement("canvas");
  c.width = Math.round(w0 * scale);
  c.height = Math.round(h0 * scale);
  const ctx = c.getContext("2d", { willReadFrequently: true })!;
  ctx.translate(c.width / 2, c.height / 2);
  ctx.rotate((p.rot * Math.PI) / 180);
  ctx.drawImage(img, (-img.width * scale) / 2, (-img.height * scale) / 2, img.width * scale, img.height * scale);
  const data = ctx.getImageData(0, 0, c.width, c.height);
  const px = data.data;
  let min = 255;
  let max = 0;
  for (let i = 0; i < px.length; i += 4) {
    const g = 0.299 * px[i] + 0.587 * px[i + 1] + 0.114 * px[i + 2];
    px[i] = g;
    if (g < min) min = g;
    if (g > max) max = g;
  }
  const span = Math.max(1, max - min);
  for (let i = 0; i < px.length; i += 4) {
    let v = ((px[i] - min) / span) * 255;
    if (p.thr) v = v >= p.thr ? 255 : 0;
    px[i] = px[i + 1] = px[i + 2] = v;
  }
  ctx.putImageData(data, 0, 0);
  return c;
}

const textOf = async (w: Worker, img: HTMLImageElement, p: Pass) => {
  await w.setParameters({ tessedit_pageseg_mode: p.psm as never });
  const { data } = await w.recognize(prepare(img, p));
  return data.text.toUpperCase().replace(/[^A-Z0-9\n ]/g, "").replace(/\n+/g, " ");
};

/** How VIN-like a reading is: long runs of letters and digits. */
const vinLike = (t: string) => t.split(/\s+/).reduce((n, word) => n + (word.length >= 10 ? word.length : 0), 0);

export type VinReading = { vin: string | null; sure: boolean; text: string };

/** Reads the VIN in the photo. `onStep` gets the progress (0 to 1). */
export async function readVinPhoto(file: Blob, onStep?: (share: number) => void): Promise<VinReading> {
  const [w, img] = await Promise.all([worker(), load(file)]);
  // Which way up: the turn that reads most VIN-like text.
  let rot: Pass["rot"] = 0;
  let most = -1;
  const readings: string[] = [];
  const turns: Pass["rot"][] = [0, 90, 270];
  for (const [i, r] of turns.entries()) {
    const t = await textOf(w, img, { rot: r, width: 1400, thr: 0, psm: "11" });
    readings.push(t);
    const n = vinLike(t) + (vinCandidates(t).length ? 50 : 0);
    if (n > most) [most, rot] = [n, r];
    onStep?.((i + 1) / 9);
    const found = bestVin(readings);
    if (found?.sure) return { ...found, text: t };
  }
  // That way up, read several ways until the readings agree.
  const passes: Pass[] = [
    { rot, width: 1600, thr: 128, psm: "6" },
    { rot, width: 1600, thr: 0, psm: "6" },
    { rot, width: 2000, thr: 180, psm: "6" },
    { rot, width: 2800, thr: 0, psm: "6" },
    { rot, width: 1600, thr: 128, psm: "11" },
    { rot, width: 2000, thr: 90, psm: "6" },
  ];
  for (const [i, p] of passes.entries()) {
    readings.push(await textOf(w, img, p));
    onStep?.((4 + i) / 9);
    const found = bestVin(readings);
    if (found?.sure) return { ...found, text: readings.join(" | ") };
  }
  const found = bestVin(readings);
  return { vin: found?.vin ?? null, sure: false, text: readings.join(" | ") };
}
