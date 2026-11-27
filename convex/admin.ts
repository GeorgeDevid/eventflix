/**
 * Admin and moderation (EF-301 to EF-304). Owner and family admins only.
 * Admins never gain access to anyone's Private albums: hiding works on Public albums only.
 */
import { v } from "convex/values";
import type { Doc } from "./_generated/dataModel";
import { role as roleValidator, userStatus } from "./schema";
import { albumError, audit, authError, idOf, loadViewer, notFound, serverMutation, serverQuery } from "./lib";

type ViewerDoc = Awaited<ReturnType<typeof loadViewer>>;

function requireManager(viewer: ViewerDoc) {
  if (viewer.status !== "ACTIVE" || (viewer.role !== "OWNER" && viewer.role !== "ADMIN")) throw notFound();
}

/**
 * Who may change whom: nobody changes the owner or themselves; family admins manage members and
 * viewers only; only the owner manages admins or makes someone an admin.
 */
function checkCanManage(me: ViewerDoc, target: Doc<"users">, newRole?: Doc<"users">["role"]) {
  if (target._id === me.user._id) throw authError("forbidden", "You can't change your own account here.");
  if (target.role === "OWNER") throw authError("forbidden", "The owner's account can't be changed.");
  if (newRole === "OWNER") throw authError("forbidden", "There is only one owner.");
  if (me.role === "ADMIN" && (target.role === "ADMIN" || newRole === "ADMIN"))
    throw authError("forbidden", "Only George can manage family admins.");
}

// ---------- people (EF-301) ----------

export const setRole = serverMutation({
  args: { viewerId: v.string(), userId: v.string(), role: roleValidator },
  handler: async (ctx, { viewerId, userId, role }) => {
    const me = await loadViewer(ctx, viewerId);
    requireManager(me);
    const target = await ctx.db.get(idOf(ctx, "users", userId));
    if (!target) throw notFound();
    checkCanManage(me, target, role);
    if (target.role === role) return;
    await ctx.db.patch(target._id, { role });
    await audit(ctx, me.user._id, "user.role.changed", "User", target._id, { from: target.role, to: role });
  },
});

/** Disabling signs the person out everywhere; their albums stay as they are. */
export const setStatus = serverMutation({
  args: { viewerId: v.string(), userId: v.string(), status: userStatus },
  handler: async (ctx, { viewerId, userId, status }) => {
    const me = await loadViewer(ctx, viewerId);
    requireManager(me);
    const target = await ctx.db.get(idOf(ctx, "users", userId));
    if (!target) throw notFound();
    checkCanManage(me, target);
    if (target.status === status) return;
    await ctx.db.patch(target._id, { status });
    if (status === "DISABLED") {
      const sessions = await ctx.db
        .query("sessions")
        .withIndex("by_userId", (q) => q.eq("userId", target._id))
        .collect();
      for (const s of sessions) await ctx.db.delete(s._id);
    }
    await audit(
      ctx,
      me.user._id,
      status === "DISABLED" ? "user.disabled" : "user.enabled",
      "User",
      target._id,
    );
  },
});

export const cancelInvite = serverMutation({
  args: { viewerId: v.string(), inviteId: v.string() },
  handler: async (ctx, { viewerId, inviteId }) => {
    const me = await loadViewer(ctx, viewerId);
    requireManager(me);
    const invite = await ctx.db.get(idOf(ctx, "invites", inviteId));
    if (!invite || invite.acceptedAt !== undefined) throw notFound();
    if (me.role === "ADMIN" && invite.role === "ADMIN")
      throw authError("forbidden", "Only George can manage family admins.");
    await ctx.db.delete(invite._id);
    await audit(ctx, me.user._id, "invite.cancelled", "Invite", invite._id, { email: invite.email });
  },
});

// ---------- moderation (EF-303) ----------

export const hideAlbum = serverMutation({
  args: { viewerId: v.string(), albumId: v.string(), now: v.number() },
  handler: async (ctx, { viewerId, albumId, now }) => {
    const me = await loadViewer(ctx, viewerId);
    requireManager(me);
    const album = await ctx.db.get(idOf(ctx, "albums", albumId));
    // Private albums look missing to admins, exactly as to everyone else.
    if (!album || album.visibility !== "PUBLIC" || album.deletedAt !== undefined) throw notFound();
    if (album.ownerId === me.user._id) throw albumError("Switch your own album to Private instead.");
    if (album.hiddenAt !== undefined) return;
    await ctx.db.patch(album._id, { hiddenAt: now, hiddenById: me.user._id });
    await audit(ctx, me.user._id, "album.hidden", "Album", album._id, { title: album.title });
  },
});

export const unhideAlbum = serverMutation({
  args: { viewerId: v.string(), albumId: v.string() },
  handler: async (ctx, { viewerId, albumId }) => {
    const me = await loadViewer(ctx, viewerId);
    requireManager(me);
    const album = await ctx.db.get(idOf(ctx, "albums", albumId));
    if (!album || album.hiddenAt === undefined) throw notFound();
    await ctx.db.patch(album._id, { hiddenAt: undefined, hiddenById: undefined });
    await audit(ctx, me.user._id, "album.unhidden", "Album", album._id, { title: album.title });
  },
});

// ---------- overview: storage, hidden albums, audit log (EF-302, EF-304) ----------

export const overview = serverQuery({
  args: { viewerId: v.string() },
  handler: async (ctx, { viewerId }) => {
    const me = await loadViewer(ctx, viewerId);
    requireManager(me);
    const [albums, users, events, logs] = await Promise.all([
      ctx.db.query("albums").collect(),
      ctx.db.query("users").collect(),
      ctx.db.query("events").collect(),
      ctx.db.query("auditLogs").order("desc").take(100),
    ]);
    const name = new Map(users.map((u) => [u._id as string, u.name]));
    const title = new Map(events.map((e) => [e._id as string, e.title]));

    const total = { bytes: 0, items: 0, videos: 0, albums: albums.length, trashedBytes: 0 };
    const byEvent = new Map<string, { bytes: number; items: number }>();
    const byPerson = new Map<string, { bytes: number; items: number }>();
    const add = (m: Map<string, { bytes: number; items: number }>, k: string, a: Doc<"albums">) => {
      const row = m.get(k) ?? { bytes: 0, items: 0 };
      row.bytes += a.bytesTotal;
      row.items += a.itemCount;
      m.set(k, row);
    };
    for (const a of albums) {
      total.bytes += a.bytesTotal;
      total.items += a.itemCount;
      total.videos += a.videoCount ?? 0;
      if (a.deletedAt !== undefined) total.trashedBytes += a.bytesTotal;
      add(byEvent, a.eventId, a);
      add(byPerson, a.ownerId, a);
    }
    const sorted = (m: Map<string, { bytes: number; items: number }>, label: Map<string, string>) =>
      [...m.entries()]
        .map(([id, r]) => ({ id, name: label.get(id) ?? "Unknown", ...r }))
        .sort((x, y) => y.bytes - x.bytes);

    // Titles of hidden albums are shown to admins: they were Public when hidden.
    const hidden = albums
      .filter((a) => a.hiddenAt !== undefined && a.deletedAt === undefined)
      .map((a) => ({
        id: a._id as string,
        title: a.title,
        owner: name.get(a.ownerId) ?? "",
        hiddenAt: a.hiddenAt!,
        hiddenBy: a.hiddenById ? (name.get(a.hiddenById) ?? "") : "",
      }));

    // Log entries about Private albums only name the action, never the album.
    const albumById = new Map(albums.map((a) => [a._id as string, a]));
    const audits = logs.map((l) => {
      const album = l.targetType === "Album" ? albumById.get(l.targetId) : undefined;
      const albumTitle =
        album && (album.visibility === "PUBLIC" || album.ownerId === me.user._id) ? album.title : null;
      return {
        id: l._id as string,
        at: l._creationTime,
        actor: name.get(l.actorId) ?? "Someone",
        action: l.action,
        targetType: l.targetType,
        target: albumTitle ?? (l.targetType === "User" ? (name.get(l.targetId) ?? null) : null),
      };
    });

    return {
      total,
      byEvent: sorted(byEvent, title),
      byPerson: sorted(byPerson, name),
      hidden,
      audits,
      isOwner: me.role === "OWNER",
    };
  },
});
