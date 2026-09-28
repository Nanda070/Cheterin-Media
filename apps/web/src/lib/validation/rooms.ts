import { z } from "zod";
import { episodeBoundSchema, optionalEpisodeBoundSchema } from "./bounds";
import { shikimoriIdSchema } from "./common";

const roomCodeSchema = z.string().trim().min(1).max(16);
const optionalNick = z.string().trim().max(64).optional();
const optionalMemberToken = z.string().trim().min(1).max(512).optional();

/** POST /api/rooms — create a watch party room. */
export const roomPostCreateBodySchema = z.object({
  slug: z.string().trim().min(1).max(500),
  title: z.string().trim().min(1).max(500),
  shikimoriId: shikimoriIdSchema,
  episode: optionalEpisodeBoundSchema.optional(),
  hostName: z.string().trim().max(64).optional(),
});

export type RoomPostCreateBody = z.infer<typeof roomPostCreateBodySchema>;

/** POST /api/rooms/join — claim membership (session or signed guest nick token). */
export const roomJoinBodySchema = z.object({
  code: roomCodeSchema,
  nickname: z.string().trim().max(64).optional(),
});

export type RoomJoinBody = z.infer<typeof roomJoinBodySchema>;

/** PATCH /api/rooms — host sync, chat, queue, cinema/silent toggles. */
export const roomPatchCinemaSchema = z.object({
  code: roomCodeSchema,
  action: z.literal("cinema"),
  cinemaMode: z.boolean().optional(),
  hostName: optionalNick,
  sender: optionalNick,
  memberToken: optionalMemberToken,
});

export const roomPatchSilentSchema = z.object({
  code: roomCodeSchema,
  action: z.literal("silent"),
  silentChat: z.boolean().optional(),
  hostName: optionalNick,
  sender: optionalNick,
  memberToken: optionalMemberToken,
});

export const roomPatchReactSchema = z.object({
  code: roomCodeSchema,
  action: z.literal("react"),
  emoji: z.string().trim().max(32).optional(),
  sender: optionalNick,
  memberToken: optionalMemberToken,
});

export const roomPatchQueueAddSchema = z.object({
  code: roomCodeSchema,
  action: z.literal("queue_add"),
  slug: z.string().trim().min(1).max(500),
  title: z.string().trim().min(1).max(500),
  shikimoriId: shikimoriIdSchema,
  episode: optionalEpisodeBoundSchema.optional(),
  memberToken: optionalMemberToken,
});

export const roomPatchQueueRemoveSchema = z.object({
  code: roomCodeSchema,
  action: z.literal("queue_remove"),
  queueId: z.string().trim().min(1).max(128),
  memberToken: optionalMemberToken,
});

export const roomPatchQueuePlaySchema = z.object({
  code: roomCodeSchema,
  action: z.literal("queue_play"),
  hostName: optionalNick,
  sender: optionalNick,
  memberToken: optionalMemberToken,
});

export const roomPatchActionBodySchema = z.discriminatedUnion("action", [
  roomPatchCinemaSchema,
  roomPatchSilentSchema,
  roomPatchReactSchema,
  roomPatchQueueAddSchema,
  roomPatchQueueRemoveSchema,
  roomPatchQueuePlaySchema,
]);

/** Playback sync + chat when `action` is omitted or empty. */
export const roomPatchSyncBodySchema = z.object({
  code: roomCodeSchema,
  playing: z.boolean().optional(),
  currentTime: z.number().finite().optional(),
  episode: episodeBoundSchema.optional(),
  message: z.string().max(2000).optional(),
  sender: optionalNick,
  hostName: optionalNick,
  memberToken: optionalMemberToken,
});

const roomPatchKnownActions = [
  "cinema",
  "silent",
  "react",
  "queue_add",
  "queue_remove",
  "queue_play",
] as const;

/** Unknown `action` values fall through to playback/chat handling in the route. */
export const roomPatchFallbackBodySchema = z
  .object({
    code: roomCodeSchema,
    action: z.string().trim().min(1).max(64),
    playing: z.boolean().optional(),
    currentTime: z.number().finite().optional(),
    episode: episodeBoundSchema.optional(),
    message: z.string().max(2000).optional(),
    sender: optionalNick,
    hostName: optionalNick,
    memberToken: optionalMemberToken,
  })
  .refine(
    (data) =>
      !roomPatchKnownActions.includes(
        data.action as (typeof roomPatchKnownActions)[number],
      ),
    { message: "Use a dedicated action schema", path: ["action"] },
  );

export const roomPatchBodySchema = z.union([
  roomPatchActionBodySchema,
  roomPatchSyncBodySchema,
  roomPatchFallbackBodySchema,
]);

export type RoomPatchBody = z.infer<typeof roomPatchBodySchema>;
export type RoomPatchCinema = z.infer<typeof roomPatchCinemaSchema>;
export type RoomPatchSilent = z.infer<typeof roomPatchSilentSchema>;
export type RoomPatchReact = z.infer<typeof roomPatchReactSchema>;
export type RoomPatchQueueAdd = z.infer<typeof roomPatchQueueAddSchema>;
export type RoomPatchQueueRemove = z.infer<typeof roomPatchQueueRemoveSchema>;

/** POST /api/rooms/social */
export const roomSocialVoteSchema = z.object({
  code: roomCodeSchema,
  action: z.literal("vote"),
  queueItemId: z.string().trim().min(1).max(128),
  voterKey: z.string().trim().max(64).optional(),
  memberToken: optionalMemberToken,
});

export const roomSocialSetRolesSchema = z.object({
  code: roomCodeSchema,
  action: z.literal("set_roles"),
  rolesJson: z.string().max(4000),
  memberToken: optionalMemberToken,
});

export const roomSocialSetVisibilitySchema = z.object({
  code: roomCodeSchema,
  action: z.literal("set_visibility"),
  visibility: z.enum(["public", "friends", "followers"]),
  memberToken: optionalMemberToken,
});

export const roomSocialReactionHighlightSchema = z.object({
  code: roomCodeSchema,
  action: z.literal("reaction_highlight"),
  emoji: z.string().max(8).optional(),
  atSec: z.number().finite().optional(),
  memberToken: optionalMemberToken,
});

export const roomSocialTimecodeChatSchema = z.object({
  code: roomCodeSchema,
  action: z.literal("timecode_chat"),
  body: z.string().trim().min(1).max(400),
  sender: z.string().trim().max(32).optional(),
  atSec: z.number().finite().optional(),
  memberToken: optionalMemberToken,
});

export const roomSocialCatchUpSchema = z.object({
  code: roomCodeSchema,
  action: z.literal("catch_up"),
  memberToken: optionalMemberToken,
});

export const roomSocialQueueVotesSchema = z.object({
  code: roomCodeSchema,
  action: z.literal("queue_votes"),
  memberToken: optionalMemberToken,
});

export const roomSocialPostBodySchema = z.discriminatedUnion("action", [
  roomSocialVoteSchema,
  roomSocialSetRolesSchema,
  roomSocialSetVisibilitySchema,
  roomSocialReactionHighlightSchema,
  roomSocialTimecodeChatSchema,
  roomSocialCatchUpSchema,
  roomSocialQueueVotesSchema,
]);

export type RoomSocialPostBody = z.infer<typeof roomSocialPostBodySchema>;

/** POST /api/rooms/mute */
export const roomMutePostBodySchema = z.object({
  code: roomCodeSchema,
  nickname: z.string().trim().min(1).max(64),
  unmute: z.boolean().optional(),
});

export type RoomMutePostBody = z.infer<typeof roomMutePostBodySchema>;

/** POST /api/rooms/invite — host creates invite. */
export const roomInviteCreateBodySchema = z.object({
  roomCode: roomCodeSchema,
  hostName: z.string().trim().max(64).optional(),
  maxUses: z.number().int().positive().max(1000).optional(),
});

export type RoomInviteCreateBody = z.infer<typeof roomInviteCreateBodySchema>;

/** PUT /api/rooms/invite — guest redeems invite. */
export const roomInviteRedeemBodySchema = z.object({
  code: z.string().trim().min(1).max(32),
  displayName: z.string().trim().max(32).optional(),
});

export type RoomInviteRedeemBody = z.infer<typeof roomInviteRedeemBodySchema>;
