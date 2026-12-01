// Reads a photo of the vehicle registration card on the phone itself (Tesseract.js: free, the photo goes to no OCR service).
import type { Worker } from "tesseract.js";
import { prepareCard, readRegistration, warmRegistration } from "@/components/courtesy/registration-ocr";
import { EMPTY_CARD, parseCard, plateNearLabel, type CardFields } from "@/lib/card-reader";

let arabic: Promise<Worker> | null = null;
function arabicWorker(): Promise<Worker> {
  if (!arabic) {
    arabic = import("tesseract.js").then(({ createWorker }) => createWorker(["ara", "eng"]));
    arabic.catch(() => (arabic = null));
  }
  return arabic;
}

/** Starts the readers (about 7 MB the first time, then kept by the phone), so the first card is quick. */
export function warmReaders() {
  warmRegistration();
  void arabicWorker().catch(() => undefined);
}

const load = (file: File) =>
  new Promise<HTMLImageElement>((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const i = new Image();
    i.onload = () => {
      URL.revokeObjectURL(url);
      resolve(i);
    };
    i.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("unreadable"));
    };
    i.src = url;
  });

/** The VIN and plate (Latin letters only) first, then the Arabic lines; and a small photo of the card, turned upright. */
export async function readCard(file: File, onStep: (s: "vin" | "arabic") => void): Promise<{ fields: CardFields; photo: string | null }> {
  onStep("vin");
  const first = await readRegistration(file);
  onStep("arabic");
  const card = prepareCard(await load(file), first.deg);
  let plate = first.plate ?? "";
  let rest: ReturnType<typeof parseCard> | null = null;
  try {
    const { data } = await (await arabicWorker()).recognize(card);
    const text = data.text;
    plate = plateNearLabel(text) || plate;
    rest = parseCard(text, first.vin ?? "", plate);
  } catch {
    // The VIN and plate are still worth sending.
  }
  const scale = Math.min(1, 1000 / card.width);
  const small = document.createElement("canvas");
  small.width = Math.round(card.width * scale);
  small.height = Math.round(card.height * scale);
  small.getContext("2d")!.drawImage(card, 0, 0, small.width, small.height);
  return { fields: { ...EMPTY_CARD, ...(rest ?? {}), vin: first.vin ?? "", plate }, photo: small.toDataURL("image/jpeg", 0.7).split(",")[1] ?? null };
}
