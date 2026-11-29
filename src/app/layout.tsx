import type { Metadata, Viewport } from "next";
import { Fraunces, IBM_Plex_Sans, IBM_Plex_Mono } from "next/font/google";
import { AppShell } from "@/components/app-shell";
import { ServiceWorkerRegister } from "@/components/service-worker-register";
import { DesignPrefsBoot } from "@/components/design-controls";
import { DemoBanner } from "@/components/demo-banner";
import { isDemoMode } from "@/lib/demo";
import "./globals.css";

const fraunces = Fraunces({
  variable: "--font-display-family",
  subsets: ["latin"],
  weight: ["400", "500", "600"],
});

const plexSans = IBM_Plex_Sans({
  variable: "--font-sans-family",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
});

const plexMono = IBM_Plex_Mono({
  variable: "--font-mono-family",
  subsets: ["latin"],
  weight: ["400", "500"],
});

export const metadata: Metadata = {
  title: isDemoMode() ? "Exercise OS — Demo" : "Exercise OS",
  description: "Personal local exercise operating system",
  applicationName: "Exercise OS",
  appleWebApp: {
    capable: true,
    title: "Exercise OS",
    statusBarStyle: "black-translucent",
  },
};

export const viewport: Viewport = {
  themeColor: "#0a0a0a",
  /**
   * The home-screen install runs standalone with a translucent status bar, so
   * the page already extends under the notch. Without `cover` the
   * env(safe-area-inset-*) values all report 0 and nothing can reserve room for
   * it — the top bar stops short of the screen edge and page content shows
   * through the strip above it.
   */
  viewportFit: "cover",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${fraunces.variable} ${plexSans.variable} ${plexMono.variable} h-full dark`}
      data-demo={isDemoMode() ? "1" : undefined}
      suppressHydrationWarning
    >
      <body className="min-h-full antialiased">
        <DesignPrefsBoot />
        <ServiceWorkerRegister />
        <DemoBanner />
        <AppShell>{children}</AppShell>
      </body>
    </html>
  );
}
