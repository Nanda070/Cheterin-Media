/** Bump when terms/privacy/community/dmca materially change. Cookie: legal_ack_v{N} */
export const LEGAL_DOC_VERSION = 2;

export function legalAckCookieName(version = LEGAL_DOC_VERSION) {
  return `legal_ack_v${version}`;
}
