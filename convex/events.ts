/**
 * Events and their functions (EF-111) and the event page (EF-204).
 * Anyone signed in can browse; only the owner and family admins create or change events.
 */
import { v } from "convex/values";
import type { Doc, Id } from "./_generated/dataModel";
import type { MutationCtx } from "./_generated/server";
import { albumCards, coverKey, visibleAlbums } from "./browse";
import { albumError, audit, idOf, loadViewer, notFound, serverMutation, serverQuery } from "./lib";

type ViewerDoc = Awaited<ReturnType<typeof loadViewer>>;

function requireManager(viewer: ViewerDoc) {
  if (viewer.status !== "ACTIVE" || (viewer.role !== "OWNER" && viewer.role !== "ADMIN")) throw notFound();
}

function cleanTitle(raw: string) {
  const title = raw.trim().replace(/\s+/g, " ");
  if (!title) throw albumError("Give the event a name.");
  if (title.length > 120) throw albumError("Keep the name under 120 characters.");
  return title;
}

/** Function names, one per line, cleaned and de-duplicated (case-insensitive), in order. */
function cleanFunctions(names: string[]) {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of names) {
    const name = raw.trim().replace(/\s+/g, " ").slice(0, 80);
    if (name && !seen.has(name.toLowerCase())) {
      seen.add(name.toLowerCase());
      out.push(name);
    }
  }
  if (out.length > 30) throw albumError("Up to 30 functions per event.");
  return out;
}

function checkDates(startDate?: number, endDate?: number) {
  if (startDate !== undefined && endDate !== undefined && endDate < startDate)
    throw albumError("The end date is before the start date.");
}

async function uniqueSlug(ctx: MutationCtx, title: string, except?: Id<"events">) {
  const base =
    title
      .toLowerCase()
      .normalize("NFKD")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 60) || "event";
  for (let n = 1; ; n++) {
    const slug = n === 1 ? base : `${base}-${n}`;
    const hit = await ctx.db
      .query("events")
      .withIndex("by_slug", (q) => q.eq("slug", slug))
      .unique();
    if (!hit || hit._id === except) return slug;
  }
}

/** Only one event is featured at a time: featuring one un-features the rest. */
async function featureOnly(ctx: MutationCtx, eventId: Id<"events">) {
  for (const e of await ctx.db.query("events").collect())
    if (e._id !== eventId && e.isFeatured) await ctx.db.patch(e._id, { isFeatured: false });
}

const sortEvents = (events: Doc<"events">[]) =>
  events.sort(
    (a, b) =>
      Number(b.isFeatured) - Number(a.isFeatured) ||
      (b.startDate ?? 0) - (a.startDate ?? 0) ||
      a._creationTime - b._creationTime,
  );

// ---------- reading ----------

export const list = serverQuery({
  args: { viewerId: v.string() },
  handler: async (ctx, { viewerId }) => {
    const viewer = await loadViewer(ctx, viewerId);
    const [events, visible] = await Promise.all([
      ctx.db.query("events").collect(),
      visibleAlbums(ctx, viewer),
    ]);
    return Promise.all(
      sortEvents(events).map(async (e) => {
        const albums = visible.filter((a) => a.eventId === e._id);
        const fns = await ctx.db
          .query("functions")
          .withIndex("by_event", (q) => q.eq("eventId", e._id))
          .collect();
        const pictured = albums.find((a) => a.coverMediaId);
        return {
          id: e._id as string,
          title: e.title,
          startDate: e.startDate ?? null,
          endDate: e.endDate ?? null,
          isFeatured: e.isFeatured,
          functions: fns.map((f) => f.name),
          albumCount: albums.length,
          coverKey:
            (await coverKey(ctx, e.coverMediaId, "thumb")) ??
            (pictured ? await coverKey(ctx, pictured.coverMediaId, "thumb") : null),
        };
      }),
    );
  },
});

/** One event with the viewer's visible albums grouped by function, in the function order. */
export const get = serverQuery({
  args: { viewerId: v.string(), eventId: v.string(), now: v.number() },
  handler: async (ctx, { viewerId, eventId, now }) => {
    const viewer = await loadViewer(ctx, viewerId);
    const event = await ctx.db.get(idOf(ctx, "events", eventId));
    if (!event) throw notFound();
    const fns = await ctx.db
      .query("functions")
      .withIndex("by_event", (q) => q.eq("eventId", event._id))
      .collect();
    const albums = (await visibleAlbums(ctx, viewer)).filter((a) => a.eventId === event._id);
    const cards = await albumCards(ctx, viewer, albums, now);
    const pictured = albums.find((a) => a.coverMediaId);
    const groups = fns.map((f) => ({
      id: f._id as string,
      name: f.name,
      albums: cards.filter((c) => c.functionId === f._id),
    }));
    const loose = cards.filter((c) => !c.functionId);
    if (loose.length) groups.push({ id: "other", name: "Other albums", albums: loose });
    return {
      id: event._id as string,
      title: event.title,
      startDate: event.startDate ?? null,
      endDate: event.endDate ?? null,
      isFeatured: event.isFeatured,
      functions: fns.map((f) => ({ id: f._id as string, name: f.name, date: f.date ?? null })),
      groups,
      albumCount: cards.length,
      imageKey:
        (await coverKey(ctx, event.heroMediaId, "display")) ??
        (pictured ? await coverKey(ctx, pictured.coverMediaId, "display") : null),
      canManage: viewer.status === "ACTIVE" && (viewer.role === "OWNER" || viewer.role === "ADMIN"),
    };
  },
});

// ---------- writing (owner and family admins) ----------

export const create = serverMutation({
  args: {
    viewerId: v.string(),
    title: v.string(),
    startDate: v.optional(v.number()),
    endDate: v.optional(v.number()),
    isFeatured: v.boolean(),
    functions: v.array(v.string()),
  },
  handler: async (ctx, args) => {
    const viewer = await loadViewer(ctx, args.viewerId);
    requireManager(viewer);
    const title = cleanTitle(args.title);
    checkDates(args.startDate, args.endDate);
    const fns = cleanFunctions(args.functions);
    const id = await ctx.db.insert("events", {
      title,
      slug: await uniqueSlug(ctx, title),
      startDate: args.startDate,
      endDate: args.endDate,
      isFeatured: args.isFeatured,
      createdById: viewer.user._id,
    });
    for (const [i, name] of fns.entries())
      await ctx.db.insert("functions", { eventId: id, name, sortOrder: i });
    if (args.isFeatured) await featureOnly(ctx, id);
    await audit(ctx, viewer.user._id, "event.created", "Event", id, { title });
    return { id: id as string };
  },
});

/**
 * Updates an event. `functions` is the full list in order: new names are added, missing ones are
 * removed (only when no album uses them), and existing ones keep their albums.
 */
export const update = serverMutation({
  args: {
    viewerId: v.string(),
    eventId: v.string(),
    title: v.string(),
    startDate: v.optional(v.number()),
    endDate: v.optional(v.number()),
    isFeatured: v.boolean(),
    functions: v.array(v.string()),
  },
  handler: async (ctx, args) => {
    const viewer = await loadViewer(ctx, args.viewerId);
    requireManager(viewer);
    const event = await ctx.db.get(idOf(ctx, "events", args.eventId));
    if (!event) throw notFound();
    const title = cleanTitle(args.title);
    checkDates(args.startDate, args.endDate);
    const wanted = cleanFunctions(args.functions);

    const existing = await ctx.db
      .query("functions")
      .withIndex("by_event", (q) => q.eq("eventId", event._id))
      .collect();
    const byName = new Map(existing.map((f) => [f.name.toLowerCase(), f]));
    const keep = new Set(wanted.map((n) => n.toLowerCase()));

    const eventAlbums = (
      await Promise.all(
        (["PUBLIC", "PRIVATE"] as const).map((visibility) =>
          ctx.db
            .query("albums")
            .withIndex("by_visibility_event", (q) => q.eq("visibility", visibility).eq("eventId", event._id))
            .collect(),
        ),
      )
    ).flat();
    for (const f of existing) {
      if (keep.has(f.name.toLowerCase())) continue;
      if (eventAlbums.some((a) => a.functionId === f._id))
        throw albumError(`"${f.name}" still has albums. Move or delete them before removing it.`);
    }
    for (const f of existing) if (!keep.has(f.name.toLowerCase())) await ctx.db.delete(f._id);
    for (const [i, name] of wanted.entries()) {
      const hit = byName.get(name.toLowerCase());
      if (hit) await ctx.db.patch(hit._id, { name, sortOrder: i });
      else await ctx.db.insert("functions", { eventId: event._id, name, sortOrder: i });
    }

    await ctx.db.patch(event._id, {
      title,
      slug: title === event.title ? event.slug : await uniqueSlug(ctx, title, event._id),
      startDate: args.startDate,
      endDate: args.endDate,
      isFeatured: args.isFeatured,
    });
    if (args.isFeatured) await featureOnly(ctx, event._id);
    await audit(ctx, viewer.user._id, "event.updated", "Event", event._id, { title });
  },
});
