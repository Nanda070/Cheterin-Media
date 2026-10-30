import { VALQAUYM_COMMUNITY } from "./config";

/** Panel may act only on rows explicitly tagged community = "valqauym". */
export function isValqauymScoped(row: { community?: string | null } | null | undefined): boolean {
  return row?.community === VALQAUYM_COMMUNITY;
}

/** Comment hold is allowed only for authors who are (effective) Val Qauym members. */
export function canHoldComment(author: { member: boolean } | null | undefined): boolean {
  return Boolean(author?.member);
}
