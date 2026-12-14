// Jiad Modern Motors' MG service centers for the customers (the "Our branches / فروعنا" sheet): portal branch code ->
// region, address in Arabic and English, and where it is (from the branches' Google Maps places).

export type WaRegion = "west" | "central" | "east";
export type WaLocation = { code: string; dealer: string; region: WaRegion; en: string; ar: string; lat: number; lng: number};

export const WA_TOLL_FREE = "8002440390";

export const WA_REGION_LABEL: Record<WaRegion, { en: string; ar: string }> = {
  west: { en: "Western Region", ar: "المنطقة الغربية" },
  central: { en: "Central Region", ar: "المنطقة الوسطى" },
  east: { en: "Eastern Region", ar: "المنطقة الشرقية" },
};

export const WA_LOCATIONS: WaLocation[] = [
  { code: "HER", dealer: "A7", region: "west", en: "Jeddah, Al Marwah District", ar: "جدة، حي المروة", lat: 21.629648, lng: 39.2020131 },
  { code: "MRB", dealer: "B7", region: "west", en: "Jeddah, Madinah Road", ar: "جدة، طريق المدينة", lat: 21.5217618, lng: 39.1813998 },
  { code: "MAD", dealer: "J7", region: "west", en: "Al Madinah Al Monawarah, Prince MBS Road", ar: "المدينة المنورة، طريق الأمير محمد بن سلمان", lat: 24.5094142, lng: 39.6579332 },
  { code: "JZN", dealer: "K7", region: "west", en: "Jazan, King Abdulaziz Road", ar: "جازان، طريق الملك عبدالعزيز", lat: 16.8897828, lng: 42.560543 },
  { code: "RSS", dealer: "C7", region: "central", en: "Riyadh, Al Saleh Square", ar: "الرياض، صالح سكوير", lat: 24.6393651, lng: 46.7567859 },
  { code: "RNQ", dealer: "E7", region: "central", en: "Riyadh, Qairawan", ar: "الرياض، القيروان", lat: 24.848812, lng: 46.5704717 },
  { code: "RKR", dealer: "P7", region: "central", en: "Riyadh, Khurais Road", ar: "الرياض، طريق خريص", lat: 24.7489325, lng: 46.8194594 },
  { code: "DMM", dealer: "G7", region: "east", en: "Al Khobar, Al Raka'a", ar: "الخبر، الراكة", lat: 26.3481844, lng: 50.1942362 },
];

/** Google Maps: turn-by-turn directions to the center (opens the Maps app on a phone). */
export const directionsUrl = (l: WaLocation) => `https://www.google.com/maps/dir/?api=1&destination=${l.lat},${l.lng}`;
/** Google Maps: the center on the map. */
export const mapUrl = (l: WaLocation) => `https://www.google.com/maps/search/?api=1&query=${l.lat},${l.lng}`;
/** A small map of the center (OpenStreetMap, free, no key). */
export const embedUrl = (l: WaLocation) => {
  const d = 0.006;
  return `https://www.openstreetmap.org/export/embed.html?bbox=${l.lng - d},${l.lat - d},${l.lng + d},${l.lat + d}&layer=mapnik&marker=${l.lat},${l.lng}`;
};

/** Straight-line distance in km. */
export function kmBetween(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const r = (x: number) => (x * Math.PI) / 180;
  const h = Math.sin(r(b.lat - a.lat) / 2) ** 2 + Math.cos(r(a.lat)) * Math.cos(r(b.lat)) * Math.sin(r(b.lng - a.lng) / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.sqrt(h));
}

/** The customer's position (asks the phone's permission). */
export function myPosition(): Promise<{ lat: number; lng: number }> {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) return reject(new Error("no geolocation"));
    navigator.geolocation.getCurrentPosition((p) => resolve({ lat: p.coords.latitude, lng: p.coords.longitude }), reject, { enableHighAccuracy: false, timeout: 15_000, maximumAge: 600_000 });
  });
}
