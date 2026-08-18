import fs from "node:fs";
import path from "node:path";

export type CatalogSnapshotCard = {
  id: number | string;
  title?: string;
  title_en?: string;
  year?: number;
  type?: string | null;
  is_ongoing?: boolean;
  episodes_total?: number;
  description?: string;
  poster?: string;
  backdrop?: string;
  genres?: string[] | null;
  [key: string]: unknown;
};

const SNAPSHOT_TTL_MS = 45 * 60 * 1000;

type SnapshotFile = {
  savedAt: number;
  results: CatalogSnapshotCard[];
  meta?: Record<string, unknown>;
};

function snapshotPath() {
  return path.join(process.cwd(), "data", "catalog_snapshot.json");
}

export function rememberCatalogSnapshot(
  results: CatalogSnapshotCard[],
  meta?: Record<string, unknown>,
) {
  if (!results.length) return;
  try {
    fs.mkdirSync(path.dirname(snapshotPath()), { recursive: true });
    const payload: SnapshotFile = {
      savedAt: Date.now(),
      results,
      meta,
    };
    fs.writeFileSync(snapshotPath(), JSON.stringify(payload));
  } catch {
    /* ignore */
  }
}

export function getCachedCatalogPage(opts: {
  page: number;
  limit: number;
  maxAgeMs?: number;
}): {
  results: CatalogSnapshotCard[];
  meta?: Record<string, unknown>;
  stale: boolean;
} | null {
  try {
    const raw = fs.readFileSync(snapshotPath(), "utf8");
    const snap = JSON.parse(raw) as SnapshotFile;
    if (!snap?.results?.length || !snap.savedAt) return null;
    const age = Date.now() - snap.savedAt;
    const maxAge = opts.maxAgeMs ?? SNAPSHOT_TTL_MS * 4;
    if (age > maxAge) return null;
    const start = (opts.page - 1) * opts.limit;
    const slice = snap.results.slice(start, start + opts.limit);
    return {
      results: slice,
      meta: {
        ...(snap.meta || {}),
        total:
          (snap.meta as { total?: number } | undefined)?.total ??
          snap.results.length,
        fromSnapshot: true,
        snapshotAgeSec: Math.round(age / 1000),
      },
      stale: age > SNAPSHOT_TTL_MS,
    };
  } catch {
    return null;
  }
}

export function readCatalogSnapshot(): SnapshotFile | null {
  try {
    const raw = fs.readFileSync(snapshotPath(), "utf8");
    const snap = JSON.parse(raw) as SnapshotFile;
    if (!snap?.results?.length || !snap.savedAt) return null;
    return snap;
  } catch {
    return null;
  }
}

type CatalogIndexMem = {
  mtimeMs: number;
  results: CatalogSnapshotCard[];
};

let catalogIndexMem: CatalogIndexMem | null = null;

/** In-memory catalog snapshot — avoid re-parsing JSON on every search. */
export function getCatalogIndex(): CatalogSnapshotCard[] {
  try {
    const p = snapshotPath();
    const mtimeMs = fs.statSync(p).mtimeMs;
    if (catalogIndexMem && catalogIndexMem.mtimeMs === mtimeMs) {
      return catalogIndexMem.results;
    }
    const snap = readCatalogSnapshot();
    const results = snap?.results ?? [];
    catalogIndexMem = { mtimeMs, results };
    return results;
  } catch {
    return catalogIndexMem?.results ?? [];
  }
}
