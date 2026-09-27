/** Public staff badges — match by email and/or username, never expose email. */
const TEAM_404_EMAILS = new Set(["turkapahf@gmail.com"]);
const TEAM_404_USERNAMES = new Set([
  "nanda",
  "schizophrenogenic",
  "ruihui",
  "bes",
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
