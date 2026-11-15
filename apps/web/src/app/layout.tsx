import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import { ImpersonationBanner } from "@/components/impersonation-banner";
import { MobileTabbar } from "@/components/mobile-tabbar";
import { NavProgress } from "@/components/nav-progress";
import { PwaRegister } from "@/components/pwa-register";
import { ConsentGatedScripts } from "@/components/consent-gated-scripts";
import { CookieConsentBanner } from "@/components/cookie-consent-banner";
import { LegalAckBanner } from "@/components/legal-ack-banner";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { ShutdownNotice } from "@/components/shutdown-notice";
import { WhatsNewBanner } from "@/components/whats-new-banner";
import { MaintenanceGate } from "@/components/maintenance-gate";
import { HideWhenTv } from "@/components/tv/hide-when-tv";
import { TvShellGuard } from "@/components/tv/tv-shell-guard";
import { getCurrentUser } from "@/lib/auth/session";
import { isFeatureEnabled } from "@/lib/features/flags";
import { getSiteOrigin } from "@/lib/site-url";
import "./globals.css";

// Self-hosted (src/fonts) — avoids next/font Google fetch retries during build on slow/offline VMs.
const montserrat = localFont({
  variable: "--font-montserrat",
  display: "swap",
  fallback: ["Montserrat Alternates", "Manrope", "system-ui", "sans-serif"],
  src: [
    {
      path: "../fonts/MontserratAlternates-SemiBold.ttf",
      weight: "600",
      style: "normal",
    },
    {
      path: "../fonts/MontserratAlternates-Bold.ttf",
      weight: "700",
      style: "normal",
    },
    {
      path: "../fonts/MontserratAlternates-ExtraBold.ttf",
      weight: "800",
      style: "normal",
    },
    {
      path: "../fonts/MontserratAlternates-Black.ttf",
      weight: "900",
      style: "normal",
    },
  ],
});

const manrope = localFont({
  src: "../fonts/Manrope-Variable.ttf",
  variable: "--font-manrope",
  display: "swap",
  weight: "200 800",
  fallback: ["Manrope", "Segoe UI", "system-ui", "sans-serif"],
});

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#090909",
  colorScheme: "dark",
};

export const metadata: Metadata = {
  metadataBase: new URL(getSiteOrigin()),
  title: {
    default: "ChetMedia — смотреть аниме онлайн",
    template: "%s · ChetMedia",
  },
  description:
    "Смотреть аниме онлайн бесплатно в хорошем качестве на ChetMedia. Каталог Shikimori, плеер AniLibria.",
  applicationName: "ChetMedia",
  manifest: "/manifest.webmanifest",
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "ChetMedia",
  },
  formatDetection: {
    telephone: false,
  },
  openGraph: {
    type: "website",
    siteName: "ChetMedia",
    locale: "ru_RU",
    title: "ChetMedia — смотреть аниме онлайн",
    description:
      "Смотреть аниме онлайн бесплатно в хорошем качестве на ChetMedia. Каталог Shikimori, плеер AniLibria.",
  },
  twitter: {
    card: "summary_large_image",
    title: "ChetMedia — смотреть аниме онлайн",
    description:
      "Смотреть аниме онлайн бесплатно в хорошем качестве на ChetMedia.",
  },
  icons: {
    icon: [
      { url: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { url: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
    apple: [
      {
        url: "/icons/apple-touch-icon.png",
        sizes: "180x180",
        type: "image/png",
      },
    ],
  },
  other: {
    "mobile-web-app-capable": "yes",
  },
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const threadsEnabled = isFeatureEnabled("threads");
  const user = await getCurrentUser();
  const density = user?.uiDensity === "compact" ? "compact" : "comfort";

  return (
    <html
      lang="ru"
      className={`dark ${montserrat.variable} ${manrope.variable} h-full`}
    >
      <body
        className="flex min-h-screen flex-col antialiased"
        data-density={density}
      >
        <a
          href="#main-content"
          className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-[100] focus:rounded-lg focus:bg-[var(--accent)] focus:px-3 focus:py-2 focus:text-black"
        >
          К контенту
        </a>
        <NavProgress />
        <TvShellGuard />
        {user?.impersonating && user.realAdmin ? (
          <ImpersonationBanner
            username={user.username}
            adminUsername={user.realAdmin.username}
          />
        ) : null}
        <HideWhenTv>
          <SiteHeader threadsEnabled={threadsEnabled} />
        </HideWhenTv>
        <main id="main-content" className="relative z-10 flex-1">
          <MaintenanceGate>{children}</MaintenanceGate>
        </main>
        <HideWhenTv>
          <SiteFooter />
          <MobileTabbar threadsEnabled={threadsEnabled} />
          <ShutdownNotice />
          <WhatsNewBanner />
          <CookieConsentBanner />
          <LegalAckBanner />
          <ConsentGatedScripts />
          <PwaRegister />
        </HideWhenTv>
      </body>
    </html>
  );
}
