import type { Metadata } from "next";
import AppShell from "@/components/AppShell";
import "./globals.css";

export const metadata: Metadata = {
  title: "PHC Multi-Klinik Analytics & Sync Monitor",
  description: "Dashboard konsolidasi operasional multi-klinik PHC",
  icons: {
    icon: "/logoPHC.png",
    shortcut: "/logoPHC.png",
    apple: "/logoPHC.png",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="id">
      <body className="antialiased min-h-screen">
        <AppShell>{children}</AppShell>
      </body>
    </html>
  );
}
