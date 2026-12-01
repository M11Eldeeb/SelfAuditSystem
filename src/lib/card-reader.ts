// The vehicle registration card (استمارة): the fields the card reader shows, and how they are found in the text read from the
// photo. Pure (no imports), used by the phone and checked by the server.

export type CardFields = {
  vin: string;
  plate: string;
  name: string;
  ownerId: string;
  model: string;
  year: string;
  color: string;
  serial: string;
  expiry: string;
};
/** [key, English, Arabic] in the order they are shown. */
export const CARD_FIELDS: [keyof CardFields, string, string][] = [
  ["vin", "VIN", "رقم الهيكل"],
  ["plate", "Plate", "رقم اللوحة"],
  ["name", "Owner name", "اسم المالك"],
  ["ownerId", "Owner ID", "رقم هوية المالك"],
  ["model", "Model", "الطراز"],
  ["year", "Model year", "سنة الصنع"],
  ["color", "Colour", "اللون"],
  ["serial", "Serial number", "الرقم التسلسلي"],
  ["expiry", "Expiry", "تاريخ الانتهاء"],
];
export const EMPTY_CARD: CardFields = { vin: "", plate: "", name: "", ownerId: "", model: "", year: "", color: "", serial: "", expiry: "" };

/** Only the known fields, as short plain text. */
export function cleanCard(v: unknown): CardFields {
  const o = (v ?? {}) as Record<string, unknown>;
  const out = { ...EMPTY_CARD };
  for (const [k] of CARD_FIELDS) out[k] = String(o[k] ?? "").replace(/\s+/g, " ").trim().slice(0, 120);
  return out;
}

/** Arabic digits to 0-9, the letters' small differences and the marks the reader adds taken away. */
export const westernDigits = (s: string) => s.replace(/[٠-٩]/g, (c) => String("٠١٢٣٤٥٦٧٨٩".indexOf(c))).replace(/[۰-۹]/g, (c) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(c)));
const plain = (s: string) =>
  s
    .replace(/[ً-ْٰـ‎‏‪-‮⁦-⁩]/g, "")
    .replace(/[أإآٱ]/g, "ا")
    .replace(/ى/g, "ي")
    .replace(/ة/g, "ه")
    .replace(/\s+/g, " ")
    .trim();

const COLORS = ["ابيض", "اسود", "فضي", "رمادي", "رصاصي", "احمر", "ازرق", "كحلي", "اخضر", "بني", "بيج", "ذهبي", "برتقالي", "اصفر", "برونزي", "عنابي", "لؤلؤي", "سماوي", "نحاسي"];
// Words of the card itself, never part of the owner's name (whole words: names such as صالح or عامر stay).
const LABELS = new Set("رقم المالك هويه الهويه لوحه اللوحه هيكل الهيكل تسلسلي التسلسلي رخصه سير مركبه المركبه مركبات المركبات نوع التسجيل تسجيل سنه الصنع ماركه الماركه طراز الطراز اللون لون تاريخ انتهاء الانتهاء اصدار الاصدار المملكه العربيه السعوديه وزاره الداخليه الامن المرور المستخدم الوزن الحموله حموله اسطوانات خصوصي نقل اجره هجري ميلادي الجوال ابشر مفوض الفحص التامين صلاحيه الصلاحيه الميلاد".split(" "));
const isLabel = (w: string) => LABELS.has(plain(w));

/** The words up to the card's next label (two fields can share a line). */
function untilLabel(words: string[]): string[] {
  const at = words.findIndex((w) => isLabel(w));
  return at >= 0 ? words.slice(0, at) : words;
}

/** The owner's name: after its label, on the line under it, or the first line of 3 words or more that is not a label. */
export function ownerName(arabic: string): string {
  const lines = arabic.split(/\n+/).map((l) =>
    l
      .replace(/[^ء-يٱ-ۓ\s]/g, " ")
      .replace(/\s+/g, " ")
      .trim()
      .split(" ")
      .filter((w) => w.length >= 2),
  );
  for (let i = 0; i < lines.length; i++) {
    const at = lines[i].findIndex((w, k) => plain(w) === "المالك" && !/هويه/.test(plain(lines[i][k - 1] ?? "")));
    if (at < 0) continue;
    const after = untilLabel(lines[i].slice(at + 1));
    if (after.length >= 2) return after.slice(0, 8).join(" ");
    // Right-to-left text read in the wrong order: the name before its label.
    const before = lines[i].slice(0, at);
    if (before.length >= 2 && !before.some((w) => isLabel(w))) return before.slice(0, 8).join(" ");
    for (const next of [lines[i + 1] ?? [], lines[i + 2] ?? []]) {
      const name = untilLabel(next);
      if (name.length >= 2) return name.slice(0, 8).join(" ");
    }
  }
  const free = lines.filter((l) => l.length >= 3 && !l.some((w) => isLabel(w))).sort((a, b) => b.length - a.length);
  return free.length ? free[0].slice(0, 8).join(" ") : "";
}

const AR_PLATE: Record<string, string> = { ا: "A", ب: "B", ح: "J", د: "D", ر: "R", س: "S", ص: "X", ط: "T", ع: "E", ق: "G", ك: "K", ل: "L", م: "Z", ن: "N", ه: "H", و: "U", ي: "V" };
const MARKS = /[‎‏‪-‮⁦-⁩]/g; // reading-direction marks the reader adds

/** The plate on the line of its label: 1-4 digits and 1-3 letters, Latin or Arabic, in either order. */
export function plateNearLabel(text: string): string {
  const lines = westernDigits(text).replace(MARKS, "").split(/\n+/);
  const i = lines.findIndex((l) => /لوحه/.test(plain(l)) || /plate/i.test(l));
  if (i < 0) return "";
  for (const l of [lines[i], lines[i + 1] ?? ""]) {
    const digits = l.match(/(?<!\d)\d{1,4}(?!\d)/)?.[0];
    if (!digits) continue;
    const latin = l.match(/(?<![A-Z])[ABDEGHJKLNRSTUVXZ](?:\s?[ABDEGHJKLNRSTUVXZ]){1,2}(?![A-Z])/)?.[0].replace(/\s/g, "");
    if (latin) return `${digits} ${latin.split("").join(" ")}`;
    const ar = plain(l).match(/(?<![ء-ي])([ابحدرسصطعقكلمنهوي])\s([ابحدرسصطعقكلمنهوي])\s([ابحدرسصطعقكلمنهوي])(?![ء-ي])/);
    if (ar) return `${digits} ${[ar[1], ar[2], ar[3]].map((c) => AR_PLATE[c]).join(" ")}`;
  }
  return "";
}

/** Everything but the VIN and the plate, from the Arabic + English text. */
export function parseCard(text: string, vin: string, plate: string): Pick<CardFields, "name" | "ownerId" | "year" | "color" | "serial" | "expiry"> {
  const t = westernDigits(text).replace(MARKS, "");
  const lines = t.split(/\n+/);
  // The value after its label on the same line first, then anywhere on it, then on the line under it.
  const near = (label: RegExp, value: RegExp): string => {
    for (let i = 0; i < lines.length; i++) {
      const line = plain(lines[i]);
      const at = line.search(label);
      if (at < 0) continue;
      for (const l of [line.slice(at), line, plain(lines[i + 1] ?? "")]) {
        const m = l.match(value);
        if (m) return m[1] ?? m[0];
      }
    }
    return "";
  };
  const noVin = vin ? t.replace(new RegExp(vin.slice(0, 8) + "[A-Z0-9 ]*", "gi"), " ") : t;
  const numbers = [...noVin.matchAll(/(?<!\d)\d{9,10}(?!\d)/g)].map((m) => m[0]);
  const ownerId = near(/هويه|owner|\bid\b/i, /(?<!\d)([127]\d{9})(?!\d)/) || numbers.find((n) => n.length === 10 && /^[127]/.test(n)) || "";
  const serial = near(/تسلسلي|serial|sequence/i, /(?<!\d)(\d{8,10})(?!\d)/) || numbers.find((n) => n !== ownerId) || "";
  const years = [...noVin.matchAll(/(?<![\d/.-])((?:19|20)\d{2})(?![\d/.-])/g)].map((m) => m[1]).filter((y) => Number(y) >= 1985 && Number(y) <= new Date().getFullYear() + 1);
  const year = near(/الصنع|model year|\byear\b/i, /(?<![\d/.-])((?:19|20)\d{2})(?![\d/.-])/) || years.find((y) => !plate.includes(y)) || "";
  const date = /(\d{4}\s?[/.-]\s?\d{1,2}\s?[/.-]\s?\d{1,2}|\d{1,2}\s?[/.-]\s?\d{1,2}\s?[/.-]\s?\d{4})/;
  const dates = [...noVin.matchAll(new RegExp(date, "g"))].map((m) => m[1].replace(/\s/g, ""));
  const expiry = near(/انتهاء|expir/i, date).replace(/\s/g, "") || dates[dates.length - 1] || "";
  const flat = ` ${plain(t)} `;
  const color = COLORS.find((c) => flat.includes(` ${c} `)) ?? "";
  return { name: ownerName(t), ownerId, year, color, serial: serial === ownerId ? "" : serial, expiry };
}
