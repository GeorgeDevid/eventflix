/**
 * Runs against a dedicated Postgres (TEST_DATABASE_URL). Skipped when no database is configured.
 * CI provides one through a service container.
 */
import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@prisma/client";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import {
  acceptInvite,
  AuthError,
  authenticate,
  createInvite,
  createSession,
  LOCKOUT_FAILURES,
  requestPasswordReset,
  resetPassword,
  userFromSession,
  type SessionUser,
} from "../auth/core";
import { hashPassword } from "../password";

// Only a dedicated test database: these tests empty the tables they use.
const url = process.env.TEST_DATABASE_URL;
const d = url ? describe : describe.skip;
const db = url
  ? new PrismaClient({ adapter: new PrismaPg({ connectionString: url }) })
  : (null as unknown as PrismaClient);
const okPassword = async () => null; // skip the network breach check in tests

async function reset() {
  await db.$executeRawUnsafe(
    `TRUNCATE "LoginAttempt","Session","PasswordReset","Invite","AuditLog","MediaItem","AlbumTag","Album","Function","Event","User" CASCADE`,
  );
}

async function makeOwner(): Promise<SessionUser> {
  return db.user.create({
    data: {
      email: "george@example.com",
      name: "George",
      role: "OWNER",
      passwordHash: await hashPassword("correct horse battery"),
    },
    select: { id: true, name: true, email: true, role: true, status: true, avatarKey: true },
  });
}

d("auth against Postgres", () => {
  beforeEach(reset);
  afterAll(async () => {
    await reset();
    await db.$disconnect();
  });

  it("invite → accept → sign in → session round trip", async () => {
    const owner = await makeOwner();
    const { token } = await createInvite(db, owner, "  Cousin@Example.com ", "MEMBER");
    const user = await acceptInvite(db, token, "Anu", "a long enough password", okPassword);
    expect(user).toMatchObject({
      email: "cousin@example.com",
      name: "Anu",
      role: "MEMBER",
      status: "ACTIVE",
    });

    await expect(acceptInvite(db, token, "Anu", "a long enough password", okPassword)).rejects.toMatchObject({
      code: "expired",
    });

    const signedIn = await authenticate(db, "COUSIN@example.com", "a long enough password");
    const session = await createSession(db, signedIn.id, true);
    expect((await userFromSession(db, session.token))?.email).toBe("cousin@example.com");
    expect(await userFromSession(db, "not-a-real-token")).toBeNull();
  });

  it("rejects wrong passwords and pauses after 5 failures in 15 minutes", async () => {
    await makeOwner();
    for (let i = 0; i < LOCKOUT_FAILURES; i++) {
      await expect(authenticate(db, "george@example.com", "wrong password!!")).rejects.toMatchObject({
        code: "invalid",
      });
    }
    await expect(authenticate(db, "george@example.com", "correct horse battery")).rejects.toMatchObject({
      code: "locked",
    });
    const later = new Date(Date.now() + 16 * 60 * 1000);
    await expect(
      authenticate(db, "george@example.com", "correct horse battery", undefined, later),
    ).resolves.toMatchObject({ role: "OWNER" });
  });

  it("gives the same error for unknown emails as for wrong passwords", async () => {
    await expect(authenticate(db, "nobody@example.com", "whatever whatever")).rejects.toMatchObject({
      code: "invalid",
    });
  });

  it("expires sessions and blocks disabled users", async () => {
    const owner = await makeOwner();
    const s = await createSession(db, owner.id, false);
    expect(await userFromSession(db, s.token, new Date(Date.now() + 13 * 60 * 60 * 1000))).toBeNull();
    const s2 = await createSession(db, owner.id, true);
    await db.user.update({ where: { id: owner.id }, data: { status: "DISABLED" } });
    expect(await userFromSession(db, s2.token)).toBeNull();
  });

  it("only owners and admins invite, and nobody can mint another owner", async () => {
    const owner = await makeOwner();
    const member = { ...owner, id: "x", role: "MEMBER" as const };
    await expect(createInvite(db, member, "a@b.co", "MEMBER")).rejects.toBeInstanceOf(AuthError);
    await expect(createInvite(db, owner, "a@b.co", "OWNER")).rejects.toMatchObject({ code: "forbidden" });
    await expect(createInvite(db, owner, "george@example.com", "MEMBER")).rejects.toMatchObject({
      code: "invalid",
    });
  });

  it("expired invites can't be used", async () => {
    const owner = await makeOwner();
    const { token } = await createInvite(db, owner, "late@example.com", "VIEWER");
    const in8days = new Date(Date.now() + 8 * 24 * 60 * 60 * 1000);
    await expect(
      acceptInvite(db, token, "Late", "a long enough password", okPassword, in8days),
    ).rejects.toMatchObject({ code: "expired" });
  });

  it("password reset works once, signs out other sessions, and expires after an hour", async () => {
    const owner = await makeOwner();
    const s = await createSession(db, owner.id, true);
    expect(await requestPasswordReset(db, "missing@example.com")).toBeNull();
    const token = (await requestPasswordReset(db, "george@example.com"))!;
    await resetPassword(db, token, "a brand new password", okPassword);
    expect(await userFromSession(db, s.token)).toBeNull();
    await expect(resetPassword(db, token, "another new password", okPassword)).rejects.toMatchObject({
      code: "expired",
    });
    await expect(authenticate(db, "george@example.com", "a brand new password")).resolves.toBeTruthy();

    const t2 = (await requestPasswordReset(db, "george@example.com"))!;
    const later = new Date(Date.now() + 61 * 60 * 1000);
    await expect(resetPassword(db, t2, "too late password", okPassword, later)).rejects.toMatchObject({
      code: "expired",
    });
  });

  it("rejects weak passwords", async () => {
    const owner = await makeOwner();
    const { token } = await createInvite(db, owner, "weak@example.com", "MEMBER");
    await expect(acceptInvite(db, token, "W", "short", async () => "too-short")).rejects.toMatchObject({
      code: "weak-password",
    });
  });
});
