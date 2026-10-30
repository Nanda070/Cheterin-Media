import type { Migration } from "./types";

/**
 * Watch Party sync (2026-10): server-anchored playback state, chat revision
 * for SSE change detection, host heartbeat, and mutes keyed by member/user id
 * instead of a free-text nickname.
 */
export const migration005RoomSync: Migration = {
  id: "005_room_sync",
  description: "rooms sync anchor/provider/voice/rate/chat_revision/host_seen/queue_open; room_mutes member_id/user_id",
  up(sqlite) {
    sqlite.exec(`
      ALTER TABLE rooms ADD COLUMN sync_at_ms INTEGER;
      ALTER TABLE rooms ADD COLUMN provider TEXT;
      ALTER TABLE rooms ADD COLUMN voice TEXT;
      ALTER TABLE rooms ADD COLUMN rate REAL NOT NULL DEFAULT 1;
      ALTER TABLE rooms ADD COLUMN chat_revision INTEGER NOT NULL DEFAULT 0;
      ALTER TABLE rooms ADD COLUMN host_seen_at_ms INTEGER;
      ALTER TABLE rooms ADD COLUMN queue_open INTEGER NOT NULL DEFAULT 0;
      ALTER TABLE room_mutes ADD COLUMN member_id TEXT;
      ALTER TABLE room_mutes ADD COLUMN user_id TEXT;
      CREATE INDEX IF NOT EXISTS room_mutes_room_member
        ON room_mutes (room_id, member_id);
    `);
  },
  down(sqlite) {
    sqlite.exec(`
      DROP INDEX IF EXISTS room_mutes_room_member;
      ALTER TABLE room_mutes DROP COLUMN user_id;
      ALTER TABLE room_mutes DROP COLUMN member_id;
      ALTER TABLE rooms DROP COLUMN queue_open;
      ALTER TABLE rooms DROP COLUMN host_seen_at_ms;
      ALTER TABLE rooms DROP COLUMN chat_revision;
      ALTER TABLE rooms DROP COLUMN rate;
      ALTER TABLE rooms DROP COLUMN voice;
      ALTER TABLE rooms DROP COLUMN provider;
      ALTER TABLE rooms DROP COLUMN sync_at_ms;
    `);
  },
};
