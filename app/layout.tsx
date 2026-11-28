import type { Metadata, Viewport } from "next";
import { Noto_Sans, Noto_Sans_Tamil } from "next/font/google";
import "./globals.css";

const ta = Noto_Sans_Tamil({ subsets: ["tamil"], weight: ["400", "600", "700"], variable: "--font-ta", display: "swap" });
const en = Noto_Sans({ subsets: ["latin"], weight: ["400", "600", "700"], variable: "--font-en", display: "swap" });

export const metadata: Metadata = {
  title: "Alavu",
  description: "Voice measurement book for tailors",
  manifest: "/manifest.webmanifest",
  icons: { icon: "/icons/192", apple: "/icons/192" },
};
export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f2f2f7" },
    { media: "(prefers-color-scheme: dark)", color: "#000000" },
  ],
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover", // full-height screens; safe areas handled in CSS
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ta" data-accent="teal" className={`${ta.variable} ${en.variable}`} suppressHydrationWarning>
      <body>{children}</body>
    </html>
  );
}
