import dns from "node:dns";
import type { NextConfig } from "next";

// Prefer IPv4 for `localhost` (bridges bind 127.0.0.1). Separate issue: undici
// forbids port 5060 (SIP) — hanime client uses node:http, not fetch, for that.
dns.setDefaultResultOrder("ipv4first");

const nextConfig: NextConfig = {
  serverExternalPackages: ["better-sqlite3", "otplib"],
  images: {
    // Next 16 SSRF guard blocks optimizing images from private IPs by default.
    // Regular server fetch to 127.0.0.1 is unrelated; hanime uses node:http for loopback.
    // Keep this false unless you intentionally optimize images from LAN hosts.
    // dangerouslyAllowLocalIP: false,
    remotePatterns: [
      { protocol: "https", hostname: "shikimori.one" },
      { protocol: "https", hostname: "nyaa.shikimori.one" },
      { protocol: "https", hostname: "aniliberty.top" },
      { protocol: "https", hostname: "anilibria.top" },
      { protocol: "https", hostname: "cdn.anilibria.top" },
    ],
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
