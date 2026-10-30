import type { Migration } from "./types";

/** Host-reported media length; used for «досмотрел 80 %». */
export const migration009RoomMediaDuration: Migration = {
  id: "009_room_media_duration",
  description: "rooms.media_duration_sec",
  up(sqlite) {
    const cols = sqlite.prepare("PRAGMA table_info(rooms)").all() as Array<{ name: string }>;
    if (!cols.some((c) => c.name === "media_duration_sec")) {
      sqlite.exec("ALTER TABLE rooms ADD COLUMN media_duration_sec INTEGER");
    }
  },
};
