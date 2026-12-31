import type { Metadata, Viewport } from "next";
import { Onest } from "next/font/google";
import "./globals.css";

const onest = Onest({ subsets: ["latin"], variable: "--font-onest", display: "swap" });

export const metadata: Metadata = {
  title: "CVTuner by TechSwitch",
  description: "Tune your resume to any job description. Rule-based or AI. Exports PDF and Word, always within 2 pages.",
  manifest: "/cvtuner/manifest.webmanifest",
  icons: { icon: "/cvtuner/icon.svg", apple: "/cvtuner/icon-192.png" },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f5f6f8" },
    { media: "(prefers-color-scheme: dark)", color: "#0c0f16" },
  ],
};

/** Reads the saved mode before first paint so the page never flashes the wrong one. */
const MODE_SCRIPT = `try{var m=localStorage.getItem("cvtuner.mode.v1");if(m==="dark"||m==="light")document.documentElement.dataset.mode=m}catch(e){}`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={onest.variable} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: MODE_SCRIPT }} />
      </head>
      <body className="min-h-dvh antialiased">{children}</body>
    </html>
  );
}
