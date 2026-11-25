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
    { media: "(prefers-color-scheme: light)", color: "#7a1f3d" },
    { media: "(prefers-color-scheme: dark)", color: "#17130f" },
  ],
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ta" className={`${ta.variable} ${en.variable}`}>
      <body>{children}</body>
    </html>
  );
}
