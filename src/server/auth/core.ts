/**
 * Accounts, sessions, invites and password resets (EF-101 to EF-104).
 * No cookies or request objects, so it is easy to test. Passwords are hashed and tokens generated
 * here; Convex (convex/auth.ts) stores only hashes and does each step as one transaction.
 */
import { api } from "../../../convex/_generated/api";
import { AuthError } from "@/lib/errors";
import type { Backend } from "../backend";
import { checkPassword, dummyHash, hashPassword, passwordMessages, verifyPassword } from "../password";
import { newToken, sha256 } from "../tokens";

export { AuthError };

export const SESSION_SHORT_MS = 12 * 60 * 60 * 1000; // without "Remember me"
export const SESSION_LONG_MS = 30 * 24 * 60 * 60 * 1000; // "Remember me": 30 days
export const INVITE_TTL_MS = 7 * 24 * 60 * 60 * 1000;
export const RESET_TTL_MS = 60 * 60 * 1000;
export const LOCKOUT_WINDOW_MS = 15 * 60 * 1000;
export const LOCKOUT_FAILURES = 5;

export type Role = "OWNER" | "ADMIN" | "MEMBER" | "VIEWER";

export type SessionUser = {
  id: string;
  name: string;
  email: string;
  role: Role;
  status: "ACTIVE" | "DISABLED";
  avatarKey: string | null;
};

export const normalizeEmail = (email: string) => email.trim().toLowerCase();

// ---------- sign in ----------

export async function authenticate(
  be: Backend,
  rawEmail: string,
  password: string,
  ip?: string,
  now = new Date(),
): Promise<SessionUser> {
  const email = normalizeEmail(rawEmail);
  const { failures, user } = await be.query(api.auth.loginState, {
    email,
    since: now.getTime() - LOCKOUT_WINDOW_MS,
  });
  if (failures >= LOCKOUT_FAILURES) {
    throw new AuthError("locked", "Too many attempts. Sign-in is paused for 15 minutes.");
  }

  // Unknown emails still cost one hash, so response time doesn't reveal who has an account.
  const ok = user?.passwordHash
    ? await verifyPassword(user.passwordHash, password)
    : await verifyPassword(await dummyHash(), password).then(() => false);
  const allowed = ok && user?.status === "ACTIVE";

  await be.mutation(api.auth.recordLogin, {
    email,
    ip,
    userId: allowed && user ? user.id : undefined,
    now: now.getTime(),
  });
  if (!allowed || !user) throw new AuthError("invalid", "That email and password don't match.");
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { passwordHash, ...rest } = user;
  return rest;
}

// ---------- sessions ----------

export async function createSession(
  be: Backend,
  userId: string,
  remember: boolean,
  userAgent?: string,
  now = new Date(),
) {
  const token = newToken();
  const expiresAt = new Date(now.getTime() + (remember ? SESSION_LONG_MS : SESSION_SHORT_MS));
  await be.mutation(api.auth.createSession, {
    tokenHash: sha256(token),
    userId,
    expiresAt: expiresAt.getTime(),
    userAgent,
  });
  return { token, expiresAt };
}

/** Returns the signed-in user, or null for a missing, expired or disabled session. */
export async function userFromSession(
  be: Backend,
  token: string | undefined,
  now = new Date(),
): Promise<SessionUser | null> {
  if (!token) return null;
  const tokenHash = sha256(token);
  const { user, expired } = await be.query(api.auth.sessionLookup, { tokenHash, now: now.getTime() });
  if (expired) await be.mutation(api.auth.revokeSession, { tokenHash }).catch(() => {});
  return user;
}

export async function revokeSession(be: Backend, token: string) {
  await be.mutation(api.auth.revokeSession, { tokenHash: sha256(token) });
}

export async function revokeAllSessions(be: Backend, userId: string) {
  await be.mutation(api.auth.revokeAllSessions, { userId });
}

// ---------- invites ----------

export async function createInvite(
  be: Backend,
  inviter: SessionUser,
  rawEmail: string,
  role: Role,
  now = new Date(),
) {
  const token = newToken();
  const invite = await be.mutation(api.auth.createInvite, {
    inviterId: inviter.id,
    email: rawEmail,
    role,
    tokenHash: sha256(token),
    expiresAt: now.getTime() + INVITE_TTL_MS,
  });
  return { token, invite };
}

export async function findOpenInvite(be: Backend, token: string, now = new Date()) {
  return be.query(api.auth.findOpenInvite, { tokenHash: sha256(token), now: now.getTime() });
}

export async function acceptInvite(
  be: Backend,
  token: string,
  name: string,
  password: string,
  checker: (p: string) => ReturnType<typeof checkPassword> = checkPassword,
  now = new Date(),
): Promise<SessionUser> {
  const invite = await findOpenInvite(be, token, now);
  if (!invite)
    throw new AuthError("expired", "This invite has been used or has expired. Ask George for a new invite.");
  const cleanName = name.trim().slice(0, 80);
  if (!cleanName) throw new AuthError("invalid", "Please enter your name.");
  const problem = await checker(password);
  if (problem) throw new AuthError("weak-password", passwordMessages[problem]);
  const passwordHash = await hashPassword(password);
  // Convex re-checks the invite and claims it in the same transaction as creating the account.
  return be.mutation(api.auth.acceptInvite, {
    tokenHash: sha256(token),
    name: cleanName,
    passwordHash,
    now: now.getTime(),
  });
}

// ---------- password reset ----------

/** Always succeeds from the caller's point of view; returns a token only when the account exists. */
export async function requestPasswordReset(be: Backend, rawEmail: string, now = new Date()) {
  const token = newToken();
  const created = await be.mutation(api.auth.createPasswordReset, {
    email: rawEmail,
    tokenHash: sha256(token),
    expiresAt: now.getTime() + RESET_TTL_MS,
  });
  return created ? token : null;
}

export async function resetPassword(
  be: Backend,
  token: string,
  password: string,
  checker: (p: string) => ReturnType<typeof checkPassword> = checkPassword,
  now = new Date(),
) {
  const tokenHash = sha256(token);
  if (!(await be.query(api.auth.resetIsOpen, { tokenHash, now: now.getTime() }))) {
    throw new AuthError("expired", "This reset link has expired. Request a new one.");
  }
  const problem = await checker(password);
  if (problem) throw new AuthError("weak-password", passwordMessages[problem]);
  const passwordHash = await hashPassword(password);
  // Uses up the link, sets the password and signs the person out everywhere, in one transaction.
  await be.mutation(api.auth.completePasswordReset, { tokenHash, passwordHash, now: now.getTime() });
}

// ---------- people page ----------

/** Everyone, plus open invites. Not found unless the viewer is the owner or a family admin. */
export function listPeople(be: Backend, viewer: SessionUser, now = new Date()) {
  return be.query(api.auth.listPeople, { viewerId: viewer.id, now: now.getTime() });
}

// ---------- my profile (EF-105) ----------

export async function updateName(be: Backend, me: SessionUser, name: string) {
  await be.mutation(api.auth.updateProfile, { viewerId: me.id, name });
}

/** Stores a new photo key (or null to remove) and returns the old key for cleanup. */
export async function setAvatarKey(be: Backend, me: SessionUser, key: string | null) {
  const { previousAvatarKey } = await be.mutation(api.auth.updateProfile, {
    viewerId: me.id,
    avatarKey: key,
  });
  return previousAvatarKey;
}

export async function changePassword(
  be: Backend,
  me: SessionUser,
  currentPassword: string,
  newPassword: string,
  currentToken: string,
  checker: (p: string) => ReturnType<typeof checkPassword> = checkPassword,
) {
  const hash = await be.query(api.auth.passwordHashFor, { viewerId: me.id });
  if (!hash || !(await verifyPassword(hash, currentPassword)))
    throw new AuthError("invalid", "Your current password isn't right.");
  const problem = await checker(newPassword);
  if (problem) throw new AuthError("weak-password", passwordMessages[problem]);
  await be.mutation(api.auth.changePassword, {
    viewerId: me.id,
    passwordHash: await hashPassword(newPassword),
    keepTokenHash: sha256(currentToken),
  });
}
