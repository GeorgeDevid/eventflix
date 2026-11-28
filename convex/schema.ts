/**
 * Eventflix data model. Times are epoch milliseconds; `_creationTime` is each row's created-at.
 * Only the Next.js server talks to Convex (see convex/lib.ts), so no table is readable from browsers.
 */
import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";

export const role = v.union(v.literal("OWNER"), v.literal("ADMIN"), v.literal("MEMBER"), v.literal("VIEWER"));
export const userStatus = v.union(v.literal("ACTIVE"), v.literal("DISABLED"));
export const visibility = v.union(v.literal("PUBLIC"), v.literal("PRIVATE"));
export const mediaType = v.union(v.literal("PHOTO"), v.literal("VIDEO"));
export const mediaStatus = v.union(
  v.literal("UPLOADING"),
  v.literal("PROCESSING"),
  v.literal("READY"),
  v.literal("FAILED"),
);

export default defineSchema({
  users: defineTable({
    name: v.string(),
    email: v.string(),
    passwordHash: v.optional(v.string()), // argon2id; missing until the invite is accepted
    role,
    avatarKey: v.optional(v.string()),
    status: userStatus,
    lastLoginAt: v.optional(v.number()),
  }).index("by_email", ["email"]),

  sessions: defineTable({
    tokenHash: v.string(), // sha256 of the cookie token
    userId: v.id("users"),
    expiresAt: v.number(),
    userAgent: v.optional(v.string()),
  })
    .index("by_tokenHash", ["tokenHash"])
    .index("by_userId", ["userId"]),

  passwordResets: defineTable({
    userId: v.id("users"),
    tokenHash: v.string(),
    expiresAt: v.number(), // 1 hour
    usedAt: v.optional(v.number()),
  }).index("by_tokenHash", ["tokenHash"]),

  loginAttempts: defineTable({
    email: v.string(),
    ip: v.optional(v.string()),
    succeeded: v.boolean(),
    at: v.number(),
  }).index("by_email_at", ["email", "at"]),

  invites: defineTable({
    email: v.string(),
    role,
    tokenHash: v.string(), // only a hash of the single-use token
    invitedById: v.id("users"),
    eventId: v.optional(v.id("events")),
    expiresAt: v.number(), // 7 days after creation
    acceptedAt: v.optional(v.number()),
  })
    .index("by_tokenHash", ["tokenHash"])
    .index("by_email", ["email"]),

  events: defineTable({
    title: v.string(),
    slug: v.string(),
    startDate: v.optional(v.number()),
    endDate: v.optional(v.number()),
    coverMediaId: v.optional(v.id("mediaItems")),
    heroMediaId: v.optional(v.id("mediaItems")),
    isFeatured: v.boolean(),
    createdById: v.id("users"),
  }).index("by_slug", ["slug"]),

  functions: defineTable({
    eventId: v.id("events"),
    name: v.string(),
    date: v.optional(v.number()),
    sortOrder: v.number(),
  }).index("by_event", ["eventId", "sortOrder"]),

  albums: defineTable({
    ownerId: v.id("users"),
    eventId: v.id("events"),
    functionId: v.optional(v.id("functions")),
    title: v.string(),
    description: v.optional(v.string()),
    visibility, // new albums start Private
    coverMediaId: v.optional(v.id("mediaItems")),
    itemCount: v.number(),
    videoCount: v.optional(v.number()), // counted with itemCount; missing means 0
    bytesTotal: v.number(),
    allowDownload: v.boolean(),
    deletedAt: v.optional(v.number()), // soft delete: 30-day trash
    hiddenAt: v.optional(v.number()), // an admin hid this Public album from the family (EF-303)
    hiddenById: v.optional(v.id("users")),
  })
    .index("by_owner", ["ownerId"])
    .index("by_visibility_event", ["visibility", "eventId"]),

  mediaItems: defineTable({
    albumId: v.id("albums"),
    uploaderId: v.id("users"),
    type: mediaType,
    originalKey: v.string(), // originals/{albumId}/{mediaId}.{ext}
    displayKey: v.optional(v.string()),
    thumbKey: v.optional(v.string()),
    posterKey: v.optional(v.string()),
    hlsKey: v.optional(v.string()),
    width: v.optional(v.number()),
    height: v.optional(v.number()),
    durationSec: v.optional(v.number()),
    bytes: v.number(),
    takenAt: v.optional(v.number()),
    sha256: v.optional(v.string()), // "fp1:<hex>" quick fingerprint from the browser (EF-124)
    status: mediaStatus,
    sortAt: v.optional(v.number()), // taken time, else upload time; set when READY (Library order)
  })
    .index("by_album", ["albumId"])
    .index("by_status_sortAt", ["status", "sortAt"])
    .index("by_album_sha256", ["albumId", "sha256"])
    .index("by_originalKey", ["originalKey"]),

  tags: defineTable({ name: v.string() }).index("by_name", ["name"]),

  albumTags: defineTable({ albumId: v.id("albums"), tagId: v.id("tags") })
    .index("by_album", ["albumId"])
    .index("by_tag", ["tagId"]),

  watchProgress: defineTable({
    userId: v.id("users"),
    mediaId: v.id("mediaItems"),
    positionSec: v.number(),
    durationSec: v.optional(v.number()),
    updatedAt: v.optional(v.number()),
  })
    .index("by_user_media", ["userId", "mediaId"])
    .index("by_user_updated", ["userId", "updatedAt"]),

  auditLogs: defineTable({
    actorId: v.id("users"),
    action: v.string(), // e.g. album.visibility.changed, invite.created
    targetType: v.string(),
    targetId: v.string(),
    detail: v.optional(v.any()),
  }).index("by_target", ["targetType", "targetId"]),
});
