/**
 * Continue watching (EF-207): where each person stopped in each video. Finished videos drop off.
 */
import { v } from "convex/values";
import { canView } from "../src/lib/access";
import { accessFields } from "./albums";
import { albumCards } from "./browse";
import { idOf, loadViewer, notFound, serverMutation, serverQuery } from "./lib";

const FINISHED = 0.95; // past 95% counts as watched
const MIN_SECONDS = 10; // don't remember a peek

export const save = serverMutation({
  args: {
    viewerId: v.string(),
    mediaId: v.string(),
    positionSec: v.number(),
    durationSec: v.number(),
    now: v.number(),
  },
  handler: async (ctx, { viewerId, mediaId, positionSec, durationSec, now }) => {
    const viewer = await loadViewer(ctx, viewerId);
    const item = await ctx.db.get(idOf(ctx, "mediaItems", mediaId));
    const album = item ? await ctx.db.get(item.albumId) : null;
    if (!item || !album || item.type !== "VIDEO" || !canView(viewer, accessFields(album))) throw notFound();
    const existing = await ctx.db
      .query("watchProgress")
      .withIndex("by_user_media", (q) => q.eq("userId", viewer.user._id).eq("mediaId", item._id))
      .unique();
    const duration = durationSec > 0 ? durationSec : (item.durationSec ?? 0);
    const done = duration > 0 && positionSec >= duration * FINISHED;
    if (done || positionSec < MIN_SECONDS) {
      if (existing) await ctx.db.delete(existing._id);
      return;
    }
    const row = { positionSec: Math.floor(positionSec), durationSec: duration || undefined, updatedAt: now };
    if (existing) await ctx.db.patch(existing._id, row);
    else await ctx.db.insert("watchProgress", { userId: viewer.user._id, mediaId: item._id, ...row });
  },
});

/** Most recent first; only videos the viewer can still see. Album tiles carry the progress bar. */
export const continueWatching = serverQuery({
  args: { viewerId: v.string(), now: v.number() },
  handler: async (ctx, { viewerId, now }) => {
    const viewer = await loadViewer(ctx, viewerId);
    const rows = await ctx.db
      .query("watchProgress")
      .withIndex("by_user_updated", (q) => q.eq("userId", viewer.user._id))
      .order("desc")
      .take(30);
    const out = [];
    const seenAlbums = new Set<string>();
    for (const r of rows) {
      const item = await ctx.db.get(r.mediaId);
      const album = item ? await ctx.db.get(item.albumId) : null;
      if (!item || !album || item.status !== "READY" || album.deletedAt !== undefined) continue;
      if (!canView(viewer, accessFields(album)) || seenAlbums.has(album._id)) continue;
      seenAlbums.add(album._id);
      const [card] = await albumCards(ctx, viewer, [album], now);
      const duration = r.durationSec ?? item.durationSec ?? 0;
      out.push({
        ...card,
        coverKey: item.posterKey ?? card.coverKey,
        mediaId: item._id as string,
        positionSec: r.positionSec,
        progress: duration > 0 ? Math.min(1, r.positionSec / duration) : 0,
      });
      if (out.length >= 12) break;
    }
    return out;
  },
});

export const positionFor = serverQuery({
  args: { viewerId: v.string(), mediaId: v.string() },
  handler: async (ctx, { viewerId, mediaId }) => {
    const viewer = await loadViewer(ctx, viewerId);
    const id = ctx.db.normalizeId("mediaItems", mediaId);
    if (!id) return 0;
    const row = await ctx.db
      .query("watchProgress")
      .withIndex("by_user_media", (q) => q.eq("userId", viewer.user._id).eq("mediaId", id))
      .unique();
    return row?.positionSec ?? 0;
  },
});
