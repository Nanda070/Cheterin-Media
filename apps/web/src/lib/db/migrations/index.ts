import { migration001Baseline } from "./001_baseline";
import { migration002RoomMembers } from "./002_room_members";
import { migration003TitleEpisodeSpans } from "./003_title_episode_spans";
import { migration004TitleEpisodeSpansKey } from "./004_title_episode_spans_key";
import { migration005RoomSync } from "./005_room_sync";
import { migration007PublicApiKeyLifecycle } from "./007_public_api_key_lifecycle";
import { migration008Valqauym } from "./008_valqauym";
import { migration009RoomMediaDuration } from "./009_room_media_duration";
import type { Migration } from "./types";

/**
 * Ordered list of schema migrations. Append new files — never reorder or rename
 * applied ids. Prefer small additive `002_*` over editing `001_baseline`.
 */
export const MIGRATIONS: readonly Migration[] = [
  migration001Baseline,
  migration002RoomMembers,
  migration003TitleEpisodeSpans,
  migration004TitleEpisodeSpansKey,
  migration005RoomSync,
  migration007PublicApiKeyLifecycle,
  migration008Valqauym,
  migration009RoomMediaDuration,
];

export type { Migration };
