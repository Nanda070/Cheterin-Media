import { valqauymEnabled, valqauymKeyMatches } from "./config";

export type ByDiscordCard = {
  watching: { title: string; slug: string; episode: number } | null;
  watched_count: number;
  profile_url: string;
};

/** Returns null when the Discord id is not linked or activity is not public. */
export type ByDiscordLookup = (discordId: string) => ByDiscordCard | null;

/** Pure handler (DB lookup injected) — keeps auth/404 rules testable without SQLite. */
export function handleByDiscord(
  apiKey: string | null,
  discordId: string,
  lookup: ByDiscordLookup,
  env: Record<string, string | undefined> = process.env,
): { status: number; body: unknown } {
  if (!valqauymEnabled(env)) return { status: 404, body: { error: "not_found" } };
  if (!valqauymKeyMatches(apiKey, env)) return { status: 401, body: { error: "unauthorized" } };
  if (!/^\d{5,25}$/.test(discordId)) return { status: 404, body: { error: "not_found" } };
  const card = lookup(discordId);
  if (!card) return { status: 404, body: { error: "not_found" } };
  return { status: 200, body: card };
}
