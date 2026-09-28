import type { Migration } from "./types";

/** Phase B: join roster for room chat/queue/react membership. */
export const migration002RoomMembers: Migration = {
  id: "002_room_members",
  description: "room_members join roster for membership tokens",
  up(sqlite) {
    sqlite.exec(`
      CREATE TABLE IF NOT EXISTS room_members (
        id TEXT PRIMARY KEY NOT NULL,
        room_id TEXT NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
        member_id TEXT NOT NULL,
        user_id TEXT,
        nickname TEXT NOT NULL,
        joined_at INTEGER NOT NULL,
        last_seen_at INTEGER NOT NULL
      );
      CREATE UNIQUE INDEX IF NOT EXISTS room_members_room_member
        ON room_members (room_id, member_id);
      CREATE INDEX IF NOT EXISTS room_members_room_id
        ON room_members (room_id);
    `);
  },
};
