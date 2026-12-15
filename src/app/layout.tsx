import type { Metadata } from "next";
import localFont from "next/font/local";
import "./globals.css";
import { ScrollActivity } from "@/components/scroll-activity";
import { THEME_INIT_SCRIPT } from "@/components/theme";
import { SIDEBAR_INIT_SCRIPT } from "@/lib/site";
import { ViewAsBanner } from "@/components/view-as-banner";
import { UpdateBanner } from "@/components/update-banner";
import { DownloadTray } from "@/components/download-tray";
import { WelcomeIntro } from "@/components/welcome-intro";
import { WELCOME_INIT_SCRIPT } from "@/components/welcome-intro-script";

// Inter variable font (SIL Open Font License, see fonts/OFL.txt), latin, weights 100-900, kept in
// the repo (from Fontsource 5.3.0) so the build never has to download it from Google Fonts.
const inter = localFont({
  src: "./fonts/inter-latin-wght-normal.woff2",
  weight: "100 900",
  style: "normal",
  variable: "--font-inter",
});

export const metadata: Metadata = {
  title: "MG Warranty Management",
  // Added to the home screen, it opens as an app (no browser bar) - see app/manifest.ts.
  appleWebApp: { capable: true, title: "MG Warranty", statusBarStyle: "default" },
  description: "Monthly branch self-audit for warranty claims",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${inter.variable} h-full antialiased`} suppressHydrationWarning>
      <head>
        {/* Applies the saved theme before first paint so dark mode never flashes light. */}
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
        {/* Keeps the desktop sidebar hidden from the first paint when it was hidden before. */}
        <script dangerouslySetInnerHTML={{ __html: SIDEBAR_INIT_SCRIPT }} />
        {/* The welcome intro plays once per browser session (and never with Reduce Motion). */}
        <script dangerouslySetInnerHTML={{ __html: WELCOME_INIT_SCRIPT }} />
      </head>
      <body className="min-h-full flex flex-col">
        <WelcomeIntro />
        <ScrollActivity />
        {children}
        <ViewAsBanner />
        <UpdateBanner />
        <DownloadTray />
      </body>
    </html>
  );
}
