import type { MetadataRoute } from "next";
import { anicliToAnime, type AnicliReleaseCard } from "@/lib/anicli/client";
import { filterSuppressedCatalogCards } from "@/lib/catalog/aliases";
import {
  readCatalogSnapshot,
  type CatalogSnapshotCard,
} from "@/lib/catalog/snapshot";
import { animeSlug } from "@/lib/shikimori/types";
import { absoluteUrl } from "@/lib/site-url";

/** Google soft cap is 50k URLs/file; keep chunks smaller for faster regenerates. */
const CHUNK_SIZE = 10_000;

function catalogCards(): CatalogSnapshotCard[] {
  const snap = readCatalogSnapshot();
  if (!snap?.results?.length) return [];
  return filterSuppressedCatalogCards(snap.results);
}

function cardToAnimePath(card: CatalogSnapshotCard): string | null {
  try {
    const existing = String((card as { slug?: string }).slug || "").trim();
    if (existing) return `/anime/${existing}`;
    const slug = animeSlug(anicliToAnime(card as AnicliReleaseCard));
    return slug ? `/anime/${slug}` : null;
  } catch {
    return null;
  }
}

function staticEntries(): MetadataRoute.Sitemap {
  const now = new Date();
  return (
    [
      ["/", "daily", 1],
      ["/catalog", "daily", 0.9],
      ["/schedule", "daily", 0.8],
      ["/discover", "weekly", 0.7],
      ["/top", "weekly", 0.7],
      ["/search", "weekly", 0.5],
      ["/devblog", "weekly", 0.4],
      ["/downloads", "weekly", 0.5],
    ] as const
  ).map(([path, changeFrequency, priority]) => ({
    url: absoluteUrl(path),
    lastModified: now,
    changeFrequency,
    priority,
  }));
}

export async function generateSitemaps() {
  const total = catalogCards().length;
  const chunks = Math.max(1, Math.ceil(total / CHUNK_SIZE));
  return Array.from({ length: chunks }, (_, id) => ({ id }));
}

export default async function sitemap(props: {
  id: Promise<string>;
}): Promise<MetadataRoute.Sitemap> {
  const id = Number(await props.id);
  if (!Number.isFinite(id) || id < 0) return [];

  const entries: MetadataRoute.Sitemap = [];
  if (id === 0) {
    entries.push(...staticEntries());
  }

  const cards = catalogCards();
  const slice = cards.slice(id * CHUNK_SIZE, (id + 1) * CHUNK_SIZE);
  const lastMod = new Date();
  const seen = new Set<string>();

  for (const card of slice) {
    const path = cardToAnimePath(card);
    if (!path || seen.has(path)) continue;
    seen.add(path);
    entries.push({
      url: absoluteUrl(path),
      lastModified: lastMod,
      changeFrequency: "weekly",
      priority: 0.6,
    });
  }

  return entries;
}
