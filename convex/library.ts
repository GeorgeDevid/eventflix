/**
 * Library: every photo and video the viewer may see, across all albums, newest first.
 * Pages through READY items by sort date and drops any whose album the viewer can't see.
 */
import { paginationOptsValidator } from "convex/server";
import { v } from "convex/values";
import { canView } from "../src/lib/access";
import type { Doc, Id } from "./_generated/dataModel";
import { accessFields } from "./albums";
import { loadViewer, serverQuery } from "./lib";
import { mediaType } from "./schema";

export const page = serverQuery({
  args: { viewerId: v.string(), type: v.optional(mediaType), paginationOpts: paginationOptsValidator },
  handler: async (ctx, { viewerId, type, paginationOpts }) => {
    const viewer = await loadViewer(ctx, viewerId);
    let q = ctx.db
      .query("mediaItems")
      .withIndex("by_status_sortAt", (i) => i.eq("status", "READY"))
      .order("desc");
    if (type) q = q.filter((f) => f.eq(f.field("type"), type));
    const result = await q.paginate(paginationOpts);

    const albums = new Map<Id<"albums">, Doc<"albums"> | null>();
    const events = new Map<Id<"events">, string>();
    const items = [];
    for (const m of result.page) {
      if (!albums.has(m.albumId)) albums.set(m.albumId, await ctx.db.get(m.albumId));
      const album = albums.get(m.albumId);
      if (!album || album.deletedAt !== undefined || !canView(viewer, accessFields(album))) continue;
      if (!events.has(album.eventId))
        events.set(album.eventId, (await ctx.db.get(album.eventId))?.title ?? "");
      items.push({
        id: m._id as string,
        type: m.type,
        thumbKey: m.thumbKey ?? null,
        displayKey: m.displayKey ?? null,
        posterKey: m.posterKey ?? null,
        hlsKey: m.hlsKey ?? null,
        durationSec: m.durationSec ?? null,
        sortAt: m.sortAt ?? m._creationTime,
        albumId: album._id as string,
        albumTitle: album.title,
        eventTitle: events.get(album.eventId) ?? "",
      });
    }
    return { items, continueCursor: result.continueCursor, isDone: result.isDone };
  },
});
