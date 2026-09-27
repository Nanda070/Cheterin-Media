/**
 * Server-side maintenance gate (AUDIT-PLAN Phase D2).
 *
 * Problem: `site_maintenance` was only enforced client-side
 * (`components/maintenance-gate.tsx`) — a React-only check that any direct
 * `fetch`/curl/bot could bypass to keep mutating the DB while the team is
 * mid-restore/deploy. This module is the one source of truth for whether a
 * given (method, pathname) request must be blocked while maintenance is on.
 * Enforced centrally in `proxy.ts` (Next 16; replaces deprecated `middleware.ts`).
 *
 * Only *mutating* HTTP methods are gated — GET/HEAD/OPTIONS always pass so
 * reading (including the client's own status poll) keeps working.
 *
 * The client gate (`maintenance-gate.tsx`) stays UI-only: it decides what to
 * *show*. This module decides what the server *executes*.
 */
import { eq } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { siteMaintenance } from "@/lib/db/schema";
import { structuredLog } from "@/lib/observability/log";

/** HTTP methods that mutate state; only these are ever gated during maintenance. */
export const MAINTENANCE_MUTATING_METHODS: ReadonlySet<string> = new Set([
  "POST",
  "PUT",
  "PATCH",
  "DELETE",
]);

export function isMutatingMethod(method: string | undefined | null): boolean {
  return MAINTENANCE_MUTATING_METHODS.has(String(method || "").toUpperCase());
}

/**
 * Path prefixes that stay reachable for MUTATING requests even while
 * `site_maintenance` is enabled. Per AUDIT-PLAN D2: `/status`, `/admin`,
 * auth, health. Exact match or `${prefix}/...` counts as a match.
 */
export const MAINTENANCE_MUTATION_ALLOWLIST: readonly string[] = [
  // Status page (currently read-only, but stays future-proof per plan).
  "/status",
  // Admin UI + API: operators must be able to manage the site — including
  // flipping maintenance back off — while it's enabled.
  "/admin",
  "/api/admin",
  // Auth: login/register/reset/2FA pages (Server Actions post back to these
  // paths) + OAuth/passkey/OTP API routes, so people can still sign in.
  "/login",
  "/register",
  "/forgot-password",
  "/reset-password",
  "/auth",
  "/api/auth",
  // Health checks (infra probes / uptime monitors).
  "/api/health",
];

export function isMaintenanceExemptPath(pathname: string): boolean {
  return MAINTENANCE_MUTATION_ALLOWLIST.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
  );
}

export type MaintenanceState = { enabled: boolean; message: string | null };

/**
 * Reads the current maintenance flag straight from SQLite.
 *
 * Fails OPEN (treated as "not enabled") on any read error — a transient DB
 * hiccup in this gate must never itself turn into a site-wide mutation
 * outage. If SQLite is actually down, every other query will fail on its
 * own merits; this gate doesn't need to be the thing that surfaces that.
 */
export function readMaintenanceState(): MaintenanceState {
  try {
    const row = getDb()
      .select()
      .from(siteMaintenance)
      .where(eq(siteMaintenance.id, "default"))
      .get();
    return { enabled: Boolean(row?.enabled), message: row?.message || null };
  } catch (err) {
    structuredLog("error", "maintenance-gate: failed to read site_maintenance", {
      err,
      route: "maintenance-gate",
    });
    return { enabled: false, message: null };
  }
}

export const MAINTENANCE_DEFAULT_MESSAGE =
  "ChetMedia временно на обслуживании. Зайдите чуть позже.";

export type MaintenanceGateResult =
  | { blocked: false }
  | {
      blocked: true;
      status: number;
      body: { error: string; message: string };
      retryAfterSec: number;
    };

/**
 * Central policy: should this (method, pathname) request be rejected right
 * now because the site is in maintenance mode?
 *
 * Pure when `state` is passed (unit tests). Production callers omit `state`
 * so the live SQLite flag is read via `readMaintenanceState()`.
 */
export function requireMaintenanceAllowed(
  method: string | undefined | null,
  pathname: string,
  state?: MaintenanceState,
): MaintenanceGateResult {
  if (!isMutatingMethod(method)) return { blocked: false };
  if (isMaintenanceExemptPath(pathname)) return { blocked: false };

  const current = state ?? readMaintenanceState();
  if (!current.enabled) return { blocked: false };

  return {
    blocked: true,
    status: 503,
    retryAfterSec: 60,
    body: {
      error: "maintenance",
      message: current.message || MAINTENANCE_DEFAULT_MESSAGE,
    },
  };
}
