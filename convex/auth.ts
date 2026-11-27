/**
 * Accounts, sessions, invites and password resets (EF-101 to EF-104), database side.
 * Password hashing and token generation happen on the Next.js server; only hashes arrive here.
 */
import { v } from "convex/values";
import { role } from "./schema";
import {
  audit,
  authError,
  loadViewer,
  normalizeEmail,
  notFound,
  serverMutation,
  serverQuery,
  sessionUser,
} from "./lib";

export const LOCKOUT_FAILURES = 5;

// ---------- sign in ----------

/** Failures in the lockout window, plus the account (with its hash) to verify against. */
export const loginState = serverQuery({
  args: { email: v.string(), since: v.number() },
  handler: async (ctx, { email, since }) => {
    const clean = normalizeEmail(email);
    const recent = await ctx.db
      .query("loginAttempts")
      .withIndex("by_email_at", (q) => q.eq("email", clean).gte("at", since))
      .collect();
    const failures = recent.filter((a) => !a.succeeded).length;
    const user = await ctx.db
      .query("users")
      .withIndex("by_email", (q) => q.eq("email", clean))
      .unique();
    return {
      failures,
      user: user ? { ...sessionUser(user), passwordHash: user.passwordHash ?? null } : null,
    };
  },
});

export const recordLogin = serverMutation({
  args: {
    email: v.string(),
    ip: v.optional(v.string()),
    userId: v.optional(v.string()), // set only on success
    now: v.number(),
  },
  handler: async (ctx, { email, ip, userId, now }) => {
    await ctx.db.insert("loginAttempts", { email: normalizeEmail(email), ip, succeeded: !!userId, at: now });
    const id = userId ? ctx.db.normalizeId("users", userId) : null;
    if (id) await ctx.db.patch(id, { lastLoginAt: now });
  },
});

// ---------- sessions ----------

export const createSession = serverMutation({
  args: {
    tokenHash: v.string(),
    userId: v.string(),
    expiresAt: v.number(),
    userAgent: v.optional(v.string()),
  },
  handler: async (ctx, { tokenHash, userId, expiresAt, userAgent }) => {
    const id = ctx.db.normalizeId("users", userId);
    if (!id) throw notFound();
    await ctx.db.insert("sessions", {
      tokenHash,
      userId: id,
      expiresAt,
      userAgent: userAgent?.slice(0, 300),
    });
  },
});

/** The signed-in user, or null for a missing, expired or disabled session. */
export const sessionLookup = serverQuery({
  args: { tokenHash: v.string(), now: v.number() },
  handler: async (ctx, { tokenHash, now }) => {
    const session = await ctx.db
      .query("sessions")
      .withIndex("by_tokenHash", (q) => q.eq("tokenHash", tokenHash))
      .unique();
    if (!session) return { user: null, expired: false };
    if (session.expiresAt <= now) return { user: null, expired: true };
    const user = await ctx.db.get(session.userId);
    return { user: user && user.status === "ACTIVE" ? sessionUser(user) : null, expired: false };
  },
});

export const revokeSession = serverMutation({
  args: { tokenHash: v.string() },
  handler: async (ctx, { tokenHash }) => {
    const rows = await ctx.db
      .query("sessions")
      .withIndex("by_tokenHash", (q) => q.eq("tokenHash", tokenHash))
      .collect();
    for (const s of rows) await ctx.db.delete(s._id);
  },
});

export const revokeAllSessions = serverMutation({
  args: { userId: v.string() },
  handler: async (ctx, { userId }) => {
    const id = ctx.db.normalizeId("users", userId);
    if (!id) return;
    const rows = await ctx.db
      .query("sessions")
      .withIndex("by_userId", (q) => q.eq("userId", id))
      .collect();
    for (const s of rows) await ctx.db.delete(s._id);
  },
});

// ---------- invites ----------

export const createInvite = serverMutation({
  args: { inviterId: v.string(), email: v.string(), role, tokenHash: v.string(), expiresAt: v.number() },
  handler: async (ctx, args) => {
    const inviter = await loadViewer(ctx, args.inviterId);
    if (inviter.status !== "ACTIVE" || (inviter.role !== "OWNER" && inviter.role !== "ADMIN")) {
      throw authError("forbidden", "Only the owner and family admins can invite people.");
    }
    if (args.role === "OWNER" || (inviter.role === "ADMIN" && args.role === "ADMIN")) {
      throw authError("forbidden", "You can't give that role.");
    }
    const email = normalizeEmail(args.email);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw authError("invalid", "Enter a valid email address.");
    const existing = await ctx.db
      .query("users")
      .withIndex("by_email", (q) => q.eq("email", email))
      .unique();
    if (existing?.passwordHash) throw authError("invalid", "That person already has an account.");

    const inviteId = await ctx.db.insert("invites", {
      email,
      role: args.role,
      tokenHash: args.tokenHash,
      invitedById: inviter.user._id,
      expiresAt: args.expiresAt,
    });
    await audit(ctx, inviter.user._id, "invite.created", "Invite", inviteId, { email, role: args.role });
    return { id: inviteId as string, email, role: args.role };
  },
});

export const findOpenInvite = serverQuery({
  args: { tokenHash: v.string(), now: v.number() },
  handler: async (ctx, { tokenHash, now }) => {
    const invite = await ctx.db
      .query("invites")
      .withIndex("by_tokenHash", (q) => q.eq("tokenHash", tokenHash))
      .unique();
    if (!invite || invite.acceptedAt !== undefined || invite.expiresAt <= now) return null;
    return { id: invite._id as string, email: invite.email, role: invite.role, expiresAt: invite.expiresAt };
  },
});

/** Mutations run as one serializable transaction, so a double-submit can't create two accounts. */
export const acceptInvite = serverMutation({
  args: { tokenHash: v.string(), name: v.string(), passwordHash: v.string(), now: v.number() },
  handler: async (ctx, { tokenHash, name, passwordHash, now }) => {
    const invite = await ctx.db
      .query("invites")
      .withIndex("by_tokenHash", (q) => q.eq("tokenHash", tokenHash))
      .unique();
    if (!invite || invite.expiresAt <= now)
      throw authError("expired", "This invite has been used or has expired. Ask George for a new invite.");
    if (invite.acceptedAt !== undefined) throw authError("expired", "This invite has already been used.");
    await ctx.db.patch(invite._id, { acceptedAt: now });

    const existing = await ctx.db
      .query("users")
      .withIndex("by_email", (q) => q.eq("email", invite.email))
      .unique();
    let userId;
    if (existing) {
      await ctx.db.patch(existing._id, { name, passwordHash, role: invite.role, status: "ACTIVE" });
      userId = existing._id;
    } else {
      userId = await ctx.db.insert("users", {
        email: invite.email,
        name,
        passwordHash,
        role: invite.role,
        status: "ACTIVE",
      });
    }
    await audit(ctx, userId, "invite.accepted", "Invite", invite._id);
    return sessionUser((await ctx.db.get(userId))!);
  },
});

// ---------- password reset ----------

/** Returns true only when the account exists; the caller answers the same either way. */
export const createPasswordReset = serverMutation({
  args: { email: v.string(), tokenHash: v.string(), expiresAt: v.number() },
  handler: async (ctx, { email, tokenHash, expiresAt }) => {
    const user = await ctx.db
      .query("users")
      .withIndex("by_email", (q) => q.eq("email", normalizeEmail(email)))
      .unique();
    if (!user || user.status !== "ACTIVE" || !user.passwordHash) return false;
    await ctx.db.insert("passwordResets", { userId: user._id, tokenHash, expiresAt });
    return true;
  },
});

export const resetIsOpen = serverQuery({
  args: { tokenHash: v.string(), now: v.number() },
  handler: async (ctx, { tokenHash, now }) => {
    const reset = await ctx.db
      .query("passwordResets")
      .withIndex("by_tokenHash", (q) => q.eq("tokenHash", tokenHash))
      .unique();
    return !!reset && reset.usedAt === undefined && reset.expiresAt > now;
  },
});

/** Sets the new password, uses up the link and signs the person out everywhere. */
export const completePasswordReset = serverMutation({
  args: { tokenHash: v.string(), passwordHash: v.string(), now: v.number() },
  handler: async (ctx, { tokenHash, passwordHash, now }) => {
    const reset = await ctx.db
      .query("passwordResets")
      .withIndex("by_tokenHash", (q) => q.eq("tokenHash", tokenHash))
      .unique();
    if (!reset || reset.usedAt !== undefined || reset.expiresAt <= now) {
      throw authError("expired", "This reset link has expired. Request a new one.");
    }
    await ctx.db.patch(reset._id, { usedAt: now });
    await ctx.db.patch(reset.userId, { passwordHash });
    const sessions = await ctx.db
      .query("sessions")
      .withIndex("by_userId", (q) => q.eq("userId", reset.userId))
      .collect();
    for (const s of sessions) await ctx.db.delete(s._id);
  },
});

// ---------- people page ----------

export const listPeople = serverQuery({
  args: { viewerId: v.string(), now: v.number() },
  handler: async (ctx, { viewerId, now }) => {
    const me = await loadViewer(ctx, viewerId);
    if (me.status !== "ACTIVE" || (me.role !== "OWNER" && me.role !== "ADMIN")) throw notFound();
    const users = await ctx.db.query("users").collect(); // oldest first
    const invites = (await ctx.db.query("invites").order("desc").collect()).filter(
      (i) => i.acceptedAt === undefined && i.expiresAt > now,
    );
    return {
      users: users.map((u) => ({
        id: u._id as string,
        name: u.name,
        email: u.email,
        role: u.role,
        status: u.status,
        lastLoginAt: u.lastLoginAt ?? null,
        hasPassword: !!u.passwordHash,
      })),
      invites: invites.map((i) => ({
        id: i._id as string,
        email: i.email,
        role: i.role,
        expiresAt: i.expiresAt,
      })),
    };
  },
});

// ---------- my profile (EF-105) ----------

/** Updates the viewer's own name and/or profile photo. Returns the previous photo key to clean up. */
export const updateProfile = serverMutation({
  args: {
    viewerId: v.string(),
    name: v.optional(v.string()),
    avatarKey: v.optional(v.union(v.string(), v.null())), // null removes the photo
  },
  handler: async (ctx, { viewerId, name, avatarKey }) => {
    const me = await loadViewer(ctx, viewerId);
    const patch: { name?: string; avatarKey?: string | undefined } = {};
    if (name !== undefined) {
      const clean = name.trim().replace(/\s+/g, " ").slice(0, 80);
      if (!clean) throw authError("invalid", "Please enter your name.");
      patch.name = clean;
    }
    if (avatarKey !== undefined) patch.avatarKey = avatarKey ?? undefined;
    await ctx.db.patch(me.user._id, patch);
    return { previousAvatarKey: avatarKey !== undefined ? (me.user.avatarKey ?? null) : null };
  },
});

export const passwordHashFor = serverQuery({
  args: { viewerId: v.string() },
  handler: async (ctx, { viewerId }) => (await loadViewer(ctx, viewerId)).user.passwordHash ?? null,
});

/** Sets a new password and signs out every other device, keeping the current session. */
export const changePassword = serverMutation({
  args: { viewerId: v.string(), passwordHash: v.string(), keepTokenHash: v.string() },
  handler: async (ctx, { viewerId, passwordHash, keepTokenHash }) => {
    const me = await loadViewer(ctx, viewerId);
    await ctx.db.patch(me.user._id, { passwordHash });
    const sessions = await ctx.db
      .query("sessions")
      .withIndex("by_userId", (q) => q.eq("userId", me.user._id))
      .collect();
    for (const s of sessions) if (s.tokenHash !== keepTokenHash) await ctx.db.delete(s._id);
    await audit(ctx, me.user._id, "password.changed", "User", me.user._id);
  },
});
