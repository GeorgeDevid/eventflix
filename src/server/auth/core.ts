/**
 * Accounts, sessions, invites and password resets (EF-101 to EF-104).
 * Database-level logic only: no cookies or request objects, so it is easy to test.
 */
import type { PrismaClient, Role } from "@prisma/client";
import { checkPassword, dummyHash, hashPassword, passwordMessages, verifyPassword } from "../password";
import { newToken, sha256 } from "../tokens";

export const SESSION_SHORT_MS = 12 * 60 * 60 * 1000; // without "Remember me"
export const SESSION_LONG_MS = 30 * 24 * 60 * 60 * 1000; // "Remember me": 30 days
export const INVITE_TTL_MS = 7 * 24 * 60 * 60 * 1000;
export const RESET_TTL_MS = 60 * 60 * 1000;
export const LOCKOUT_WINDOW_MS = 15 * 60 * 1000;
export const LOCKOUT_FAILURES = 5;

export type SessionUser = {
  id: string;
  name: string;
  email: string;
  role: Role;
  status: "ACTIVE" | "DISABLED";
  avatarKey: string | null;
};

export class AuthError extends Error {
  constructor(
    readonly code: "invalid" | "locked" | "expired" | "weak-password" | "forbidden",
    message: string,
  ) {
    super(message);
  }
}

export const normalizeEmail = (email: string) => email.trim().toLowerCase();

const userSelect = { id: true, name: true, email: true, role: true, status: true, avatarKey: true } as const;

// ---------- sign in ----------

export async function authenticate(
  db: PrismaClient,
  rawEmail: string,
  password: string,
  ip?: string,
  now = new Date(),
): Promise<SessionUser> {
  const email = normalizeEmail(rawEmail);
  const since = new Date(now.getTime() - LOCKOUT_WINDOW_MS);
  const failures = await db.loginAttempt.count({
    where: { email, succeeded: false, createdAt: { gte: since } },
  });
  if (failures >= LOCKOUT_FAILURES) {
    throw new AuthError("locked", "Too many attempts. Sign-in is paused for 15 minutes.");
  }

  const user = await db.user.findUnique({ where: { email }, select: { ...userSelect, passwordHash: true } });
  const ok = user?.passwordHash
    ? await verifyPassword(user.passwordHash, password)
    : await verifyPassword(await dummyHash(), password).then(() => false);
  const allowed = ok && user?.status === "ACTIVE";

  await db.loginAttempt.create({ data: { email, ip, succeeded: allowed, createdAt: now } });
  if (!allowed || !user) throw new AuthError("invalid", "That email and password don't match.");

  await db.user.update({ where: { id: user.id }, data: { lastLoginAt: now } });
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { passwordHash, ...rest } = user;
  return rest;
}

// ---------- sessions ----------

export async function createSession(
  db: PrismaClient,
  userId: string,
  remember: boolean,
  userAgent?: string,
  now = new Date(),
) {
  const token = newToken();
  const expiresAt = new Date(now.getTime() + (remember ? SESSION_LONG_MS : SESSION_SHORT_MS));
  await db.session.create({
    data: { id: sha256(token), userId, expiresAt, userAgent: userAgent?.slice(0, 300) },
  });
  return { token, expiresAt };
}

/** Returns the signed-in user, or null for a missing, expired or disabled session. */
export async function userFromSession(db: PrismaClient, token: string | undefined, now = new Date()) {
  if (!token) return null;
  const session = await db.session.findUnique({
    where: { id: sha256(token) },
    select: { id: true, expiresAt: true, user: { select: userSelect } },
  });
  if (!session) return null;
  if (session.expiresAt <= now) {
    await db.session.delete({ where: { id: session.id } }).catch(() => {});
    return null;
  }
  return session.user.status === "ACTIVE" ? session.user : null;
}

export async function revokeSession(db: PrismaClient, token: string) {
  await db.session.deleteMany({ where: { id: sha256(token) } });
}

export async function revokeAllSessions(db: PrismaClient, userId: string) {
  await db.session.deleteMany({ where: { userId } });
}

// ---------- invites ----------

export async function createInvite(
  db: PrismaClient,
  inviter: SessionUser,
  rawEmail: string,
  role: Role,
  now = new Date(),
) {
  if (inviter.status !== "ACTIVE" || (inviter.role !== "OWNER" && inviter.role !== "ADMIN")) {
    throw new AuthError("forbidden", "Only the owner and family admins can invite people.");
  }
  if (role === "OWNER" || (inviter.role === "ADMIN" && role === "ADMIN")) {
    throw new AuthError("forbidden", "You can't give that role.");
  }
  const email = normalizeEmail(rawEmail);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
    throw new AuthError("invalid", "Enter a valid email address.");

  const existing = await db.user.findUnique({ where: { email }, select: { passwordHash: true } });
  if (existing?.passwordHash) throw new AuthError("invalid", "That person already has an account.");

  const token = newToken();
  const invite = await db.invite.create({
    data: {
      email,
      role,
      tokenHash: sha256(token),
      invitedById: inviter.id,
      expiresAt: new Date(now.getTime() + INVITE_TTL_MS),
      createdAt: now,
    },
  });
  await db.auditLog.create({
    data: {
      actorId: inviter.id,
      action: "invite.created",
      targetType: "Invite",
      targetId: invite.id,
      detail: { email, role },
    },
  });
  return { token, invite };
}

export async function findOpenInvite(db: PrismaClient, token: string, now = new Date()) {
  const invite = await db.invite.findUnique({ where: { tokenHash: sha256(token) } });
  if (!invite || invite.acceptedAt || invite.expiresAt <= now) return null;
  return invite;
}

export async function acceptInvite(
  db: PrismaClient,
  token: string,
  name: string,
  password: string,
  checker: (p: string) => ReturnType<typeof checkPassword> = checkPassword,
  now = new Date(),
): Promise<SessionUser> {
  const invite = await findOpenInvite(db, token, now);
  if (!invite)
    throw new AuthError("expired", "This invite has been used or has expired. Ask George for a new invite.");
  const cleanName = name.trim().slice(0, 80);
  if (!cleanName) throw new AuthError("invalid", "Please enter your name.");
  const problem = await checker(password);
  if (problem) throw new AuthError("weak-password", passwordMessages[problem]);
  const passwordHash = await hashPassword(password);

  return db.$transaction(async (tx) => {
    // Mark the invite used first, guarded on acceptedAt, so a double-submit can't create two accounts.
    const claimed = await tx.invite.updateMany({
      where: { id: invite.id, acceptedAt: null },
      data: { acceptedAt: now },
    });
    if (claimed.count !== 1) throw new AuthError("expired", "This invite has already been used.");
    const user = await tx.user.upsert({
      where: { email: invite.email },
      update: { name: cleanName, passwordHash, role: invite.role, status: "ACTIVE" },
      create: { email: invite.email, name: cleanName, passwordHash, role: invite.role },
      select: userSelect,
    });
    await tx.auditLog.create({
      data: { actorId: user.id, action: "invite.accepted", targetType: "Invite", targetId: invite.id },
    });
    return user;
  });
}

// ---------- password reset ----------

/** Always succeeds from the caller's point of view; returns a token only when the account exists. */
export async function requestPasswordReset(db: PrismaClient, rawEmail: string, now = new Date()) {
  const user = await db.user.findUnique({
    where: { email: normalizeEmail(rawEmail) },
    select: { id: true, status: true, passwordHash: true },
  });
  if (!user || user.status !== "ACTIVE" || !user.passwordHash) return null;
  const token = newToken();
  await db.passwordReset.create({
    data: {
      userId: user.id,
      tokenHash: sha256(token),
      expiresAt: new Date(now.getTime() + RESET_TTL_MS),
      createdAt: now,
    },
  });
  return token;
}

export async function resetPassword(
  db: PrismaClient,
  token: string,
  password: string,
  checker: (p: string) => ReturnType<typeof checkPassword> = checkPassword,
  now = new Date(),
) {
  const reset = await db.passwordReset.findUnique({ where: { tokenHash: sha256(token) } });
  if (!reset || reset.usedAt || reset.expiresAt <= now) {
    throw new AuthError("expired", "This reset link has expired. Request a new one.");
  }
  const problem = await checker(password);
  if (problem) throw new AuthError("weak-password", passwordMessages[problem]);
  const passwordHash = await hashPassword(password);
  await db.$transaction([
    db.passwordReset.update({ where: { id: reset.id }, data: { usedAt: now } }),
    db.user.update({ where: { id: reset.userId }, data: { passwordHash } }),
    db.session.deleteMany({ where: { userId: reset.userId } }), // sign out everywhere
  ]);
}
