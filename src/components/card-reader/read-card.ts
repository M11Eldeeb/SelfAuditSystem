// Reads a photo of the vehicle registration card on the phone itself (Tesseract.js: free, the photo goes to no OCR service).
import { readRegistration, warmRegistration } from "@/components/courtesy/registration-ocr";
import { EMPTY_CARD, type CardFields } from "@/lib/card-reader";

export { warmRegistration as warmReader };

export async function readCard(file: File): Promise<{ fields: CardFields; photo: string | null }> {
  const r = await readRegistration(file);
  const check = [r.vin && !r.sure.vin ? "vin" : "", r.plate && !r.sure.plate ? "plate" : ""].filter(Boolean).join(" ");
  return { fields: { ...EMPTY_CARD, vin: r.vin ?? "", plate: r.plate ?? "", check }, photo: r.photo };
}
