/** Alphabet without ambiguous 0/O/1/I — same family as invite codes. */
const ROOM_CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

/**
 * Cryptographically strong room code (default 6 chars).
 * Replaces Math.random().toString(36) so codes match invite-token entropy class.
 */
export function makeRoomCode(length = 6): string {
  const n = Math.max(4, Math.min(16, Math.floor(length)));
  const bytes = crypto.getRandomValues(new Uint8Array(n));
  let out = "";
  for (const b of bytes) out += ROOM_CODE_ALPHABET[b % ROOM_CODE_ALPHABET.length];
  return out;
}

export function roomCodeAlphabetSize(): number {
  return ROOM_CODE_ALPHABET.length;
}

export function roomCodeMinEntropyBits(length = 6): number {
  return Math.floor(Math.log2(ROOM_CODE_ALPHABET.length ** length));
}
