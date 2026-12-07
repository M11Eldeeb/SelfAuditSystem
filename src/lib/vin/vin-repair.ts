/**
 * VIN check and repair. A VIN's 9th character is a check digit computed from the other 16 (ISO 3779; used on MG / SAIC VINs),
 * so a photo reading can be told right from wrong - and a reading that is one or two letters off can be put right.
 */

const VALUE: Record<string, number> = { A: 1, B: 2, C: 3, D: 4, E: 5, F: 6, G: 7, H: 8, J: 1, K: 2, L: 3, M: 4, N: 5, P: 7, R: 9, S: 2, T: 3, U: 4, V: 5, W: 6, X: 7, Y: 8, Z: 9 };
const WEIGHT = [8, 7, 6, 5, 4, 3, 2, 10, 0, 9, 8, 7, 6, 5, 4, 3, 2];
const VIN_RE = /^[A-HJ-NPR-Z0-9]{17}$/;
// MG cars in Saudi Arabia are SAIC built: their VINs start with LSJ.
const MG_WMI = "LSJ";
// Letters a camera reading mixes up.
const LOOK_ALIKE: Record<string, string> = { "8": "B", B: "8", "0": "D", D: "0", "5": "S", S: "5", "2": "Z", Z: "2", "6": "G", G: "6", "4": "A", A: "4", "7": "T", T: "7", "1": "L", L: "1", "3": "B", "9": "S", C: "G", U: "V", V: "U", N: "M", M: "N", H: "N", E: "F", F: "E", P: "R", R: "P", K: "X", X: "K", W: "V" };

// MG VINs: the 10th character is the model year (2015-2027), the last 6 are the serial number (digits).
const YEARS = "FGHJKLMNPRSTV";
const mgShaped = (v: string) => v.startsWith(MG_WMI) && YEARS.includes(v[9]) && /^\d{6}$/.test(v.slice(11));

export function vinIsValid(v: string): boolean {
  if (!VIN_RE.test(v)) return false;
  let sum = 0;
  for (let i = 0; i < 17; i++) sum += (/\d/.test(v[i]) ? Number(v[i]) : VALUE[v[i]]) * WEIGHT[i];
  const r = sum % 11;
  return (r === 10 ? "X" : String(r)) === v[8];
}

/** I, O and Q are never in a VIN: read as 1, 0, 0. */
export const cleanVin = (s: string) => s.toUpperCase().replace(/[^A-Z0-9]/g, "").replace(/I/g, "1").replace(/[OQ]/g, "0");

/**
 * The valid VINs a reading can be (most likely first), each with how many changes it took (0 = read exactly).
 * Tries: the reading itself, "LSJ" + its last 14 characters (the start of the label is often cut or misread),
 * one character too many in the last 15, and one look-alike letter swapped.
 */
export function vinCandidates(reading: string): { vin: string; edits: number }[] {
  const s = cleanVin(reading);
  const out = new Map<string, number>();
  // An MG-shaped VIN with a right check digit; another make's VIN only when read exactly as it is.
  const add = (v: string, edits: number) => {
    if (vinIsValid(v) && (mgShaped(v) || edits === 0) && (out.get(v) ?? 99) > edits) out.set(v, edits);
  };
  const withSwap = (v: string, edits: number) => {
    add(v, edits);
    if (v.length !== 17) return;
    for (let i = 3; i < 17; i++) {
      const alt = LOOK_ALIKE[v[i]];
      if (alt) add(v.slice(0, i) + alt + v.slice(i + 1), edits + 1);
    }
  };
  for (let i = 0; i + 17 <= s.length; i++) add(s.slice(i, i + 17), mgShaped(s.slice(i, i + 17)) ? 0 : 1);
  // The serial (last 6 digits) ends the VIN: work from the last run of 6 digits.
  const end = [...s.matchAll(/\d{6}/g)].pop();
  const t = end ? s.slice(0, end.index + 6) : s;
  if (t.length >= 14) {
    const tail = t.slice(-14);
    withSwap(MG_WMI + tail, t.length >= 17 && t.slice(-17, -14) === MG_WMI ? 0 : 1);
  }
  if (t.length >= 15) {
    const t15 = t.slice(-15);
    for (let i = 0; i < 15; i++) withSwap(MG_WMI + t15.slice(0, i) + t15.slice(i + 1), 2);
  }
  return [...out.entries()].map(([vin, edits]) => ({ vin, edits })).sort((a, b) => a.edits - b.edits);
}

/** The best VIN from several readings of the same photo: the one most readings agree on, fewest changes first. */
export function bestVin(readings: string[]): { vin: string; sure: boolean } | null {
  const score = new Map<string, { votes: number; edits: number }>();
  for (const r of readings) {
    // Each reading votes once for each VIN it can be (by its fewest changes): the whole text, and each word of it.
    const mine = new Map<string, number>();
    for (const line of [r, ...r.split(/\s+/)]) for (const c of vinCandidates(line)) mine.set(c.vin, Math.min(mine.get(c.vin) ?? 99, c.edits));
    for (const [vin, edits] of mine) {
      const s = score.get(vin) ?? { votes: 0, edits: 99 };
      s.votes += 1;
      s.edits = Math.min(s.edits, edits);
      score.set(vin, s);
    }
  }
  const ranked = [...score.entries()].sort((a, b) => a[1].edits - b[1].edits || b[1].votes - a[1].votes);
  if (!ranked.length) return null;
  const [vin, s] = ranked[0];
  // Sure: read exactly, or reached the same way by several readings with no other answer as good.
  const rival = ranked[1];
  return { vin, sure: s.edits === 0 || (s.edits <= 2 && s.votes >= 2 && !(rival && rival[1].edits === s.edits && rival[1].votes >= s.votes)) };
}
