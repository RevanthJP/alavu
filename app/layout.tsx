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
  // No browser auto-translation (it turned "New order" into "புதிய ஆணை"); the app's own தமிழ் | English toggle does this.
  other: { google: "notranslate" },
};
export const viewport: Viewport = {
  themeColor: "#f2f2f7", // light by default; dark is a choice in Settings
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover", // full-height screens; safe areas handled in CSS
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ta" translate="no" data-accent="teal" data-theme="light" className={`${ta.variable} ${en.variable}`} suppressHydrationWarning>
      <head>
        {/* Apply a saved dark-theme choice before the first paint (no flash). Light otherwise. */}
        <script dangerouslySetInnerHTML={{ __html: `try{if(localStorage.getItem("alavu-theme")==="dark")document.documentElement.dataset.theme="dark"}catch(e){}` }} />
      </head>
      <body>{children}</body>
    </html>
  );
}
