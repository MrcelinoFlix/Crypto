import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "REKAPCRYPTO — Terminal & Jurnal Trading Real-Time",
  description: "Jurnal trading kripto real-time dengan konversi USD/IDR otomatis dan kalkulasi fee 0.08%.",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="id" className="dark">
      <body className="bg-[#080B12] text-slate-100 antialiased">
        {children}
      </body>
    </html>
  );
}