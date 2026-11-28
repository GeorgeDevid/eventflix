/**
 * Uploads, processing results and playback checks (EF-121, EF-122, EF-123).
 * S3 work (presigning, completing multipart uploads, transcoding) stays on the Next.js server.
 */
import { v } from "convex/values";
import { canEditAlbum, canUpload, canView } from "../src/lib/access";
import { checkUpload, MAX_FILES_PER_BATCH, originalKey } from "../src/lib/media";
import type { QueryCtx } from "./_generated/server";
import { accessFields, ownAlbum } from "./albums";
import { mediaType } from "./schema";
import { albumError, audit, idOf, loadViewer, notFound, serverMutation, serverQuery } from "./lib";

/** Creates an UPLOADING row per accepted file. The caller presigns S3 uploads for the returned keys. */
export const startUploads = serverMutation({
  args: {
    viewerId: v.string(),
    albumId: v.string(),
    only: v.optional(mediaType), // Photos-only or Videos-only uploader
    files: v.array(
      v.object({ name: v.string(), type: v.string(), size: v.number(), fingerprint: v.optional(v.string()) }),
    ),
  },
  handler: async (ctx, { viewerId, albumId, files, only }) => {
    const viewer = await loadViewer(ctx, viewerId);
    if (!canUpload(viewer)) throw notFound();
    const { album } = await ownAlbum(ctx, viewerId, albumId);
    if (album.deletedAt !== undefined) throw albumError("Restore the album from Trash before adding to it.");
    if (files.length === 0) throw albumError("No files.");
    if (files.length > MAX_FILES_PER_BATCH) throw albumError(`Up to ${MAX_FILES_PER_BATCH} files at a time.`);

    const accepted: {
      index: number;
      mediaId: string;
      name: string;
      key: string;
      type: string;
      size: number;
    }[] = [];
    const rejected: { index: number; name: string; message: string; duplicate?: boolean }[] = [];
    const seen = new Set<string>();
    for (const [index, f] of files.entries()) {
      const name = f.name.slice(0, 200) || "file";
      const check = checkUpload(f.type, f.size, only);
      if (!check.ok) {
        rejected.push({ index, name, message: check.message });
        continue;
      }
      // EF-124: skip a file already in this album, or picked twice in one go.
      const fp = f.fingerprint && /^fp1:[0-9a-f]{64}$/.test(f.fingerprint) ? f.fingerprint : undefined;
      if (fp) {
        const existing = await ctx.db
          .query("mediaItems")
          .withIndex("by_album_sha256", (q) => q.eq("albumId", album._id).eq("sha256", fp))
          .collect();
        if (seen.has(fp) || existing.some((m) => m.status === "PROCESSING" || m.status === "READY")) {
          rejected.push({ index, name, message: "Already in this album, skipped.", duplicate: true });
          continue;
        }
        seen.add(fp);
      }
      const mediaId = await ctx.db.insert("mediaItems", {
        albumId: album._id,
        uploaderId: viewer.user._id,
        type: check.kind,
        originalKey: "",
        bytes: f.size,
        sha256: fp,
        status: "UPLOADING",
      });
      const key = originalKey(album._id, mediaId, check.ext);
      await ctx.db.patch(mediaId, { originalKey: key });
      accepted.push({ index, mediaId, name, key, type: f.type, size: f.size });
    }
    return { accepted, rejected };
  },
});

async function ownUpload(ctx: QueryCtx, viewerId: string, mediaId: string) {
  const viewer = await loadViewer(ctx, viewerId);
  const item = await ctx.db.get(idOf(ctx, "mediaItems", mediaId));
  if (!item || item.uploaderId !== viewer.user._id) throw notFound();
  return item;
}

export const uploadInfo = serverQuery({
  args: { viewerId: v.string(), mediaId: v.string() },
  handler: async (ctx, { viewerId, mediaId }) => {
    const item = await ownUpload(ctx, viewerId, mediaId);
    return { id: item._id as string, status: item.status, type: item.type, originalKey: item.originalKey };
  },
});

/** UPLOADING → PROCESSING, counted into the album once. Returns false if it already moved on. */
export const markUploaded = serverMutation({
  args: { viewerId: v.string(), mediaId: v.string() },
  handler: async (ctx, { viewerId, mediaId }) => {
    const item = await ownUpload(ctx, viewerId, mediaId);
    if (item.status !== "UPLOADING") return false;
    await ctx.db.patch(item._id, { status: "PROCESSING" });
    const album = await ctx.db.get(item.albumId);
    if (album) {
      await ctx.db.patch(album._id, {
        itemCount: album.itemCount + 1,
        videoCount: (album.videoCount ?? 0) + (item.type === "VIDEO" ? 1 : 0),
        bytesTotal: album.bytesTotal + item.bytes,
        ...(album.coverMediaId ? {} : { coverMediaId: item._id }),
      });
    }
    return true;
  },
});

/** Forgets an upload that never finished. */
export const deleteUpload = serverMutation({
  args: { viewerId: v.string(), mediaId: v.string() },
  handler: async (ctx, { viewerId, mediaId }) => {
    const item = await ownUpload(ctx, viewerId, mediaId);
    if (item.status === "UPLOADING") await ctx.db.delete(item._id);
  },
});

/** For the HLS route: the video must be READY and the viewer allowed to see its album. */
export const playableVideo = serverQuery({
  args: { viewerId: v.string(), mediaId: v.string() },
  handler: async (ctx, { viewerId, mediaId }) => {
    const viewer = await loadViewer(ctx, viewerId);
    const item = await ctx.db.get(idOf(ctx, "mediaItems", mediaId));
    const album = item ? await ctx.db.get(item.albumId) : null;
    if (
      !item ||
      !album ||
      item.type !== "VIDEO" ||
      item.status !== "READY" ||
      !canView(viewer, accessFields(album))
    )
      throw notFound();
    return { id: item._id as string, durationSec: item.durationSec ?? null };
  },
});

// ---------- processing (server jobs; no viewer) ----------

export const forProcessing = serverQuery({
  args: { mediaId: v.string() },
  handler: async (ctx, { mediaId }) => {
    const id = ctx.db.normalizeId("mediaItems", mediaId);
    const item = id ? await ctx.db.get(id) : null;
    return item
      ? { id: item._id as string, type: item.type, status: item.status, originalKey: item.originalKey }
      : null;
  },
});

export const photoReady = serverMutation({
  args: {
    mediaId: v.string(),
    thumbKey: v.string(),
    displayKey: v.string(),
    width: v.number(),
    height: v.number(),
    takenAt: v.optional(v.number()),
  },
  handler: async (ctx, { mediaId, ...fields }) => {
    const id = ctx.db.normalizeId("mediaItems", mediaId);
    const item = id ? await ctx.db.get(id) : null;
    if (item)
      await ctx.db.patch(item._id, {
        status: "READY",
        sortAt: fields.takenAt ?? item._creationTime,
        ...fields,
      });
  },
});

export const processingFailed = serverMutation({
  args: { mediaId: v.string() },
  handler: async (ctx, { mediaId }) => {
    const id = ctx.db.normalizeId("mediaItems", mediaId);
    if (id) await ctx.db.patch(id, { status: "FAILED" });
  },
});

/** Marks a PROCESSING video READY once its job finished. Returns true when it changed. */
export const videoReady = serverMutation({
  args: {
    mediaId: v.string(),
    posterKey: v.string(),
    hlsKey: v.string(),
    durationSec: v.optional(v.number()),
    width: v.optional(v.number()),
    height: v.optional(v.number()),
  },
  handler: async (ctx, { mediaId, ...fields }) => {
    const id = ctx.db.normalizeId("mediaItems", mediaId);
    const item = id ? await ctx.db.get(id) : null;
    if (!item || item.type !== "VIDEO" || item.status !== "PROCESSING") return false;
    await ctx.db.patch(item._id, { status: "READY", sortAt: item._creationTime, ...fields });
    return true;
  },
});

// ---------- album owner edits (EF-143) ----------

async function ownedItem(ctx: QueryCtx, viewerId: string, mediaId: string) {
  const viewer = await loadViewer(ctx, viewerId);
  const item = await ctx.db.get(idOf(ctx, "mediaItems", mediaId));
  const album = item ? await ctx.db.get(item.albumId) : null;
  if (!item || !album || !canEditAlbum(viewer, accessFields(album))) throw notFound();
  return { viewer, item, album };
}

/** Deletes one photo or video. Returns its original key so the caller can remove the S3 files. */
export const deleteItem = serverMutation({
  args: { viewerId: v.string(), mediaId: v.string() },
  handler: async (ctx, { viewerId, mediaId }) => {
    const { viewer, item, album } = await ownedItem(ctx, viewerId, mediaId);
    await ctx.db.delete(item._id);

    const counted = item.status !== "UPLOADING";
    let coverMediaId = album.coverMediaId;
    if (coverMediaId === item._id) {
      const rest = await ctx.db
        .query("mediaItems")
        .withIndex("by_album", (q) => q.eq("albumId", album._id))
        .collect();
      coverMediaId = (rest.find((m) => m.status === "READY") ?? rest.find((m) => m.status !== "UPLOADING"))
        ?._id;
    }
    await ctx.db.patch(album._id, {
      itemCount: counted ? Math.max(0, album.itemCount - 1) : album.itemCount,
      videoCount:
        counted && item.type === "VIDEO" ? Math.max(0, (album.videoCount ?? 0) - 1) : album.videoCount,
      bytesTotal: counted ? Math.max(0, album.bytesTotal - item.bytes) : album.bytesTotal,
      coverMediaId,
    });
    // An event banner can't point at a deleted item.
    for (const e of await ctx.db.query("events").collect()) {
      if (e.coverMediaId === item._id || e.heroMediaId === item._id) {
        await ctx.db.patch(e._id, {
          coverMediaId: e.coverMediaId === item._id ? undefined : e.coverMediaId,
          heroMediaId: e.heroMediaId === item._id ? undefined : e.heroMediaId,
        });
      }
    }
    await audit(ctx, viewer.user._id, "media.deleted", "MediaItem", item._id, { albumId: album._id });
    return { mediaId: item._id as string, originalKey: item.originalKey };
  },
});

export const setCover = serverMutation({
  args: { viewerId: v.string(), mediaId: v.string() },
  handler: async (ctx, { viewerId, mediaId }) => {
    const { item, album } = await ownedItem(ctx, viewerId, mediaId);
    if (item.status !== "READY") throw albumError("Pick a photo or video that has finished processing.");
    await ctx.db.patch(album._id, { coverMediaId: item._id });
  },
});
