import { eq } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { users } from "@/lib/db/schema";
import {
  VALQAUYM_CHECK_TTL_MS,
  VALQAUYM_TIMEOUT_MS,
  valqauymConfig,
} from "./config";

export type ValqauymStatus = { member: boolean; admin: boolean };
const NONE: ValqauymStatus = { member: false, admin: false };

type FetchLike = (url: string, init: RequestInit) => Promise<Response>;

/**
 * Ask Val Qauym about one Discord id. Any failure (flag off, no key, timeout,
 * non-2xx, bad JSON) → no membership — never "last known".
 */
export async function fetchValqauymStatus(
  discordId: string,
  opts: { env?: Record<string, string | undefined>; fetchImpl?: FetchLike } = {},
): Promise<{ ok: boolean; status: ValqauymStatus }> {
  const cfg = valqauymConfig(opts.env);
  if (!cfg.enabled || !cfg.apiKey || !/^\d{5,25}$/.test(discordId)) {
    return { ok: false, status: NONE };
  }
  const doFetch = opts.fetchImpl ?? fetch;
  try {
    const res = await doFetch(
      `${cfg.apiUrl}/api/integrations/chetmedia/member/${encodeURIComponent(discordId)}`,
      {
        method: "GET",
        headers: { "X-Api-Key": cfg.apiKey, Accept: "application/json" },
        signal: AbortSignal.timeout(VALQAUYM_TIMEOUT_MS),
        cache: "no-store",
      },
    );
    if (!res.ok) return { ok: false, status: NONE };
    const data = (await res.json()) as Partial<ValqauymStatus>;
    const member = data.member === true;
    // Admin implies membership; ignore admin=true on a non-member payload.
    return { ok: true, status: { member, admin: member && data.admin === true } };
  } catch {
    return { ok: false, status: NONE };
  }
}

type UserRow = {
  id: string;
  discordId: string | null;
  valqauymCheckedAt: Date | null;
};

/** Re-check at most once per 10 minutes (force on Discord login). */
export async function refreshValqauymMembership(
  user: UserRow,
  opts: { force?: boolean; now?: Date; fetchImpl?: FetchLike } = {},
) {
  if (!valqauymConfig().enabled) return;
  const now = opts.now ?? new Date();
  if (
    !opts.force &&
    user.valqauymCheckedAt &&
    now.getTime() - user.valqauymCheckedAt.getTime() < VALQAUYM_CHECK_TTL_MS
  ) {
    return;
  }
  const { status } = user.discordId
    ? await fetchValqauymStatus(user.discordId, { fetchImpl: opts.fetchImpl })
    : { status: NONE };
  getDb()
    .update(users)
    .set({
      valqauymMember: status.member,
      valqauymAdmin: status.admin,
      valqauymCheckedAt: now,
    })
    .where(eq(users.id, user.id))
    .run();
}

/** Effective flags: everything is off while the integration is disabled. */
export function valqauymView(
  user: { valqauymMember: boolean; valqauymAdmin: boolean; discordId: string | null },
  env?: Record<string, string | undefined>,
): ValqauymStatus {
  if (!valqauymConfig(env).enabled || !user.discordId) return NONE;
  return { member: Boolean(user.valqauymMember), admin: Boolean(user.valqauymAdmin) };
}
