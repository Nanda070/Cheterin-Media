/** Guest host claim for rooms without hostId (persists across tabs). */
const HOST_CLAIM_PREFIX = "chetmedia.roomHost.";

export function roomHostClaimKey(code: string) {
  return `${HOST_CLAIM_PREFIX}${String(code || "").toUpperCase()}`;
}

export function saveRoomHostClaim(code: string, hostName: string) {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(roomHostClaimKey(code), hostName);
  } catch {
    /* ignore quota / private mode */
  }
}

export function readRoomHostClaim(code: string): string | null {
  if (typeof window === "undefined") return null;
  try {
    return localStorage.getItem(roomHostClaimKey(code));
  } catch {
    return null;
  }
}

/**
 * Client host check.
 * Logged-in rooms: trust API `isHost` (session vs room.hostId).
 * Guest rooms (no hostId): match localStorage claim to room.hostName.
 */
export function resolveClientIsHost(opts: {
  code: string;
  hostId: string | null | undefined;
  hostName: string;
  apiIsHost?: boolean;
}): boolean {
  if (opts.apiIsHost) return true;
  if (opts.hostId) return false;
  const claim = readRoomHostClaim(opts.code);
  return Boolean(claim && claim === opts.hostName);
}
