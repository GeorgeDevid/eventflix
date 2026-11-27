import { describe, expect, it } from "vitest";
import { api } from "../../../convex/_generated/api";
import {
  acceptInvite,
  AuthError,
  authenticate,
  changePassword,
  setAvatarKey,
  updateName,
  createInvite,
  createSession,
  LOCKOUT_FAILURES,
  requestPasswordReset,
  resetPassword,
  userFromSession,
} from "../auth/core";
import { harness, makeUser } from "./convex-harness";

const okPassword = async () => null; // skip the network breach check in tests

function setup() {
  const { t, be } = harness();
  const makeOwner = () =>
    makeUser(t, {
      email: "george@example.com",
      name: "George",
      role: "OWNER",
      password: "correct horse battery",
    });
  return { t, be, makeOwner };
}

describe("auth on Convex", () => {
  it("invite → accept → sign in → session round trip", async () => {
    const { be, makeOwner } = setup();
    const owner = await makeOwner();
    const { token } = await createInvite(be, owner, "  Cousin@Example.com ", "MEMBER");
    const user = await acceptInvite(be, token, "Anu", "a long enough password", okPassword);
    expect(user).toMatchObject({
      email: "cousin@example.com",
      name: "Anu",
      role: "MEMBER",
      status: "ACTIVE",
    });

    await expect(acceptInvite(be, token, "Anu", "a long enough password", okPassword)).rejects.toMatchObject({
      code: "expired",
    });

    const signedIn = await authenticate(be, "COUSIN@example.com", "a long enough password");
    const session = await createSession(be, signedIn.id, true);
    expect((await userFromSession(be, session.token))?.email).toBe("cousin@example.com");
    expect(await userFromSession(be, "not-a-real-token")).toBeNull();
  });

  it("rejects wrong passwords and pauses after 5 failures in 15 minutes", async () => {
    const { be, makeOwner } = setup();
    await makeOwner();
    for (let i = 0; i < LOCKOUT_FAILURES; i++) {
      await expect(authenticate(be, "george@example.com", "wrong password!!")).rejects.toMatchObject({
        code: "invalid",
      });
    }
    await expect(authenticate(be, "george@example.com", "correct horse battery")).rejects.toMatchObject({
      code: "locked",
    });
    const later = new Date(Date.now() + 16 * 60 * 1000);
    await expect(
      authenticate(be, "george@example.com", "correct horse battery", undefined, later),
    ).resolves.toMatchObject({ role: "OWNER" });
  });

  it("gives the same error for unknown emails as for wrong passwords", async () => {
    const { be } = setup();
    await expect(authenticate(be, "nobody@example.com", "whatever whatever")).rejects.toMatchObject({
      code: "invalid",
    });
  });

  it("expires sessions and blocks disabled users", async () => {
    const { t, be, makeOwner } = setup();
    const owner = await makeOwner();
    const s = await createSession(be, owner.id, false);
    expect(await userFromSession(be, s.token, new Date(Date.now() + 13 * 60 * 60 * 1000))).toBeNull();
    const s2 = await createSession(be, owner.id, true);
    await t.run((ctx) => ctx.db.patch(owner.id as never, { status: "DISABLED" }));
    expect(await userFromSession(be, s2.token)).toBeNull();
  });

  it("only owners and admins invite, and nobody can mint another owner", async () => {
    const { t, be, makeOwner } = setup();
    const owner = await makeOwner();
    const member = await makeUser(t, { email: "m@example.com", role: "MEMBER" });
    await expect(createInvite(be, member, "a@b.co", "MEMBER")).rejects.toBeInstanceOf(AuthError);
    await expect(createInvite(be, owner, "a@b.co", "OWNER")).rejects.toMatchObject({ code: "forbidden" });
    await expect(createInvite(be, owner, "george@example.com", "MEMBER")).rejects.toMatchObject({
      code: "invalid",
    });
  });

  it("expired invites can't be used", async () => {
    const { be, makeOwner } = setup();
    const owner = await makeOwner();
    const { token } = await createInvite(be, owner, "late@example.com", "VIEWER");
    const in8days = new Date(Date.now() + 8 * 24 * 60 * 60 * 1000);
    await expect(
      acceptInvite(be, token, "Late", "a long enough password", okPassword, in8days),
    ).rejects.toMatchObject({ code: "expired" });
  });

  it("password reset works once, signs out other sessions, and expires after an hour", async () => {
    const { be, makeOwner } = setup();
    const owner = await makeOwner();
    const s = await createSession(be, owner.id, true);
    expect(await requestPasswordReset(be, "missing@example.com")).toBeNull();
    const token = (await requestPasswordReset(be, "george@example.com"))!;
    await resetPassword(be, token, "a brand new password", okPassword);
    expect(await userFromSession(be, s.token)).toBeNull();
    await expect(resetPassword(be, token, "another new password", okPassword)).rejects.toMatchObject({
      code: "expired",
    });
    await expect(authenticate(be, "george@example.com", "a brand new password")).resolves.toBeTruthy();

    const t2 = (await requestPasswordReset(be, "george@example.com"))!;
    const later = new Date(Date.now() + 61 * 60 * 1000);
    await expect(resetPassword(be, t2, "too late password", okPassword, later)).rejects.toMatchObject({
      code: "expired",
    });
  });

  it("rejects weak passwords", async () => {
    const { be, makeOwner } = setup();
    const owner = await makeOwner();
    const { token } = await createInvite(be, owner, "weak@example.com", "MEMBER");
    await expect(acceptInvite(be, token, "W", "short", async () => "too-short")).rejects.toMatchObject({
      code: "weak-password",
    });
  });

  it("refuses calls without the server secret", async () => {
    const { t } = setup();
    await expect(
      t.query(api.auth.loginState, { secret: "guess", email: "george@example.com", since: 0 }),
    ).rejects.toThrow();
    await expect(t.query(api.albums.listEventsWithFunctions, { secret: "" })).rejects.toThrow();
  });

  it("profile: rename, swap photo, and change password keeping only this device signed in", async () => {
    const { be, makeOwner } = setup();
    const owner = await makeOwner();
    const here = await createSession(be, owner.id, true);
    const phone = await createSession(be, owner.id, true);

    await expect(updateName(be, owner, "   ")).rejects.toMatchObject({ code: "invalid" });
    await updateName(be, owner, "  George   Devid ");
    expect((await userFromSession(be, here.token))?.name).toBe("George Devid");

    expect(await setAvatarKey(be, owner, "avatars/a-1.webp")).toBeNull();
    expect(await setAvatarKey(be, owner, "avatars/a-2.webp")).toBe("avatars/a-1.webp");
    expect((await userFromSession(be, here.token))?.avatarKey).toBe("avatars/a-2.webp");
    expect(await setAvatarKey(be, owner, null)).toBe("avatars/a-2.webp");
    expect((await userFromSession(be, here.token))?.avatarKey).toBeNull();

    await expect(
      changePassword(be, owner, "not my password", "a fresh new password", here.token, okPassword),
    ).rejects.toMatchObject({ code: "invalid" });
    await changePassword(be, owner, "correct horse battery", "a fresh new password", here.token, okPassword);
    expect(await userFromSession(be, here.token)).not.toBeNull();
    expect(await userFromSession(be, phone.token)).toBeNull();
    await expect(authenticate(be, "george@example.com", "a fresh new password")).resolves.toBeTruthy();
  });
});
