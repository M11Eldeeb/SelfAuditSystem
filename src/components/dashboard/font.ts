import localFont from "next/font/local";

// Headings and big numbers on the KPI dashboard (see .font-display in globals.css).
// Space Grotesk (SIL Open Font License, see fonts/OFL.txt), latin, 500/600/700, kept in the repo
// (from Fontsource 5.3.0) so the build never has to download it from Google Fonts.
export const displayFont = localFont({
  src: [
    { path: "./fonts/space-grotesk-latin-500-normal.woff2", weight: "500", style: "normal" },
    { path: "./fonts/space-grotesk-latin-600-normal.woff2", weight: "600", style: "normal" },
    { path: "./fonts/space-grotesk-latin-700-normal.woff2", weight: "700", style: "normal" },
  ],
  variable: "--font-display",
});
