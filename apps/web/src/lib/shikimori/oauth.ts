import { eq } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { shikimoriOauthTokens, users } from "@/lib/db/schema";
import { getShikimoriRedirectUri } from "@/lib/site-url";

const SHIKIMORI_OAUTH = "https://shikimori.one/oauth";
const SHIKIMORI_REST = "https://shikimori.one/api";
const DEFAULT_UA =
  process.env.SHIKIMORI_USER_AGENT ||
  "ChetMedia/0.1 (local; https://chetmedia.com; support@chetmedia.com)";

export function shikimoriOAuthConfigured(): boolean {
  return Boolean(
    (process.env.SHIKIMORI_OAUTH_CLIENT_ID || "").trim() &&
      (process.env.SHIKIMORI_OAUTH_CLIENT_SECRET || "").trim(),
  );
}

export function getShikimoriOAuthClientId(): string | null {
  const id = (process.env.SHIKIMORI_OAUTH_CLIENT_ID || "").trim();
  return id || null;
}

export function buildShikimoriAuthorizeUrl(state: string): string {
  const clientId = getShikimoriOAuthClientId();
  if (!clientId) throw new Error("oauth_not_configured");
  const url = new URL(`${SHIKIMORI_OAUTH}/authorize`);
  url.searchParams.set("client_id", clientId);
  url.searchParams.set("redirect_uri", getShikimoriRedirectUri());
  url.searchParams.set("response_type", "code");
  url.searchParams.set("state", state);
  return url.toString();
}

export async function exchangeShikimoriCode(code: string): Promise<{
  access_token: string;
  refresh_token?: string;
  expires_in?: number;
}> {
  const clientId = getShikimoriOAuthClientId();
  const clientSecret = (process.env.SHIKIMORI_OAUTH_CLIENT_SECRET || "").trim();
  if (!clientId || !clientSecret) throw new Error("oauth_not_configured");

  const res = await fetch(`${SHIKIMORI_OAUTH}/token`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "authorization_code",
      client_id: clientId,
      client_secret: clientSecret,
      code,
      redirect_uri: getShikimoriRedirectUri(),
    }),
  });
  if (!res.ok) throw new Error("token_exchange_failed");
  return (await res.json()) as {
    access_token: string;
    refresh_token?: string;
    expires_in?: number;
  };
}

export async function fetchShikimoriMe(accessToken: string): Promise<{
  id: number;
  nickname: string;
}> {
  const res = await fetch(`${SHIKIMORI_REST}/users/whoami`, {
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "User-Agent": DEFAULT_UA,
    },
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) throw new Error("whoami_failed");
  const json = (await res.json()) as { id?: number; nickname?: string };
  if (typeof json.id !== "number") throw new Error("whoami_invalid");
  return { id: json.id, nickname: json.nickname || String(json.id) };
}

export function saveShikimoriOAuthForUser(
  userId: string,
  shikimoriUserId: number,
  nickname: string,
  tokens: { access_token: string; refresh_token?: string; expires_in?: number },
) {
  const db = getDb();
  const now = new Date();
  const expiresAt =
    typeof tokens.expires_in === "number"
      ? new Date(now.getTime() + tokens.expires_in * 1000)
      : null;

  const existing = db
    .select()
    .from(shikimoriOauthTokens)
    .where(eq(shikimoriOauthTokens.userId, userId))
    .get();

  if (existing) {
    db.update(shikimoriOauthTokens)
      .set({
        shikimoriUserId,
        accessToken: tokens.access_token,
        refreshToken: tokens.refresh_token || existing.refreshToken,
        expiresAt,
        updatedAt: now,
      })
      .where(eq(shikimoriOauthTokens.userId, userId))
      .run();
  } else {
    db.insert(shikimoriOauthTokens)
      .values({
        userId,
        shikimoriUserId,
        accessToken: tokens.access_token,
        refreshToken: tokens.refresh_token || null,
        expiresAt,
        createdAt: now,
        updatedAt: now,
      })
      .run();
  }

  db.update(users)
    .set({
      shikimoriUserId,
      shikimoriUsername: nickname,
      updatedAt: now,
    })
    .where(eq(users.id, userId))
    .run();
}

async function refreshShikimoriToken(userId: string, refreshToken: string): Promise<string | null> {
  const clientId = getShikimoriOAuthClientId();
  const clientSecret = (process.env.SHIKIMORI_OAUTH_CLIENT_SECRET || "").trim();
  if (!clientId || !clientSecret) return null;
  try {
    const res = await fetch(`${SHIKIMORI_OAUTH}/token`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        grant_type: "refresh_token",
        client_id: clientId,
        client_secret: clientSecret,
        refresh_token: refreshToken,
      }),
    });
    if (!res.ok) return null;
    const tokens = (await res.json()) as {
      access_token?: string;
      refresh_token?: string;
      expires_in?: number;
    };
    if (!tokens.access_token) return null;
    const now = new Date();
    const expiresAt =
      typeof tokens.expires_in === "number"
        ? new Date(now.getTime() + tokens.expires_in * 1000)
        : new Date(now.getTime() + 86_400_000);
    const existing = getDb()
      .select()
      .from(shikimoriOauthTokens)
      .where(eq(shikimoriOauthTokens.userId, userId))
      .get();
    getDb()
      .update(shikimoriOauthTokens)
      .set({
        accessToken: tokens.access_token,
        refreshToken: tokens.refresh_token || existing?.refreshToken || refreshToken,
        expiresAt,
        updatedAt: now,
      })
      .where(eq(shikimoriOauthTokens.userId, userId))
      .run();
    return tokens.access_token;
  } catch {
    return null;
  }
}

/** Valid access token, refreshing when expired. Returns null if unlink is required. */
export async function getShikimoriAccessToken(userId: string): Promise<string | null> {
  const row = getDb()
    .select()
    .from(shikimoriOauthTokens)
    .where(eq(shikimoriOauthTokens.userId, userId))
    .get();
  if (!row?.accessToken) return null;
  const skewMs = 60_000;
  if (row.expiresAt && row.expiresAt.getTime() < Date.now() + skewMs) {
    if (!row.refreshToken) return null;
    return refreshShikimoriToken(userId, row.refreshToken);
  }
  return row.accessToken;
}

export async function isShikimoriLinked(userId: string): Promise<boolean> {
  return Boolean(await getShikimoriAccessToken(userId));
}
