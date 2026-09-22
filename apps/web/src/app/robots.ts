import type { MetadataRoute } from "next";
import { absoluteUrl, getSiteOrigin } from "@/lib/site-url";

/** Crawl rules: index public catalog/anime; keep admin, API, and settings private. */
export default function robots(): MetadataRoute.Robots {
  const origin = getSiteOrigin();
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      disallow: ["/admin", "/admin/", "/api/", "/settings", "/settings/"],
    },
    sitemap: absoluteUrl("/sitemap.xml"),
    host: origin.replace(/^https?:\/\//i, ""),
  };
}
