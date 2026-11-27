/**
 * Albums (EF-112, EF-131, EF-141, EF-143). Every function loads the viewer and applies the shared
 * access rules from src/lib/access.ts, so no caller can forget the check.
 */
import { v } from "convex/values";
import { canEditAlbum, canUpload, canView } from "../src/lib/access";
import type { Doc, Id } from "./_generated/dataModel";
import type { QueryCtx } from "./_generated/server";
import { visibility } from "./schema";
import { albumError, audit, idOf, loadViewer, notFound, serverMutation, serverQuery } from "./lib";

/** Access-check shape: Convex stores "not deleted" as a missing field. */
export const accessFields = (a: Doc<"albums">) => ({
  ownerId: a.ownerId as string,
  visibility: a.visibility,
  deletedAt: a.deletedAt ?? null,
  hiddenAt: a.hiddenAt ?? null,
});

function cleanTitle(value: string) {
  const title = value.trim().replace(/\s+/g, " ");
  if (!title) throw albumError("Give the album a title.");
  if (title.length > 120) throw albumError("Keep the title under 120 characters.");
  return title;
}

const cleanDescription = (d?: string) => d?.trim().slice(0, 1000) || undefined;

async function card(ctx: QueryCtx, a: Doc<"albums">) {
  const [event, fn, owner, items] = await Promise.all([
    ctx.db.get(a.eventId),
    a.functionId ? ctx.db.get(a.functionId) : null,
    ctx.db.get(a.ownerId),
    ctx.db
      .query("mediaItems")
      .withIndex("by_album", (q) => q.eq("albumId", a._id))
      .collect(),
  ]);
  return {
    id: a._id as string,
    title: a.title,
    visibility: a.visibility,
    itemCount: a.itemCount,
    ownerId: a.ownerId as string,
    deletedAt: a.deletedAt ?? null,
    createdAt: a._creationTime,
    event: { id: (event?._id ?? "") as string, title: event?.title ?? "" },
    function: fn ? { id: fn._id as string, name: fn.name } : null,
    owner: { name: owner?.name ?? "" },
    _count: { items: items.filter((m) => m.status === "UPLOADING" || m.status === "PROCESSING").length },
    items,
  };
}

// ---------- reading ----------

export const listEventsWithFunctions = serverQuery({
  args: {},
  handler: async (ctx) => {
    const events = await ctx.db.query("events").collect();
    events.sort(
      (a, b) =>
        Number(b.isFeatured) - Number(a.isFeatured) ||
        (b.startDate ?? -Infinity) - (a.startDate ?? -Infinity) ||
        a._creationTime - b._creationTime,
    );
    return Promise.all(
      events.map(async (e) => ({
        id: e._id as string,
        title: e.title,
        functions: (
          await ctx.db
            .query("functions")
            .withIndex("by_event", (q) => q.eq("eventId", e._id))
            .collect()
        ).map((f) => ({ id: f._id as string, name: f.name })),
      })),
    );
  },
});

export const listMine = serverQuery({
  args: { viewerId: v.string() },
  handler: async (ctx, { viewerId }) => {
    const viewer = await loadViewer(ctx, viewerId);
    const albums = await ctx.db
      .query("albums")
      .withIndex("by_owner", (q) => q.eq("ownerId", viewer.user._id))
      .order("desc")
      .collect();
    const cards = await Promise.all(
      albums.map(async (a) => {
        // eslint-disable-next-line @typescript-eslint/no-unused-vars
        const { items, ...rest } = await card(ctx, a);
        return rest;
      }),
    );
    return { active: cards.filter((a) => !a.deletedAt), trashed: cards.filter((a) => a.deletedAt) };
  },
});

/** Throws not-found (→ 404) when the album is missing or the viewer may not see it. */
export const getForViewer = serverQuery({
  args: { viewerId: v.string(), albumId: v.string() },
  handler: async (ctx, { viewerId, albumId }) => {
    const viewer = await loadViewer(ctx, viewerId);
    const album = await ctx.db.get(idOf(ctx, "albums", albumId));
    if (!album || !canView(viewer, accessFields(album))) throw notFound();
    const { items, ...rest } = await card(ctx, album);
    const visible = items
      .filter((m) => m.status !== "UPLOADING")
      .sort((a, b) => (a.takenAt ?? Infinity) - (b.takenAt ?? Infinity) || a._creationTime - b._creationTime)
      .map((m) => ({
        id: m._id as string,
        type: m.type,
        status: m.status as "PROCESSING" | "READY" | "FAILED",
        thumbKey: m.thumbKey ?? null,
        displayKey: m.displayKey ?? null,
        posterKey: m.posterKey ?? null,
        hlsKey: m.hlsKey ?? null,
        durationSec: m.durationSec ?? null,
        width: m.width ?? null,
        height: m.height ?? null,
        createdAt: m._creationTime,
      }));
    return {
      ...rest,
      description: album.description ?? null,
      coverMediaId: (album.coverMediaId ?? null) as string | null,
      hiddenAt: album.hiddenAt ?? null,
      canModerate:
        viewer.status === "ACTIVE" &&
        (viewer.role === "OWNER" || viewer.role === "ADMIN") &&
        album.visibility === "PUBLIC" &&
        album.ownerId !== viewer.user._id,
      allowDownload: album.allowDownload,
      items: visible,
      canEdit: canEditAlbum(viewer, accessFields(album)),
    };
  },
});

async function ownAlbum(ctx: QueryCtx, viewerId: string, albumId: string) {
  const viewer = await loadViewer(ctx, viewerId);
  const album = await ctx.db.get(idOf(ctx, "albums", albumId));
  // Someone else's album looks the same as a missing one.
  if (!album || !canEditAlbum(viewer, accessFields(album))) throw notFound();
  return { viewer, album };
}

// ---------- writing ----------

export const create = serverMutation({
  args: {
    viewerId: v.string(),
    eventId: v.string(),
    functionId: v.optional(v.string()),
    title: v.string(),
    description: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const viewer = await loadViewer(ctx, args.viewerId);
    if (!canUpload(viewer)) throw notFound();
    const title = cleanTitle(args.title);
    const eventId = ctx.db.normalizeId("events", args.eventId);
    const event = eventId ? await ctx.db.get(eventId) : null;
    if (!event) throw albumError("Pick an event.");
    let functionId: Id<"functions"> | undefined;
    if (args.functionId) {
      const fid = ctx.db.normalizeId("functions", args.functionId);
      const fn = fid ? await ctx.db.get(fid) : null;
      if (!fn || fn.eventId !== event._id) throw albumError("That function isn't part of this event.");
      functionId = fn._id;
    }
    const id = await ctx.db.insert("albums", {
      ownerId: viewer.user._id,
      eventId: event._id,
      functionId,
      title,
      description: cleanDescription(args.description),
      visibility: "PRIVATE", // new albums start Private
      itemCount: 0,
      bytesTotal: 0,
      allowDownload: false,
    });
    return { id: id as string };
  },
});

export const setVisibility = serverMutation({
  args: { viewerId: v.string(), albumId: v.string(), visibility },
  handler: async (ctx, args) => {
    const { viewer, album } = await ownAlbum(ctx, args.viewerId, args.albumId);
    if (album.deletedAt !== undefined) throw albumError("Restore the album from Trash first.");
    if (album.visibility === args.visibility) return;
    await ctx.db.patch(album._id, { visibility: args.visibility });
    await audit(ctx, viewer.user._id, "album.visibility.changed", "Album", album._id, {
      from: album.visibility,
      to: args.visibility,
    });
  },
});

export const rename = serverMutation({
  args: { viewerId: v.string(), albumId: v.string(), title: v.string(), description: v.optional(v.string()) },
  handler: async (ctx, args) => {
    const { album } = await ownAlbum(ctx, args.viewerId, args.albumId);
    await ctx.db.patch(album._id, {
      title: cleanTitle(args.title),
      description: cleanDescription(args.description),
    });
  },
});

/** Moves an album to Trash for 30 days (EF-143). */
export const trash = serverMutation({
  args: { viewerId: v.string(), albumId: v.string(), now: v.number() },
  handler: async (ctx, args) => {
    const { viewer, album } = await ownAlbum(ctx, args.viewerId, args.albumId);
    await ctx.db.patch(album._id, { deletedAt: args.now });
    await audit(ctx, viewer.user._id, "album.trashed", "Album", album._id);
  },
});

export const restore = serverMutation({
  args: { viewerId: v.string(), albumId: v.string() },
  handler: async (ctx, args) => {
    const { viewer, album } = await ownAlbum(ctx, args.viewerId, args.albumId);
    await ctx.db.patch(album._id, { deletedAt: undefined });
    await audit(ctx, viewer.user._id, "album.restored", "Album", album._id);
  },
});

export { ownAlbum };
