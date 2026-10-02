/**
 * Catalog hygiene: slug redirects, suppressed duplicates, and mainline
 * franchise seeds. Prefer extending this map over one-off page hacks.
 *
 * When runtime recovery (`recoverCanonicalSlugFromDeadProvider`) finds a
 * stable remap, add it here (and optionally `next.config` redirects) so
 * cold URLs skip the search round-trip.
 */

/** Exact slug → permanent destination (anime + watch). */
export const CATALOG_SLUG_REDIRECTS: Record<string, string> = {
  // Alloha duplicate of main One Piece (58 ep stub) → AniLibria canonical.
  "one-piece-ah382731": "one-piece-al10290",
  // Incomplete Shikimori Shippuuden (stale ~58 eps) → AniLibria full series.
  "naruto-shippuuden-1735": "naruto-shippuuden-al413",
  // Delisted AniLibria 10253 → Kodik/Shikimori 62078 (ongoing; ep list from Kodik).
  "ryoumin-0-nin-start-no-henkyou-ryoushu-sama-al10253":
    "ryoumin-0-nin-start-no-henkyou-ryoushu-sama-kd62078",
  // Double-prefixed Alloha token (catalogCardId bug) → Kodik canonical.
  "ryoumin-0-nin-start-no-henkyou-ryoushu-sama-ahah4719bd8eca9c7ff3483c5847dd20df":
    "ryoumin-0-nin-start-no-henkyou-ryoushu-sama-kd62078",
};

/**
 * Legacy / incomplete ids that must not surface as primary catalog rows.
 * Bare Shikimori Shippuuden id (episodesAired stuck at 58).
 */
export const SUPPRESSED_IDS = new Set(["1735"]);

/** Map suppressed or alias ids → preferred catalog id (prefixed). */
export const ID_CANONICAL: Record<string, string> = {
  "1735": "al413",
  // Main One Piece (Shikimori 21) — prefer AniLibria over Kodik/Alloha stubs.
  "21": "al10290",
  // Prefer AniLibria Boruto over bare Shikimori / Kodik-only ids.
  "34566": "al3996",
};

/** Provider slug rank for franchise dedupe (lower = preferred). */
export function catalogProviderRank(id: string | number | null | undefined): number {
  const s = String(id || "");
  if (/^al\d+$/i.test(s)) return 0;
  if (/^kd\d+$/i.test(s)) return 1;
  if (/^ah\d+$/i.test(s)) return 2;
  if (/^cl\d+$/i.test(s)) return 3;
  if (/^(al|av|kd|ah|cl)\d+$/i.test(s)) return 4;
  if (/^\d+$/.test(s)) return 5;
  return 6;
}

/** Shikimori work id when known (malId, bare Shiki id, or kd/al numeric suffix). */
export function catalogWorkMalId(anime: {
  id?: string | number | null;
  malId?: string | number | null;
}): string | null {
  const mal = anime.malId != null ? String(anime.malId).trim() : "";
  if (/^\d+$/.test(mal)) return mal;
  const raw = normId(anime.id);
  if (!raw) return null;
  if (/^\d+$/.test(raw)) return raw;
  for (const [shiki, catalog] of Object.entries(ID_CANONICAL)) {
    if (normId(catalog) === raw) return shiki;
  }
  const m = raw.match(/^kd(\d+)$/);
  if (m) return m[1];
  return null;
}

/**
 * Main TV franchise seeds (catalog ids). Injected into related rails so
 * Naruto ↔ Shippuuden ↔ Boruto (and Mushoku cours) cross-link even when
 * provider franchise endpoints are incomplete.
 */
export const FRANCHISE_MAINLINE: readonly {
  members: readonly string[];
  shikiIds: readonly string[];
}[] = [
  {
    // Naruto (Kodik/Shiki 20), Shippuuden (AL 413), Boruto (AL 3996 / Shiki 34566)
    members: ["kd20", "al413", "al3996"],
    shikiIds: ["20", "1735", "34566"],
  },
  {
    // Mushoku Tensei TV cours (Kodik = Shiki ids). Skip OVA/specials 50360 / 55818.
    // S1P1, S1P2, S2P1, S2P2, S3.
    members: ["kd39535", "kd45576", "kd51179", "kd55888", "kd59193"],
    shikiIds: ["39535", "45576", "51179", "55888", "59193"],
  },
];

const SHIPPUUDEN_TITLE_RE =
  /shippuu?den|ураганн\w*\s*хроник/i;

function normId(id: string | number | null | undefined): string {
  return String(id ?? "")
    .trim()
    .toLowerCase();
}

/** Normalize card/anime id to prefixed form when possible. */
export function normalizeCatalogEntryId(
  id: string | number | null | undefined,
  primaryProvider?: string | null,
): string {
  const raw = normId(id);
  if (!raw) return "";
  if (/^(al|av|kd|ah|cl)\d+$/.test(raw)) return raw;
  // Already prefixed (incl. ah + hex) — do not double-prefix.
  if (/^(al|av|kd|ah|cl)/.test(raw)) return raw;
  const mapped = ID_CANONICAL[raw];
  if (mapped) return mapped;
  if (/^\d+$/.test(raw)) {
    const p = String(primaryProvider || "").toLowerCase();
    if (p === "anilibria" || p === "aniliberty") return `al${raw}`;
    if (p === "kodik") return `kd${raw}`;
    if (p === "alloha") return `ah${raw}`;
    if (p === "collaps") return `cl${raw}`;
    if (p === "animevost") return `av${raw}`;
  }
  return raw;
}

/** Resolve a request slug to a canonical slug, or null if unchanged. */
export function resolveSlugRedirect(slug: string): string | null {
  const key = slug.trim().toLowerCase();
  if (CATALOG_SLUG_REDIRECTS[key]) return CATALOG_SLUG_REDIRECTS[key];
  // Any *-1735 Shippuuden-shaped slug → al413
  const m = key.match(/^(.*)-1735$/);
  if (m && SHIPPUUDEN_TITLE_RE.test(m[1].replace(/-/g, " "))) {
    return "naruto-shippuuden-al413";
  }
  return null;
}

export function canonicalCatalogId(
  id: string | number | null | undefined,
): string | null {
  const s = normId(id);
  if (!s) return null;
  return ID_CANONICAL[s] || null;
}

export function isSuppressedId(id: string | number | null | undefined): boolean {
  return SUPPRESSED_IDS.has(normId(id));
}

/**
 * Drop incomplete / non-canonical Shippuuden rows.
 * Always removes bare `1735`. Removes other Shippuuden TV duplicates when
 * they are not the canonical `al413` entry.
 */
export function filterSuppressedCatalogCards<
  T extends {
    id?: string | number | null;
    shikimori_id?: unknown;
    title?: string | null;
    title_en?: string | null;
    episodes_total?: number | null;
    episodes?: number | null;
    primary_provider?: string | null;
  },
>(cards: T[]): T[] {
  if (!cards.length) return cards;
  const ids = new Set(
    cards
      .map((c) => normalizeCatalogEntryId(c.id, c.primary_provider))
      .filter(Boolean),
  );
  const hasAl413 = ids.has("al413");

  return cards.filter((card) => {
    const id = normalizeCatalogEntryId(card.id, card.primary_provider);
    if (!id) return true;
    if (SUPPRESSED_IDS.has(id) || SUPPRESSED_IDS.has(normId(card.id))) return false;
    if (id === "al413") return true;

    const sid = normId(
      card.shikimori_id != null ? String(card.shikimori_id) : "",
    );
    const canonical = ID_CANONICAL[sid] || ID_CANONICAL[normId(card.id)];
    if (canonical) {
      return id === canonical;
    }

    // Title-based: hide incomplete (~58) or competing Shippuuden TV when AL is present.
    const title = `${card.title || ""} ${card.title_en || ""}`;
    if (!SHIPPUUDEN_TITLE_RE.test(title)) return true;
    const eps = Number(card.episodes_total ?? card.episodes);
    const looksMainTv = !Number.isFinite(eps) || eps >= 50;
    if (!looksMainTv) return true;
    if (hasAl413) return false;
    // No AL in this batch: still drop the known incomplete ~58-ep row shape.
    if (Number.isFinite(eps) && eps > 0 && eps < 100) return false;
    return true;
  });
}

export function filterSuppressedAnime<
  T extends {
    id?: string | number | null;
    malId?: string | number | null;
    name?: string | null;
    russian?: string | null;
    episodes?: number | null;
  },
>(items: T[]): T[] {
  if (!items.length) return items;
  const ids = new Set(
    items.map((a) => normalizeCatalogEntryId(a.id)).filter(Boolean),
  );
  const hasAl413 = ids.has("al413");

  const canonicalPresent = new Set<string>();
  for (const item of items) {
    const mal = catalogWorkMalId(item);
    if (!mal) continue;
    const canonical = ID_CANONICAL[mal];
    if (canonical && ids.has(canonical)) canonicalPresent.add(mal);
  }

  return items.filter((anime) => {
    const id = normalizeCatalogEntryId(anime.id);
    if (SUPPRESSED_IDS.has(id) || SUPPRESSED_IDS.has(normId(anime.id))) {
      return false;
    }
    if (id === "al413") return true;
    const canonical = ID_CANONICAL[normId(anime.id)];
    if (canonical && id !== canonical) return false;

    const mal = catalogWorkMalId(anime);
    if (mal && canonicalPresent.has(mal)) {
      const want = ID_CANONICAL[mal];
      if (want && id !== want) return false;
    }

    const title = `${anime.name || ""} ${anime.russian || ""}`;
    if (!SHIPPUUDEN_TITLE_RE.test(title)) return true;
    const eps = Number(anime.episodes);
    const looksMainTv = !Number.isFinite(eps) || eps >= 50;
    if (!looksMainTv) return true;
    if (hasAl413) return false;
    if (Number.isFinite(eps) && eps > 0 && eps < 100) return false;
    return true;
  });
}

/** Peer catalog ids for mainline franchise injection (excluding current). */
export function franchisePeerCatalogIds(
  catalogId: string | null | undefined,
  shikiId?: string | null,
): string[] {
  const cid = normalizeCatalogEntryId(catalogId);
  const sid = String(shikiId || "").trim();
  const bare = cid.replace(/^(al|av|kd|ah|cl)/, "");

  for (const group of FRANCHISE_MAINLINE) {
    const members = group.members.map((m) => m.toLowerCase());
    const hit =
      (cid && members.includes(cid)) ||
      (sid && group.shikiIds.includes(sid)) ||
      (bare && group.shikiIds.includes(bare));
    if (!hit) continue;
    return group.members.filter((m) => m.toLowerCase() !== cid);
  }
  return [];
}

/** Parse prefixed catalog id → provider + numeric id for lookups. */
export function parsePrefixedCatalogId(
  catalogId: string,
): { source: "anilibria" | "kodik" | "alloha" | "collaps" | "animevost"; id: string } | null {
  const m = String(catalogId)
    .trim()
    .match(/^(al|av|kd|ah|cl)(\d+)$/i);
  if (!m) return null;
  const prefix = m[1].toLowerCase();
  const source =
    prefix === "al"
      ? "anilibria"
      : prefix === "kd"
        ? "kodik"
        : prefix === "ah"
          ? "alloha"
          : prefix === "cl"
            ? "collaps"
            : "animevost";
  return { source, id: m[2] };
}
