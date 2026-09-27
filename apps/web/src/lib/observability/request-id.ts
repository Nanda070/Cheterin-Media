/**
 * Request ID helpers (AUDIT backlog: error tracking / correlation).
 *
 * Header: `x-request-id`. Accept a client/proxy value when it looks safe;
 * otherwise mint a UUID. Wired in `src/proxy.ts` onto request + response.
 */

export const REQUEST_ID_HEADER = "x-request-id";

/** Max length for an inbound request id (reject oversized junk). */
export const REQUEST_ID_MAX_LEN = 128;

/**
 * Safe inbound shape: UUID-ish / opaque tokens used by CF, nginx, clients.
 * Letters, digits, `_`, `-`, `.` only.
 */
const SAFE_REQUEST_ID = /^[A-Za-z0-9._-]{8,128}$/;

export function isValidRequestId(value: string | null | undefined): boolean {
  if (!value) return false;
  const trimmed = value.trim();
  if (trimmed.length < 8 || trimmed.length > REQUEST_ID_MAX_LEN) return false;
  return SAFE_REQUEST_ID.test(trimmed);
}

/** Mint a new correlation id (crypto UUID). */
export function createRequestId(): string {
  return crypto.randomUUID();
}

/**
 * Prefer a valid inbound `x-request-id`; otherwise create one.
 */
export function resolveRequestId(incoming: string | null | undefined): string {
  const trimmed = incoming?.trim() || "";
  if (isValidRequestId(trimmed)) return trimmed;
  return createRequestId();
}

export type HeaderGetter = {
  get(name: string): string | null;
};

/** Read request id from Headers / Next headers() / Request.headers. */
export function getRequestIdFromHeaders(headers: HeaderGetter): string {
  return resolveRequestId(headers.get(REQUEST_ID_HEADER));
}

/** Convenience for Route Handlers that already have a Request. */
export function getRequestId(req: Request): string {
  return getRequestIdFromHeaders(req.headers);
}
