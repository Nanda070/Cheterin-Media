import type { Metadata, Viewport } from "next";
import { Manrope, Montserrat_Alternates } from "next/font/google";
import { MobileTabbar } from "@/components/mobile-tabbar";
import { NavProgress } from "@/components/nav-progress";
import { PwaRegister } from "@/components/pwa-register";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import "./globals.css";

const montserrat = Montserrat_Alternates({
  variable: "--font-montserrat",
  subsets: ["latin", "cyrillic"],
  weight: ["600", "700", "800", "900"],
});

const manrope = Manrope({
  variable: "--font-manrope",
  subsets: ["latin", "cyrillic"],
  weight: ["400", "500", "600", "700", "800"],
});

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#090909",
  colorScheme: "dark",
};

export const metadata: Metadata = {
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

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="ru"
      className={`dark ${montserrat.variable} ${manrope.variable} h-full`}
    >
      <body className="flex min-h-screen flex-col antialiased">
        <NavProgress />
        <SiteHeader />
        <main className="relative z-10 flex-1">{children}</main>
        <SiteFooter />
        <MobileTabbar />
        <PwaRegister />
      </body>
    </html>
  );
}
