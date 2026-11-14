import { parseCatalogSlug } from "@/lib/anicli/client";
import { loadAnimeTitle } from "@/lib/anime/load-title";
import { resolveSlugRedirect } from "@/lib/catalog/aliases";
import { recoverCanonicalSlugFromDeadProvider } from "@/lib/catalog/recover-anilibria";

/**
 * Pre-render existence check for `/anime/[slug]`, run from `proxy.ts`.
 *
 * The page sits under `loading.tsx` Suspense boundaries, so its own
 * `notFound()` fires after streaming started and can only emit
 * `<meta name="robots" content="noindex">` with HTTP 200 (soft 404).
 * Next's guidance: decide before the body streams — so proxy asks this.
 *
 * Mirrors the page's decision exactly (alias redirect → load → dead-provider
 * recovery) so proxy never 404s something the page would render, and issues
 * the page's redirects as real 308s. Fail-open: timeouts / errors → `found`.
 */

const FOUND_TTL_MS = 60 * 60 * 1000;
// Short: a bridge outage also looks like "missing" and must heal quickly.
const MISSING_TTL_MS = 2 * 60 * 1000;
const CHECK_TIMEOUT_MS = 8000;
const MAX_ENTRIES = 5000;

/** `found` → render; `redirect` → 308 to `to`; `missing` → 404. */
export type AnimeSlugStatus =
  | { kind: "found" }
  | { kind: "redirect"; to: string }
  | { kind: "missing" };

const FOUND: AnimeSlugStatus = { kind: "found" };

const results = new Map<string, { status: AnimeSlugStatus; at: number }>();
const inflight = new Map<string, Promise<AnimeSlugStatus>>();

async function decide(slug: string): Promise<AnimeSlugStatus> {
  const redirected = resolveSlugRedirect(slug);
  if (redirected && redirected !== slug) return { kind: "redirect", to: redirected };

  if (await loadAnimeTitle(slug)) return FOUND;

  // Dead provider id in the URL — the page would recover a live slug.
  const parsed = parseCatalogSlug(slug);
  if (parsed && parsed.source !== "shikimori") {
    const recovered = await recoverCanonicalSlugFromDeadProvider({
      titleHint: parsed.titleHint,
      deadSlug: slug,
    });
    if (recovered && recovered.slug !== slug) {
      return { kind: "redirect", to: recovered.slug };
    }
  }
  return { kind: "missing" };
}

function remember(slug: string, status: AnimeSlugStatus) {
  if (results.size >= MAX_ENTRIES) {
    // Map keeps insertion order — drop the oldest tenth.
    let drop = Math.ceil(MAX_ENTRIES / 10);
    for (const key of results.keys()) {
      results.delete(key);
      if (--drop <= 0) break;
    }
  }
  results.set(slug, { status, at: Date.now() });
}

/**
 * Decide before rendering. `missing` only when the title is definitely gone;
 * timeouts / errors return `found` so the page decides as before.
 */
export async function animeSlugStatus(slug: string): Promise<AnimeSlugStatus> {
  const hit = results.get(slug);
  if (hit) {
    const ttl = hit.status.kind === "missing" ? MISSING_TTL_MS : FOUND_TTL_MS;
    if (Date.now() - hit.at < ttl) return hit.status;
    results.delete(slug);
  }

  const pending = inflight.get(slug);
  if (pending) return pending;

  const job = (async () => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const timeout = new Promise<"timeout">((resolve) => {
        timer = setTimeout(() => resolve("timeout"), CHECK_TIMEOUT_MS);
      });
      const outcome = await Promise.race([decide(slug), timeout]);
      if (outcome === "timeout") return FOUND; // fail-open, not cached
      remember(slug, outcome);
      return outcome;
    } catch {
      return FOUND; // fail-open, not cached
    } finally {
      if (timer) clearTimeout(timer);
      inflight.delete(slug);
    }
  })();

  inflight.set(slug, job);
  return job;
}
