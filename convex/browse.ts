/**
 * The home page (EF-201, EF-202): the featured event for the banner, then rows of albums the
 * viewer may see — every Public album plus their own — never anyone else's Private albums.
 */
import { v } from "convex/values";
import { canView } from "../src/lib/access";
import type { Doc, Id } from "./_generated/dataModel";
import type { QueryCtx } from "./_generated/server";
import { accessFields } from "./albums";
import { loadViewer, serverQuery } from "./lib";

const NEW_FOR_MS = 7 * 24 * 60 * 60 * 1000;

async function coverKey(ctx: QueryCtx, mediaId: Id<"mediaItems"> | undefined, size: "thumb" | "display") {
  const m = mediaId ? await ctx.db.get(mediaId) : null;
  if (!m || m.status !== "READY") return null;
  if (m.type === "VIDEO") return m.posterKey ?? null;
  return (size === "thumb" ? m.thumbKey : m.displayKey) ?? null;
}

export const home = serverQuery({
  args: { viewerId: v.string(), now: v.number() },
  handler: async (ctx, { viewerId, now }) => {
    const viewer = await loadViewer(ctx, viewerId);

    const [publicAlbums, mine, events] = await Promise.all([
      ctx.db
        .query("albums")
        .withIndex("by_visibility_event", (q) => q.eq("visibility", "PUBLIC"))
        .collect(),
      ctx.db
        .query("albums")
        .withIndex("by_owner", (q) => q.eq("ownerId", viewer.user._id))
        .collect(),
      ctx.db.query("events").collect(),
    ]);
    const byId = new Map<string, Doc<"albums">>();
    // Trashed albums live only in My Eventflix → Trash, even for their owner.
    for (const a of [...publicAlbums, ...mine])
      if (a.deletedAt === undefined && canView(viewer, accessFields(a))) byId.set(a._id, a);
    const visible = [...byId.values()].sort((a, b) => b._creationTime - a._creationTime);

    const fnCache = new Map<string, Doc<"functions"> | null>();
    const ownerCache = new Map<string, string>();
    const eventTitle = new Map(events.map((e) => [e._id as string, e.title]));
    const card = async (a: Doc<"albums">) => {
      if (a.functionId && !fnCache.has(a.functionId))
        fnCache.set(a.functionId, await ctx.db.get(a.functionId));
      if (!ownerCache.has(a.ownerId)) ownerCache.set(a.ownerId, (await ctx.db.get(a.ownerId))?.name ?? "");
      const fn = a.functionId ? fnCache.get(a.functionId) : null;
      return {
        id: a._id as string,
        title: a.title,
        eventId: a.eventId as string,
        eventTitle: eventTitle.get(a.eventId) ?? "",
        functionName: fn?.name ?? "",
        functionOrder: fn?.sortOrder ?? 999,
        owner: ownerCache.get(a.ownerId) ?? "",
        itemCount: a.itemCount,
        videoCount: a.videoCount ?? 0,
        visibility: a.visibility,
        isNew: now - a._creationTime < NEW_FOR_MS,
        isMine: a.ownerId === viewer.user._id,
        coverKey: await coverKey(ctx, a.coverMediaId, "thumb"),
      };
    };
    const cards = await Promise.all(visible.map(card));

    // Banner: the featured event (else the most recent one), pictured by its hero item or newest cover.
    events.sort(
      (a, b) =>
        Number(b.isFeatured) - Number(a.isFeatured) ||
        (b.startDate ?? 0) - (a.startDate ?? 0) ||
        a._creationTime - b._creationTime,
    );
    const featured = events[0] ?? null;
    let hero = null;
    if (featured) {
      const fns = await ctx.db
        .query("functions")
        .withIndex("by_event", (q) => q.eq("eventId", featured._id))
        .collect();
      const eventAlbums = visible.filter((a) => a.eventId === featured._id);
      const pictured = eventAlbums.find((a) => a.coverMediaId);
      hero = {
        id: featured._id as string,
        title: featured.title,
        startDate: featured.startDate ?? null,
        endDate: featured.endDate ?? null,
        functions: fns.map((f) => f.name),
        albumCount: eventAlbums.length,
        imageKey:
          (await coverKey(ctx, featured.heroMediaId, "display")) ??
          (pictured ? await coverKey(ctx, pictured.coverMediaId, "display") : null),
        firstAlbumId: (eventAlbums[0]?._id ?? null) as string | null,
      };
    }

    const rows: { id: string; title: string; albums: typeof cards }[] = [];
    const recent = cards.filter((c) => c.itemCount > 0).slice(0, 20);
    if (recent.length) rows.push({ id: "recent", title: "Recently added", albums: recent });
    const myCards = cards.filter((c) => c.isMine);
    if (myCards.length) rows.push({ id: "mine", title: "My albums", albums: myCards });
    for (const e of events) {
      const list = cards.filter((c) => c.eventId === e._id).sort((a, b) => a.functionOrder - b.functionOrder);
      if (list.length) rows.push({ id: `event-${e._id}`, title: e.title, albums: list });
    }
    return { hero, rows, totalVisible: cards.length };
  },
});
