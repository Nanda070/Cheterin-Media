import { migration001Baseline } from "./001_baseline";
import { migration002RoomMembers } from "./002_room_members";
import type { Migration } from "./types";

/**
 * Ordered list of schema migrations. Append new files — never reorder or rename
 * applied ids. Prefer small additive `002_*` over editing `001_baseline`.
 */
export const MIGRATIONS: readonly Migration[] = [
  migration001Baseline,
  migration002RoomMembers,
];

export type { Migration };
