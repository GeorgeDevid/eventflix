/**
 * Seeds the three weddings and their functions (EF-003). Safe to re-run: rows are matched and updated.
 * Called by scripts/seed.ts, which also prints the owner's one-time password link.
 */
import { v } from "convex/values";
import { normalizeEmail, serverMutation } from "./lib";

const day = (iso: string) => Date.parse(`${iso}T00:00:00Z`);

const EVENTS = [
  {
    slug: "george-and-tess-wedding",
    title: "George & Tess Wedding",
    startDate: day("2026-12-30"),
    endDate: day("2026-12-31"),
    isFeatured: true,
    functions: [
      { name: "Thale Divasam", date: day("2026-12-30") },
      { name: "Sangeeth Night" },
      { name: "Ceremony", date: day("2026-12-31") },
      { name: "Reception", date: day("2026-12-31") },
      { name: "Photo Shoot" },
    ],
  },
  {
    slug: "brothers-wedding",
    title: "Brother's Wedding",
    functions: [{ name: "Ceremony" }, { name: "Reception" }],
  },
  {
    slug: "sister-in-laws-wedding",
    title: "Sister-in-law's Wedding",
    functions: [{ name: "Ceremony" }, { name: "Reception" }],
  },
] as const;

export const run = serverMutation({
  args: {
    ownerEmail: v.string(),
    ownerName: v.string(),
    inviteTokenHash: v.string(),
    inviteExpiresAt: v.number(),
  },
  handler: async (ctx, args) => {
    const email = normalizeEmail(args.ownerEmail);
    let owner = await ctx.db
      .query("users")
      .withIndex("by_email", (q) => q.eq("email", email))
      .unique();
    if (owner) await ctx.db.patch(owner._id, { role: "OWNER" });
    else {
      const id = await ctx.db.insert("users", {
        email,
        name: args.ownerName,
        role: "OWNER",
        status: "ACTIVE",
      });
      owner = (await ctx.db.get(id))!;
    }

    const seeded: string[] = [];
    for (const e of EVENTS) {
      const existing = await ctx.db
        .query("events")
        .withIndex("by_slug", (q) => q.eq("slug", e.slug))
        .unique();
      const eventId =
        existing?._id ??
        (await ctx.db.insert("events", {
          slug: e.slug,
          title: e.title,
          startDate: "startDate" in e ? e.startDate : undefined,
          endDate: "endDate" in e ? e.endDate : undefined,
          isFeatured: "isFeatured" in e ? e.isFeatured : false,
          createdById: owner._id,
        }));
      if (existing) await ctx.db.patch(existing._id, { title: e.title });

      const fns = await ctx.db
        .query("functions")
        .withIndex("by_event", (q) => q.eq("eventId", eventId))
        .collect();
      for (const [i, f] of e.functions.entries()) {
        const match = fns.find((x) => x.name === f.name);
        if (match) await ctx.db.patch(match._id, { sortOrder: i });
        else
          await ctx.db.insert("functions", {
            eventId,
            name: f.name,
            date: "date" in f ? f.date : undefined,
            sortOrder: i,
          });
      }
      seeded.push(`${e.title} (${e.functions.length} functions)`);
    }

    // Library order for items that finished before sortAt existed (runs on each deploy; cheap once done).
    const unsorted = await ctx.db
      .query("mediaItems")
      .withIndex("by_status_sortAt", (q) => q.eq("status", "READY").eq("sortAt", undefined))
      .take(1000);
    for (const m of unsorted) await ctx.db.patch(m._id, { sortAt: m.takenAt ?? m._creationTime });

    // First sign-in: a one-time link for the owner to set a password (no passwords in env files).
    let inviteCreated = false;
    if (!owner.passwordHash) {
      await ctx.db.insert("invites", {
        email,
        role: "OWNER",
        tokenHash: args.inviteTokenHash,
        invitedById: owner._id,
        expiresAt: args.inviteExpiresAt,
      });
      inviteCreated = true;
    }
    return { seeded, inviteCreated };
  },
});
