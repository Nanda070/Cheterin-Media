/** Client-side storage for signed room member tokens (backup for HttpOnly cookie). */
const MEMBER_TOKEN_PREFIX = "chetmedia.roomMember.";

export function roomMemberTokenKey(code: string) {
  return `${MEMBER_TOKEN_PREFIX}${String(code || "").toUpperCase()}`;
}

export function saveRoomMemberToken(code: string, token: string) {
  if (typeof window === "undefined") return;
  try {
    sessionStorage.setItem(roomMemberTokenKey(code), token);
  } catch {
    /* ignore quota / private mode */
  }
}

export function readRoomMemberToken(code: string): string | null {
  if (typeof window === "undefined") return null;
  try {
    return sessionStorage.getItem(roomMemberTokenKey(code));
  } catch {
    return null;
  }
}
