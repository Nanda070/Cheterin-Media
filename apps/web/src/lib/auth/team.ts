/** Public staff badges — match by email and/or username, never expose email. */

function parseList(raw: string | undefined): Set<string> {
  return new Set(
    (raw ?? "")
      .split(",")
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean),
  );
}

/** Staff emails come from env (`TEAM_BADGE_EMAILS`, comma-separated) so no addresses live in git. */
const TEAM_404_EMAILS = parseList(process.env.TEAM_BADGE_EMAILS);
const TEAM_404_USERNAMES = new Set([
  "nanda",
  "schizophrenogenic",
  "ruihui",
  "bes",
  ...parseList(process.env.TEAM_BADGE_USERNAMES),
]);

export function isTeam404Member(user: {
  email?: string | null;
  username?: string | null;
}): boolean {
  const email = user.email?.trim().toLowerCase();
  if (email && TEAM_404_EMAILS.has(email)) return true;
  const username = user.username?.trim().toLowerCase();
  if (username && TEAM_404_USERNAMES.has(username)) return true;
  return false;
}
