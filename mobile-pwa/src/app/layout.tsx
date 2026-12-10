import type { Metadata, Viewport } from "next";
import { Plus_Jakarta_Sans } from "next/font/google";
import MobileShell from "@/components/MobileShell";
import "./globals.css";

const jakarta = Plus_Jakarta_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-jakarta",
  display: "swap",
});

export const metadata: Metadata = {
  title: "PHC Care — Rekam Medis Pasien",
  description: "Akses kartu peserta, riwayat kunjungan, diagnosa, dan resep obat PT Doctor PHC Indonesia",
  manifest: "/manifest.json",
  icons: {
    icon: "/logoPHC.png",
    apple: "/logoPHC.png",
  },
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "PHC Care",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  viewportFit: "cover",
  themeColor: "#0d6e6e",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="id" className={jakarta.variable}>
      <body className="font-sans antialiased bg-[#ecefed] text-[#182224]">
        <MobileShell>{children}</MobileShell>
      </body>
    </html>
  );
}
