/** Bump when terms/privacy/cookies/community/dmca materially change. Cookie: legal_ack_v{N} */
export const LEGAL_DOC_VERSION = 3;

export function legalAckCookieName(version = LEGAL_DOC_VERSION) {
  return `legal_ack_v${version}`;
}
