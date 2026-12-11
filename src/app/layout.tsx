import type { Metadata, Viewport } from "next";
import { Inter, Geist_Mono } from "next/font/google";
import "./globals.css";

// 71UI: Inter for product UI and display; Geist Mono for addresses, hashes and the receipt.
const inter = Inter({ variable: "--font-inter", subsets: ["latin"], display: "swap" });
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"], display: "swap" });

export const metadata: Metadata = {
  title: "Swap Receipt: what your Solana swaps really cost",
  description:
    "Every swap has a hidden cost: fees, price impact, slippage and sandwich attacks. Swap Receipt compares each of your Solana swaps with the market price at that moment and shows the total.",
};

export const viewport: Viewport = { themeColor: "#ffffff" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${inter.variable} ${geistMono.variable}`}>
      <body className="min-h-screen font-sans">{children}</body>
    </html>
  );
}
