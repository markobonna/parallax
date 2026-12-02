import type { Metadata } from "next";
import type { ReactNode } from "react";
import { Instrument_Serif, JetBrains_Mono, Space_Grotesk } from "next/font/google";
import "./globals.css";

import { Shell } from "@/components/shell";

const grotesk = Space_Grotesk({ subsets: ["latin"], variable: "--font-grotesk" });
const instrument = Instrument_Serif({
  subsets: ["latin"],
  weight: "400",
  style: ["normal", "italic"],
  variable: "--font-instrument",
});
const jetbrains = JetBrains_Mono({ subsets: ["latin"], variable: "--font-jetbrains" });

// Share previews need absolute URLs. Vercel sets the production host.
const SITE_URL =
  process.env.NEXT_PUBLIC_SITE_URL ??
  (process.env.VERCEL_PROJECT_PRODUCTION_URL
    ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
    : "http://localhost:4317");

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: "Parallax · Wikipedia disagrees with itself",
  description: "Paste any Wikipedia article. Get the facts other Wikipedia pages contradict, in seconds. Runs on Muse Ember.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html
      lang="en"
      className={`${grotesk.variable} ${instrument.variable} ${jetbrains.variable} h-full antialiased`}
    >
      <body className="flex min-h-full flex-col font-sans">
        <Shell>{children}</Shell>
      </body>
    </html>
  );
}
