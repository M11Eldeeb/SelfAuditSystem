// Reads the VIN and the plate from a photo of the vehicle registration card (استمارة), free and on the phone
// (Tesseract.js - no server, no API cost). The reading is a suggestion: the customer sees it in editable boxes.
import type { Worker } from "tesseract.js";

type Turn = 0 | 90 | 180 | 270;

let workerPromise: Promise<Worker> | null = null;
async function worker(): Promise<Worker> {
  if (!workerPromise) {
    workerPromise = import("tesseract.js").then(async ({ createWorker }) => {
      const w = await createWorker("eng");
      await w.setParameters({ tessedit_char_whitelist: "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789 " });
      return w;
    });
    workerPromise.catch(() => (workerPromise = null));
  }
  return workerPromise;
}

/**
 * The photo turned `deg` degrees and made easy to read: the bright card is cut out of a dark background (an Absher
 * screenshot, a card on a table), enlarged to about 1600 px wide, in grey with the contrast stretched.
 */
export function prepareCard(img: HTMLImageElement, deg: Turn): HTMLCanvasElement {
  const scale = Math.min(1, 1800 / Math.max(img.width, img.height));
  const w = Math.round(img.width * scale);
  const h = Math.round(img.height * scale);
  const turned = document.createElement("canvas");
  turned.width = deg % 180 === 0 ? w : h;
  turned.height = deg % 180 === 0 ? h : w;
  const tctx = turned.getContext("2d", { willReadFrequently: true })!;
  tctx.translate(turned.width / 2, turned.height / 2);
  tctx.rotate((deg * Math.PI) / 180);
  tctx.drawImage(img, -w / 2, -h / 2, w, h);
  tctx.setTransform(1, 0, 0, 1, 0, 0);

  // The card: rows and columns where many pixels are bright.
  const W = turned.width;
  const H = turned.height;
  const src = tctx.getImageData(0, 0, W, H).data;
  const grey = (x: number, y: number) => {
    const i = (y * W + x) * 4;
    return 0.299 * src[i] + 0.587 * src[i + 1] + 0.114 * src[i + 2];
  };
  const rows: number[] = [];
  for (let y = 0; y < H; y++) {
    let n = 0;
    for (let x = 0; x < W; x += 4) if (grey(x, y) > 170) n++;
    if (n > W / 4 / 2) rows.push(y);
  }
  const cols: number[] = [];
  for (let x = 0; x < W; x++) {
    let n = 0;
    for (let y = 0; y < H; y += 4) if (grey(x, y) > 170) n++;
    if (n > H / 4 / 4) cols.push(x);
  }
  let box = { x: 0, y: 0, w: W, h: H };
  if (rows.length && cols.length) {
    const b = { x: cols[0], y: rows[0], w: cols[cols.length - 1] - cols[0] + 1, h: rows[rows.length - 1] - rows[0] + 1 };
    const share = (b.w * b.h) / (W * H);
    if (share > 0.12 && share < 0.9) box = b;
  }
  const up = Math.min(2.5, Math.max(1, 1600 / box.w));
  const c = document.createElement("canvas");
  c.width = Math.round(box.w * up);
  c.height = Math.round(box.h * up);
  const ctx = c.getContext("2d")!;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(turned, box.x, box.y, box.w, box.h, 0, 0, c.width, c.height);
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
  for (let i = 0; i < px.length; i += 4) px[i] = px[i + 1] = px[i + 2] = ((px[i] - min) / span) * 255;
  ctx.putImageData(data, 0, 0);
  return c;
}

const VALUE: Record<string, number> = { A: 1, B: 2, C: 3, D: 4, E: 5, F: 6, G: 7, H: 8, J: 1, K: 2, L: 3, M: 4, N: 5, P: 7, R: 9, S: 2, T: 3, U: 4, V: 5, W: 6, X: 7, Y: 8, Z: 9 };
const WEIGHT = [8, 7, 6, 5, 4, 3, 2, 10, 0, 9, 8, 7, 6, 5, 4, 3, 2];
/** The VIN's own check digit (position 9) is right. */
export function vinCheckOk(v: string): boolean {
  if (!/^[A-HJ-NPR-Z0-9]{17}$/.test(v)) return false;
  const sum = [...v].reduce((n, ch, i) => n + (/\d/.test(ch) ? Number(ch) : (VALUE[ch] ?? 0)) * WEIGHT[i], 0) % 11;
  return (sum === 10 ? "X" : String(sum)) === v[8];
}

// Letters and digits the reader takes for each other.
const TO_DIGIT: Record<string, string> = { O: "0", Q: "0", D: "0", U: "0", C: "0", I: "1", L: "1", T: "1", J: "1", Z: "2", E: "3", A: "4", S: "5", G: "6", B: "8", P: "9", R: "8", Y: "7", F: "7", H: "4" };
const TO_LETTER: Record<string, string> = { "0": "D", "1": "L", "2": "Z", "3": "B", "4": "A", "5": "S", "6": "G", "7": "T", "8": "B", "9": "G" };
const ALIKE: Record<string, string> = { "0": "DUC", "1": "LJT7", "2": "Z", "3": "8B", "4": "A", "5": "S6", "6": "G58", "7": "T1", "8": "B36", "9": "G", A: "4", B: "83", C: "G06", D: "0", E: "F", F: "EP", G: "6C", H: "N", J: "1U", K: "X", L: "1", M: "WN", N: "MHW", P: "FR", R: "PK", S: "5", T: "71Y", U: "V0J", V: "UY", W: "VM", X: "K", Y: "VT", Z: "27" };

// How the VINs of our cars begin (33 beginnings cover 99.7% of the 26,563 vehicles in the portal), and what stands where:
// the model year's letter, the plant's letter, then 6 digits.
const BEGINNINGS = "LSJA36E3 LSJA24W9 LSJW84W9 LSJA36E9 LSJW74U3 LSJW74C9 LSJW74U6 LSJA36U9 LSJW54U9 LSJA24U3 LSJWJ4W9 LSFAM11A LSJA24U6 LSJA36U3 LSJA36U6 LSJWJ4U6 LSJA24U9 LSJWP4U6 LSJWP4U3 LSJW94U9 LSJA24W6 LSJWJ4U3 LSJWC4W9 LSJW94U3 LSJW94U6 LSJW54U3 LSJWC4W6 LSFAM11J LSJA16E3 LSFAM11H LSJW74C6 LSJWS4U3 LSJA24W3".split(" ");
const YEARS = "JKLMNPRSTVWXY";
const PLANTS = "ZNGSA";

type Votes = Map<string, number>[];
/** One look's characters counted at their places: the same ones fully, what they are often taken for a little. */
function count(votes: Votes, run: string, from: number, n: number) {
  for (let k = 0; k < run.length && from + k < 17; k++) {
    const c = run[k];
    const at = votes[from + k];
    at.set(c, (at.get(c) ?? 0) + n);
    for (const x of (ALIKE[c] ?? "") + (TO_DIGIT[c] ?? "")) at.set(x, (at.get(x) ?? 0) + n * 0.3);
  }
}
/** How much a run of 17 looks like a VIN of ours (0 - 17). */
function like(run: string): number {
  let n = 0;
  if (/[L1I]/.test(run[0])) n += 2;
  if (/[S58]/.test(run[1])) n += 2;
  if (/[JFU1I]/.test(run[2])) n += 1;
  for (let i = 11; i < 17; i++) n += /\d/.test(run[i]) ? 1.5 : TO_DIGIT[run[i]] ? 0.5 : -2;
  if (YEARS.includes(run[9])) n += 1;
  if (PLANTS.includes(run[10])) n += 1;
  return n;
}

const compact = (t: string) => t.toUpperCase().replace(/[^A-Z0-9]/g, "");

/** The readings of one VIN, from several looks at it: the most likely VIN, and whether its check digit agrees with what was read. */
export function decideVin(readings: { text: string; weight: number }[]): { vin: string; sure: boolean } | null {
  const votes: Votes = Array.from({ length: 17 }, () => new Map());
  const whole = new Map<string, number>(); // complete readings whose own check digit is right
  let total = 0;
  let looks = 0;
  for (const r of readings) {
    const t = compact(r.text);
    let best = { at: -1, n: 9 };
    for (let i = 0; i + 17 <= t.length; i++) {
      const n = like(t.slice(i, i + 17)) - Math.abs(t.length - 17) * 0.1;
      if (n > best.n) best = { at: i, n };
    }
    if (best.at >= 0) {
      const run = t.slice(best.at, best.at + 17);
      const n = r.weight * (best.n / 10) * (t.length === 17 ? 1.3 : 1);
      count(votes, run, 0, n);
      total += n;
      if (r.weight >= 1) looks++;
      if (vinCheckOk(run) && r.weight !== 0.8) whole.set(run, (whole.get(run) ?? 0) + 1);
      continue;
    }
    // A reading that lost characters: its beginning from LS.., its end backwards from the 6 digits.
    const a = t.search(/[L1I][S58][JFU1I][AW]/);
    const end = t.match(/[A-Z0-9]{0,5}\d{6}(?=[A-Z]{0,2}$)/);
    if (a >= 0 && t.length - a >= 8) count(votes, t.slice(a, a + 11), 0, r.weight * 0.4);
    if (a >= 0 && end) count(votes, end[0], 17 - end[0].length, r.weight * 0.4);
    if (a >= 0 || (end && t.length >= 13)) total += r.weight * 0.2;
  }
  if (total < 0.4) return null;
  const at = (i: number, c: string) => votes[i].get(c) ?? 0;
  const ranked = (i: number, allowed: string) => [...allowed].map((c) => ({ c, n: at(i, c) })).sort((x, y) => y.n - x.n);
  const heads = BEGINNINGS.map((b, k) => ({ b, n: [...b].reduce((x, c, i) => x + at(i, c), 0) - k * 0.002 })).sort((x, y) => y.n - x.n);
  const year = ranked(9, YEARS);
  const plant = ranked(10, PLANTS);
  const serial = Array.from({ length: 6 }, (_, k) => ranked(11 + k, "0123456789"));
  // The check digit read, with how clearly.
  const checks = ranked(8, "0123456789X");
  const build = (h: string, y: string, p: string, d: string[]) => {
    const body = h + "0" + y + p + d.join("");
    const sum = [...body].reduce((n, ch, i) => n + (/\d/.test(ch) ? Number(ch) : (VALUE[ch] ?? 0)) * WEIGHT[i], 0) % 11;
    const check = sum === 10 ? "X" : String(sum);
    return { vin: h + check + body.slice(9), check };
  };
  type Cand = { vin: string; n: number };
  const cands: Cand[] = [];
  const base = (h: { b: string; n: number }, y = 0, p = 0, d: number[] = [0, 0, 0, 0, 0, 0]) => {
    if (!year[y] || !plant[p]) return;
    const x = build(h.b, year[y].c, plant[p].c, d.map((k, i) => serial[i][k].c));
    cands.push({ vin: x.vin, n: h.n + year[y].n + plant[p].n + d.reduce((m, k, i) => m + serial[i][k].n, 0) + at(8, x.check) * 1.5 });
  };
  for (const h of heads.slice(0, 6)) {
    for (const [y, p] of [[0, 0], [1, 0], [0, 1]]) base(h, y, p);
    for (let i = 0; i < 6; i++)
      for (const k of [1, 2]) {
        const d = [0, 0, 0, 0, 0, 0];
        d[i] = k;
        base(h, 0, 0, d);
      }
  }
  cands.sort((x, y) => y.n - x.n);
  const top = cands[0];
  // A car of another beginning: read whole, with its own check digit right, at least twice.
  const other = [...whole.entries()].filter(([v]) => !BEGINNINGS.includes(v.slice(0, 8)) && /^L[A-Z0-9]{2}/.test(v)).sort((x, y) => y[1] - x[1])[0];
  if (other && other[1] >= 2) return { vin: other[0], sure: true };
  if (!top) return null;
  const agree = top.vin[8] === checks[0].c && checks[0].n > 0;
  const full = [...top.vin].reduce((n, c, i) => n + at(i, c), 0) / (total * 17 || 1);
  const second = cands.find((c) => c.vin !== top.vin);
  return { vin: top.vin, sure: (whole.get(top.vin) ?? 0) >= 2 ? full > 0.6 : looks >= 2 && agree && full > 0.75 && (!second || top.n - second.n > total * 0.4) };
}

const PLATE_LETTERS = "ABDEGHJKLNRSTUVXZ";
/** "4200XZR" read with some letters and digits taken for each other -> "4200 X Z R": up to 4 digits, then 3 letters. */
function plateOf(raw: string): { plate: string; score: number } | null {
  const s = raw.toUpperCase().replace(/[^A-Z0-9]/g, "");
  let best: { plate: string; score: number } | null = null;
  for (let len = Math.min(7, s.length); len >= 4; len--)
    for (let i = 0; i + len <= s.length; i++) {
      const p = s.slice(i, i + len);
      let cost = 0;
      if (len !== 7 && s.length >= 7) continue;
      const digits = [...p.slice(0, -3)].map((c) => (/\d/.test(c) ? c : ((cost += 1), TO_DIGIT[c] ?? "?"))).join("");
      const letters = [...p.slice(-3)].map((c) => (PLATE_LETTERS.includes(c) ? c : ((cost += 1), /\d/.test(c) ? TO_LETTER[c] : c === "W" ? "X" : c === "M" ? "N" : c === "Y" ? "V" : c === "O" || c === "Q" || c === "C" ? "D" : c === "P" || c === "F" ? "R" : c === "I" ? "L" : "?"))).join("");
      if (digits.includes("?") || letters.includes("?")) continue;
      const score = digits.length * 3 - cost * 1.6 - (s.length - len) * 0.6;
      if (!best || score > best.score) best = { plate: `${digits} ${letters.split("").join(" ")}`, score };
    }
  return best;
}

export function decidePlate(readings: { text: string; weight: number }[]): { plate: string; sure: boolean } | null {
  const votes = new Map<string, { n: number; looks: number }>();
  for (const r of readings) {
    const p = plateOf(r.text);
    if (!p || p.score < 5) continue;
    const v = votes.get(p.plate) ?? { n: 0, looks: 0 };
    votes.set(p.plate, { n: v.n + p.score * r.weight, looks: v.looks + 1 });
  }
  const best = [...votes.entries()].sort((a, b) => b[1].n - a[1].n);
  if (!best.length) return null;
  return { plate: best[0][0], sure: best[0][1].looks >= 2 && (!best[1] || best[0][1].n > best[1][1].n * 1.5) };
}

type Box = { x0: number; y0: number; x1: number; y1: number };
type Word = { text: string; bbox: Box };
type Read = { text: string; confidence: number; words: Word[]; symbols: { text: string; bbox: Box }[]; lines: { words: Word[]; baseline: Box }[] };

async function look(canvas: HTMLCanvasElement, mode: "3" | "7" | "8" | "10" | "11", chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789 "): Promise<Read> {
  const w = await worker();
  await w.setParameters({ tessedit_char_whitelist: chars, tessedit_pageseg_mode: mode as never });
  return (await w.recognize(canvas)).data as unknown as Read;
}

/** Where the VIN is on the card: its middle, its width (17 characters) and how much the line leans. */
type Place = { x: number; y: number; w: number; angle: number };
function findVin(read: Read): Place | null {
  let best: { place: Place; score: number } | null = null;
  for (const line of read.lines ?? []) {
    const ws = line.words.filter((w) => w.text.replace(/[^A-Za-z0-9]/g, "").length > 0);
    for (let i = 0; i < ws.length; i++)
      for (let j = i; j < Math.min(ws.length, i + 4); j++) {
        const part = ws.slice(i, j + 1);
        const t = part.map((w) => w.text).join("").toUpperCase().replace(/[^A-Z0-9]/g, "");
        if (t.length < 9 || t.length > 20 || /REGIST|MINIST|KINGDOM|ARABIA|VEHICL|INTERIOR|SAUDI/.test(t)) continue;
        const digits = (t.match(/\d/g) ?? []).length;
        if (digits < 4 || t.length - digits < 2) continue;
        const start = /^.{0,2}[L1I][S58][JU1I]/.test(t) ? 6 : /[S58][JU][WAEZ]|LS[JUWAI]/.test(t) ? 4 : 0;
        const score = start + 4 - Math.abs(17 - t.length) * 0.8 + Math.min(digits, 10) * 0.2;
        const x0 = Math.min(...part.map((w) => w.bbox.x0));
        const x1 = Math.max(...part.map((w) => w.bbox.x1));
        const y0 = Math.min(...part.map((w) => w.bbox.y0));
        const y1 = Math.max(...part.map((w) => w.bbox.y1));
        const ratio = (x1 - x0) / Math.max(1, y1 - y0);
        if (ratio < 4) continue;
        const b = line.baseline;
        const angle = b && b.x1 > b.x0 ? Math.atan2(b.y1 - b.y0, b.x1 - b.x0) : 0;
        const w = ((x1 - x0) / t.length) * 17;
        // A reading that misses some characters: they are at its start or end; the band below is wide enough for both.
        if (!best || score > best.score) best = { place: { x: (x0 + x1) / 2, y: (y0 + y1) / 2, w, angle: Math.abs(angle) < 0.3 ? angle : 0 }, score };
      }
  }
  return best && best.score >= 3 ? best.place : null;
}

/** A band of the card, turned level: `x0..x1`, `y0..y1` from the place's middle in units of its width. */
function band(card: HTMLCanvasElement, p: Place, x0: number, x1: number, y0: number, y1: number, height: number): { canvas: HTMLCanvasElement; scale: number } {
  const scale = Math.min(6, height / ((y1 - y0) * p.w));
  const c = document.createElement("canvas");
  const pad = 14;
  c.width = Math.max(20, Math.round((x1 - x0) * p.w * scale) + pad * 2);
  c.height = Math.max(20, Math.round((y1 - y0) * p.w * scale) + pad * 2);
  const ctx = c.getContext("2d", { willReadFrequently: true })!;
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.imageSmoothingQuality = "high";
  ctx.translate(pad - x0 * p.w * scale, pad - y0 * p.w * scale);
  ctx.scale(scale, scale);
  ctx.rotate(-p.angle);
  ctx.drawImage(card, -p.x, -p.y);
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  return { canvas: c, scale };
}

/** Dark writing on an uneven background (a light reflection, the card's pattern) as black on white. */
function blackOnWhite(src: HTMLCanvasElement, window: number, drop: number): HTMLCanvasElement {
  const W = src.width;
  const H = src.height;
  const d = src.getContext("2d", { willReadFrequently: true })!.getImageData(0, 0, W, H);
  const g = new Float64Array((W + 1) * (H + 1));
  for (let y = 0; y < H; y++) {
    let row = 0;
    for (let x = 0; x < W; x++) {
      row += d.data[(y * W + x) * 4];
      g[(y + 1) * (W + 1) + x + 1] = g[y * (W + 1) + x + 1] + row;
    }
  }
  const out = new ImageData(W, H);
  const r = Math.max(4, Math.round(window / 2));
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const x0 = Math.max(0, x - r);
      const x1 = Math.min(W, x + r + 1);
      const y0 = Math.max(0, y - r);
      const y1 = Math.min(H, y + r + 1);
      const mean = (g[y1 * (W + 1) + x1] - g[y0 * (W + 1) + x1] - g[y1 * (W + 1) + x0] + g[y0 * (W + 1) + x0]) / ((x1 - x0) * (y1 - y0));
      const v = d.data[(y * W + x) * 4];
      // soft edge: the reader likes grey edges better than stairs
      const k = Math.max(0, Math.min(255, 255 - (mean - drop - v) * 9));
      const i = (y * W + x) * 4;
      out.data[i] = out.data[i + 1] = out.data[i + 2] = k;
      out.data[i + 3] = 255;
    }
  const c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  c.getContext("2d")!.putImageData(out, 0, 0);
  return c;
}

/** Starts the reader, so the first card is quick. */
export function warmRegistration() {
  void worker().catch(() => undefined);
}

const CAPITALS = "ABCDEFGHJKLMNPRSTUVWXYZ0123456789";

/** The VIN, looked at closely several times, and where it is exactly. */
async function readVin(card: HTMLCanvasElement, first: Place, fromPage: string): Promise<{ vin: { vin: string; sure: boolean } | null; place: Place }> {
  const readings: { text: string; weight: number }[] = [];
  for (const line of fromPage.split(/\n+/)) readings.push({ text: line, weight: 0.5 });
  let place = first;
  for (const [pass, x, h] of [
    [0, 0.95, 64],
    [1, 0.56, 52],
    [2, 0.58, 80],
    [3, 0.72, 46],
    [4, 0.8, 70],
  ] as const) {
    // The last two looks: the place as first found, in case the closer one went wrong.
    const { canvas, scale } = band(card, pass > 2 ? first : place, -x, x, -0.062, 0.062, h);
    const r = await look(pass === 2 || pass === 4 ? blackOnWhite(canvas, h * 1.3, 10) : canvas, "7", CAPITALS);
    readings.push({ text: r.text, weight: 1 });
    for (const w of r.words ?? []) readings.push({ text: w.text, weight: 0.8 });
    if (pass === 0) {
      // Where the 17 characters are exactly: from them, the plate's place and a tighter second look.
      const sy = (r.symbols ?? []).filter((s) => /[A-Z0-9]/i.test(s.text));
      const t = sy.map((s) => s.text.toUpperCase()).join("");
      let at = -1;
      let most = 9;
      for (let i = 0; i + 17 <= t.length; i++) {
        const n = like(t.slice(i, i + 17));
        if (n > most) {
          most = n;
          at = i;
        }
      }
      if (at >= 0 && most > 12.5) {
        const a = sy[at].bbox;
        const b = sy[at + 16].bbox;
        const mid = (a.x0 + b.x1) / 2;
        const midY = (a.y0 + a.y1 + b.y0 + b.y1) / 4;
        const slope = Math.atan2((b.y0 + b.y1 - a.y0 - a.y1) / 2, b.x1 - a.x0);
        const dx = (mid - 14) / scale - x * place.w;
        const dy = (midY - 14) / scale - 0.062 * place.w;
        const cos = Math.cos(place.angle);
        const sin = Math.sin(place.angle);
        place = { x: place.x + dx * cos - dy * sin, y: place.y + dx * sin + dy * cos, w: (b.x1 - a.x0) / scale, angle: place.angle + (Math.abs(slope) < 0.15 ? slope : 0) };
      }
    }
    const now = decideVin(readings);
    if (now?.sure && pass >= 1) return { vin: now, place };
  }
  return { vin: decideVin(readings), place };
}

type Blob = Box & { n: number };
/** The separate black shapes of a black-on-white picture. */
function shapes(c: HTMLCanvasElement): Blob[] {
  const W = c.width;
  const H = c.height;
  const px = c.getContext("2d", { willReadFrequently: true })!.getImageData(0, 0, W, H).data;
  const seen = new Uint8Array(W * H);
  const out: Blob[] = [];
  const stack: number[] = [];
  for (let k = 0; k < W * H; k++) {
    if (seen[k] || px[k * 4] > 128) continue;
    const b: Blob = { x0: W, y0: H, x1: 0, y1: 0, n: 0 };
    seen[k] = 1;
    stack.push(k);
    while (stack.length) {
      const q = stack.pop()!;
      const x = q % W;
      const y = (q - x) / W;
      b.n++;
      b.x0 = Math.min(b.x0, x);
      b.x1 = Math.max(b.x1, x);
      b.y0 = Math.min(b.y0, y);
      b.y1 = Math.max(b.y1, y);
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++) {
          const nx = x + dx;
          const ny = y + dy;
          if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
          const t = ny * W + nx;
          if (!seen[t] && px[t * 4] <= 128) {
            seen[t] = 1;
            stack.push(t);
          }
        }
    }
    out.push(b);
  }
  return out;
}

/** Rows of 7 shapes of one height - the plate's 4 digits and 3 letters - in the part of the card under the VIN. */
function plateRows(black: HTMLCanvasElement, unit: number): Blob[][] {
  const all = shapes(black).filter((b) => {
    const h = b.y1 - b.y0 + 1;
    const w = b.x1 - b.x0 + 1;
    return h >= unit * 0.034 && h <= unit * 0.085 && w <= unit * 0.085 && w >= 2 && b.n >= unit * unit * 0.0002;
  });
  const rows: Blob[][] = [];
  for (const a of all) {
    const h = a.y1 - a.y0;
    const row = all
      .filter((b) => Math.abs(b.y1 - b.y0 - h) <= Math.max(2, h * 0.28) && Math.abs((b.y0 + b.y1) / 2 - (a.y0 + a.y1) / 2) <= h * 0.4)
      .sort((x, y) => x.x0 - y.x0);
    if (row.length < 7) continue;
    for (let i = 0; i + 7 <= row.length; i++) {
      const r = row.slice(i, i + 7);
      const gaps = r.slice(1).map((b, k) => b.x0 - r[k].x1);
      // The digits stand close together, the letters further apart.
      const inDigits = Math.max(gaps[0], gaps[1], gaps[2]);
      if (inDigits > h * 0.7 || Math.min(...gaps) < -h * 0.2 || gaps[3] < inDigits * 1.1 || Math.max(gaps[4], gaps[5]) > h * 2.6 || gaps[3] > h * 2.6) continue;
      if (!rows.some((x) => x[0] === r[0] && x[6] === r[6])) rows.push(r);
    }
  }
  return rows.slice(0, 4);
}

/** Some of the row's shapes set side by side with even gaps, as one clear word. */
function sideBySide(src: HTMLCanvasElement, row: Blob[], height: number): HTMLCanvasElement {
  const top = Math.min(...row.map((b) => b.y0));
  const bottom = Math.max(...row.map((b) => b.y1));
  const k = height / (bottom - top + 1);
  const gap = Math.round(height * 0.24);
  const m = 2; // a little of what is around each
  const widths = row.map((b) => (b.x1 - b.x0 + 1 + m * 2) * k);
  const c = document.createElement("canvas");
  c.width = Math.round(widths.reduce((a, b) => a + b, 0) + gap * (row.length - 1) + height);
  c.height = Math.round(height * 1.8);
  const ctx = c.getContext("2d", { willReadFrequently: true })!;
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.imageSmoothingQuality = "high";
  let x = height / 2;
  row.forEach((b, i) => {
    ctx.drawImage(src, b.x0 - m, top - m, b.x1 - b.x0 + 1 + m * 2, bottom - top + 1 + m * 2, x, height * 0.4, widths[i], (bottom - top + 1 + m * 2) * k);
    x += widths[i] + gap;
  });
  return c;
}

/** The plate in Latin letters, under the VIN's end: its 7 characters found as shapes, the digits and the letters read apart. */
async function readPlate(card: HTMLCanvasElement, p: Place, fromPage: string): Promise<{ plate: string; sure: boolean } | null> {
  const readings: { text: string; weight: number }[] = [];
  for (const line of fromPage.split(/\n+/)) {
    const m = ` ${line.toUpperCase().replace(/[^A-Z0-9 ]/g, " ")} `.match(/\s(\d{4})\s*([ABDEGHJKLNRSTUVXZ])\s?([ABDEGHJKLNRSTUVXZ])\s?([ABDEGHJKLNRSTUVXZ])\s/);
    if (m) readings.push({ text: m[1] + m[2] + m[3] + m[4], weight: 1 });
  }
  for (const [height, drop] of [
    [200, 10],
    [200, 22],
    [280, 14],
  ] as const) {
    const { canvas, scale } = band(card, p, -0.5, 0.75, 0.1, 0.34, height);
    const black = blackOnWhite(canvas, p.w * scale * 0.09, drop);
    for (const row of plateRows(black, p.w * scale))
      for (const src of [canvas, black]) {
        const d = compact((await look(sideBySide(src, row.slice(0, 4), 44), "8", "0123456789")).text);
        if (d.length < 3 || d.length > 5) continue;
        const l = compact((await look(sideBySide(src, row.slice(4), 44), "8", PLATE_LETTERS)).text);
        if (d.length === 4 && l.length === 3) readings.push({ text: d + l, weight: 1.6 });
        else if (d.length === 4) {
          // The letters one by one.
          let each = "";
          for (const b of row.slice(4)) each += compact((await look(sideBySide(src, [b], 44), "10", PLATE_LETTERS)).text)[0] ?? "?";
          if (!each.includes("?")) readings.push({ text: d + each, weight: 1.2 });
        }
      }
    const now = decidePlate(readings);
    if (now?.sure) return now;
  }
  const chars = PLATE_LETTERS + "0123456789 ";
  for (const [y0, y1, x0, h, bw] of [
    [0.165, 0.278, -0.2, 60, false],
    [0.17, 0.272, -0.14, 48, true],
    [0.155, 0.285, -0.2, 72, true],
  ] as const) {
    const { canvas } = band(card, p, x0, 0.56, y0, y1, h);
    const r = await look(bw ? blackOnWhite(canvas, h * 1.2, 8) : canvas, "7", chars);
    readings.push({ text: r.text, weight: 0.4 + (r.confidence ?? 0) / 150 });
  }
  return decidePlate(readings);
}

/** Reads the card: finds the VIN (turning the photo when needed), then looks closely at it and at the plate under it. */
export async function readRegistration(file: File): Promise<{ vin: string | null; plate: string | null; sure: { vin: boolean; plate: boolean }; deg: Turn; photo: string | null }> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const i = new Image();
      i.onload = () => resolve(i);
      i.onerror = reject;
      i.src = url;
    });
    let best: { vin: { vin: string; sure: boolean } | null; plate: { plate: string; sure: boolean } | null; deg: Turn; card: HTMLCanvasElement; place: Place; score: number } | null = null;
    for (const deg of [0, 90, 270, 180] as const) {
      const card = prepareCard(img, deg);
      let page = await look(card, "3");
      let place = findVin(page);
      if (!place) {
        // A dark photo or a reflection: the writing taken out of the background first.
        page = await look(blackOnWhite(card, 46, 12), "11");
        place = findVin(page);
      }
      if (!place) continue;
      const v = await readVin(card, place, page.text);
      const plate = v.vin ? await readPlate(card, v.place, page.text) : null;
      const score = (v.vin ? (v.vin.sure ? 4 : 1) : 0) + (plate ? (plate.sure ? 2 : 1) : 0);
      if (!best || score > best.score) best = { vin: v.vin, plate, deg, card, place: v.place, score };
      if (v.vin?.sure) break;
    }
    let photo: string | null = null;
    if (best) {
      // The card cut out around the VIN, level: to check the reading against.
      const small = band(best.card, best.place, -1.42, 1.08, -0.62, 0.95, 520).canvas;
      photo = small.toDataURL("image/jpeg", 0.6).split(",")[1] ?? null;
    }
    return { vin: best?.vin?.vin ?? null, plate: best?.plate?.plate ?? null, sure: { vin: !!best?.vin?.sure, plate: !!best?.plate?.sure }, deg: best?.deg ?? 0, photo };
  } finally {
    URL.revokeObjectURL(url);
  }
}
