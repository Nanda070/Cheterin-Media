import dns from "node:dns";
import type { NextConfig } from "next";

// Prefer IPv4 for `localhost` (bridges bind 127.0.0.1).
dns.setDefaultResultOrder("ipv4first");

/** Oracle / small-VPS builds: skip tsc in-process, serialize webpack workers.
 *  Pair with: NODE_OPTIONS=--max-old-space-size=2048 (see deploy/oracle/build-web.sh). */
const lowRamBuild = process.env.CHETMEDIA_LOW_RAM_BUILD === "1";

const nextConfig: NextConfig = {
  serverExternalPackages: ["better-sqlite3", "otplib", "sharp"],
  // Types are verified on a normal local/CI build; skipping here avoids OOM on ~1GB VMs.
  ...(lowRamBuild
    ? {
        typescript: { ignoreBuildErrors: true },
        // Next 16 removed `eslint.ignoreDuringBuilds` (lint is no longer part of `next build`).
        experimental: {
          cpus: 1,
          memoryBasedWorkersCount: false,
          workerThreads: false,
          webpackMemoryOptimizations: true,
        },
        webpack: (config) => {
          config.parallelism = 1;
          return config;
        },
      }
    : {}),
  images: {
    // Next 16 SSRF guard blocks optimizing images from private IPs by default.
    // Keep this false unless you intentionally optimize images from LAN hosts.
    // dangerouslyAllowLocalIP: false,
    remotePatterns: [
      { protocol: "https", hostname: "shikimori.one" },
      { protocol: "https", hostname: "shikimori.io" },
      { protocol: "https", hostname: "nyaa.shikimori.one" },
      { protocol: "https", hostname: "aniliberty.top" },
      { protocol: "https", hostname: "anilibria.top" },
      { protocol: "https", hostname: "cdn.anilibria.top" },
    ],
  },
  async redirects() {
    // Legacy bookmarks for the removed dedicated catalog.
    // Incomplete Shippuuden (Shikimori 1735, ~58 eps) → full AniLibria series.
    return [
      { source: "/apps", destination: "/downloads", permanent: true },
      { source: "/hentai", destination: "/catalog", permanent: true },
      { source: "/hentai/:path*", destination: "/catalog", permanent: true },
      { source: "/watch/hentai", destination: "/catalog", permanent: true },
      { source: "/watch/hentai/:path*", destination: "/catalog", permanent: true },
      {
        source: "/anime/naruto-shippuuden-1735",
        destination: "/anime/naruto-shippuuden-al413",
        permanent: true,
      },
      {
        source: "/watch/naruto-shippuuden-1735",
        destination: "/watch/naruto-shippuuden-al413/1",
        permanent: true,
      },
      {
        source: "/watch/naruto-shippuuden-1735/:episode",
        destination: "/watch/naruto-shippuuden-al413/:episode",
        permanent: true,
      },
      // Delisted AniLibria 10253 → Kodik (Shikimori 62078); keeps ep selector current.
      {
        source:
          "/anime/ryoumin-0-nin-start-no-henkyou-ryoushu-sama-al10253",
        destination:
          "/anime/ryoumin-0-nin-start-no-henkyou-ryoushu-sama-kd62078",
        permanent: true,
      },
      {
        source:
          "/watch/ryoumin-0-nin-start-no-henkyou-ryoushu-sama-al10253",
        destination:
          "/watch/ryoumin-0-nin-start-no-henkyou-ryoushu-sama-kd62078/1",
        permanent: true,
      },
      {
        source:
          "/watch/ryoumin-0-nin-start-no-henkyou-ryoushu-sama-al10253/:episode",
        destination:
          "/watch/ryoumin-0-nin-start-no-henkyou-ryoushu-sama-kd62078/:episode",
        permanent: true,
      },
      // Double-prefixed Alloha token hash (catalogCardId bug) → Kodik.
      {
        source:
          "/anime/ryoumin-0-nin-start-no-henkyou-ryoushu-sama-ahah4719bd8eca9c7ff3483c5847dd20df",
        destination:
          "/anime/ryoumin-0-nin-start-no-henkyou-ryoushu-sama-kd62078",
        permanent: true,
      },
      {
        source:
          "/watch/ryoumin-0-nin-start-no-henkyou-ryoushu-sama-ahah4719bd8eca9c7ff3483c5847dd20df",
        destination:
          "/watch/ryoumin-0-nin-start-no-henkyou-ryoushu-sama-kd62078/1",
        permanent: true,
      },
      {
        source:
          "/watch/ryoumin-0-nin-start-no-henkyou-ryoushu-sama-ahah4719bd8eca9c7ff3483c5847dd20df/:episode",
        destination:
          "/watch/ryoumin-0-nin-start-no-henkyou-ryoushu-sama-kd62078/:episode",
        permanent: true,
      },
    ];
  },
  async headers() {
    return [
      {
        source: "/sw.js",
        headers: [
          {
            key: "Cache-Control",
            value: "public, max-age=0, must-revalidate",
          },
          { key: "Service-Worker-Allowed", value: "/" },
        ],
      },
      {
        source: "/manifest.webmanifest",
        headers: [
          {
            key: "Content-Type",
            value: "application/manifest+json; charset=utf-8",
          },
        ],
      },
      // Note: do not set Cache-Control on /_next/static — Next.js already applies
      // public, max-age=31536000, immutable and custom values are overwritten/warned.
    ];
  },
};

export default nextConfig;
