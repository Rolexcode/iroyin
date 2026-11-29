import type { Metadata } from "next";
import { Analytics } from "@vercel/analytics/next";
import type { ReactNode } from "react";
import { Geist, Geist_Mono } from "next/font/google";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { VoicePlayback } from "@/components/voice-playback";
import "./globals.css";
import "./iroyin-polish.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

const siteUrl = "https://usealo.vercel.app";

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  applicationName: "Alo",
  title: {
    default: "Alo — Voice Transcription & Speech Workspace",
    template: "%s · Alo",
  },
  description:
    "Alo turns natural speech into useful text. Transcribe Nigerian Pidgin and code-switched speech, clarify your thoughts, and create structured records from your voice.",
  alternates: {
    canonical: "/",
  },
  openGraph: {
    type: "website",
    url: siteUrl,
    siteName: "Alo",
    title: "Alo — Your voice, made useful",
    description:
      "A voice-first workspace to transcribe naturally, understand meaning, express yourself clearly, and turn speech into structured records.",
    locale: "en_NG",
  },
  twitter: {
    card: "summary",
    title: "Alo — Your voice, made useful",
    description:
      "Turn natural speech into useful text, clearer thoughts, and structured records.",
  },
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      "max-image-preview": "large",
      "max-snippet": -1,
      "max-video-preview": -1,
    },
  },
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}>
      <body className="min-h-full">
        <a className="skip-link" href="#main-content">Skip to content</a>
        <SiteHeader />
        <main id="main-content">{children}</main>
        <SiteFooter />
        <VoicePlayback />
        <Analytics />
      </body>
    </html>
  );
}
