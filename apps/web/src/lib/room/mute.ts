/** Normalize room chat nicknames for mute matching (case-insensitive). */
export function normalizeRoomNickname(raw: string): string {
  return raw.trim().toLowerCase().slice(0, 40);
}
