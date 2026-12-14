import type { Metadata } from "next";
import { redirect } from "next/navigation";
import QRCode from "qrcode";
import { getCurrentUser } from "@/lib/auth";
import { siteOrigin } from "@/lib/site-origin";
import { activeBranches, waScope } from "@/lib/warranty-activation/server";
import { PrintBar } from "./print-bar";

export const metadata: Metadata = { title: "Warranty Information Update - QR stickers" };

const SIZES = [5, 6, 7, 8];

/**
 * Warranty Activation QR stickers to print and put on the windshield: a small square each - the company's name, the QR
 * code of the customer form (with the branch chosen), "Warranty Activation". A4 sheet filled with `n` stickers.
 */
export default async function WaQrPage({ searchParams }: { searchParams: Promise<{ b?: string; n?: string; cm?: string }> }) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  const scope = waScope(user);
  if (!scope) redirect("/");
  const { b, n, cm } = await searchParams;
  const branches = (await activeBranches()).filter((x) => scope.all || x.id === scope.branchId);
  const branch = branches.find((x) => x.code === b) ?? (scope.all ? null : branches[0]);
  const size = SIZES.includes(Number(cm)) ? Number(cm) : 6;
  const perPage = Math.floor(19 / size) * Math.floor(27.7 / size);
  const count = Math.min(60, Math.max(1, Number(n) || perPage));
  const url = `${await siteOrigin()}/activate${branch ? `?b=${branch.code}` : ""}`;
  const svg = await QRCode.toString(url, { type: "svg", margin: 0, errorCorrectionLevel: "M", color: { dark: "#1d1d1f", light: "#ffffff" } });

  return (
    <main className="min-h-dvh bg-neutral-100 print:bg-white">
      <style>{`@page { size: A4; margin: 10mm; } @media print { body * { -webkit-print-color-adjust: exact; print-color-adjust: exact; } }`}</style>
      <PrintBar branches={branches.map((x) => ({ code: x.code, name: x.name }))} branch={branch?.code ?? ""} all={scope.all} size={size} sizes={SIZES} count={count} perPage={perPage} url={url} />
      <div className="mx-auto flex max-w-[190mm] flex-wrap justify-start gap-0 bg-white p-0 print:max-w-none">
        {Array.from({ length: count }, (_, i) => (
          <div
            key={i}
            className="flex flex-col overflow-hidden border border-dashed border-neutral-300 bg-white text-center break-inside-avoid"
            style={{ width: `${size}cm`, height: `${size}cm` }}
          >
            <div className="flex items-center justify-center gap-[1.5mm] bg-[#1d1d1f] px-[1.5mm] text-white" style={{ height: `${size * 0.2}cm` }}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/mg-logo.png" alt="MG" style={{ height: `${size * 0.13}cm` }} className="rounded-sm bg-white object-contain" />
              <div className="min-w-0 leading-tight">
                <p dir="rtl" className="font-bold whitespace-nowrap" style={{ fontSize: `${size * 1.55}pt` }}>
                  شركة جياد الحديثة للسيارات
                </p>
                <p className="font-semibold tracking-wide whitespace-nowrap text-white/80 uppercase" style={{ fontSize: `${size * 0.95}pt` }}>
                  Jiad Modern Motors
                </p>
              </div>
            </div>
            <div className="flex flex-1 items-center justify-center p-[1.5mm]">
              <div style={{ width: `${size * 0.5}cm`, height: `${size * 0.5}cm` }} dangerouslySetInnerHTML={{ __html: svg }} className="[&>svg]:h-full [&>svg]:w-full" />
            </div>
            <div className="flex flex-col justify-center bg-[#c4121a] px-[1mm] text-white leading-tight" style={{ height: `${size * 0.27}cm` }}>
              <p dir="rtl" className="font-bold whitespace-nowrap" style={{ fontSize: `${size * 1.5}pt` }}>
                تحديث بيانات الضمان
              </p>
              <p className="font-bold whitespace-nowrap" style={{ fontSize: `${size * 1.2}pt` }}>
                Warranty Information Update
              </p>
              <p className="whitespace-nowrap text-white/90" style={{ fontSize: `${size * 0.9}pt` }}>
                <span dir="rtl">امسح الرمز</span> · Scan the code
              </p>
            </div>
          </div>
        ))}
      </div>
    </main>
  );
}
