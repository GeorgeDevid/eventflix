import { describe, expect, it } from "vitest";
import { NotFoundError } from "@/lib/access";
import { api } from "../../../convex/_generated/api";
import type { Id } from "../../../convex/_generated/dataModel";
import { adminOverview, cancelInvite, hideAlbum, setRole, setStatus, unhideAlbum } from "../admin";
import { createAlbum, getAlbumForViewer, setVisibility } from "../albums";
import { createInvite, createSession, userFromSession } from "../auth/core";
import { harness, makeUser, TEST_SECRET } from "./convex-harness";

async function world() {
  const { t, be } = harness();
  const george = await makeUser(t, { email: "g@x.co", name: "George", role: "OWNER" });
  const admin = await makeUser(t, { email: "ad@x.co", name: "Admin", role: "ADMIN" });
  const anu = await makeUser(t, { email: "a@x.co", name: "Anu", role: "MEMBER" });
  const elder = await makeUser(t, { email: "e@x.co", name: "Elder", role: "VIEWER" });
  const eventId = await t.run(
    async (ctx) =>
      (await ctx.db.insert("events", {
        slug: "w",
        title: "Wedding",
        isFeatured: true,
        createdById: george.id as Id<"users">,
      })) as string,
  );
  return { t, be, george, admin, anu, elder, eventId };
}

describe("people management (EF-301)", () => {
  it("owner manages everyone but themselves; admins manage members and viewers only", async () => {
    const { be, george, admin, anu, elder } = await world();
    await expect(setRole(be, anu, elder.id, "MEMBER")).rejects.toBeInstanceOf(NotFoundError);
    await expect(setRole(be, admin, george.id, "MEMBER")).rejects.toMatchObject({ code: "forbidden" });
    await expect(setRole(be, george, george.id, "ADMIN")).rejects.toMatchObject({ code: "forbidden" });
    await expect(setRole(be, admin, anu.id, "ADMIN")).rejects.toMatchObject({ code: "forbidden" });
    await expect(setRole(be, george, anu.id, "OWNER")).rejects.toMatchObject({ code: "forbidden" });
    await setRole(be, admin, elder.id, "MEMBER");
    await setRole(be, george, anu.id, "ADMIN");
    await expect(setStatus(be, admin, anu.id, "DISABLED")).rejects.toMatchObject({ code: "forbidden" });

    const s = await createSession(be, elder.id, true);
    await setStatus(be, admin, elder.id, "DISABLED");
    expect(await userFromSession(be, s.token)).toBeNull();
    await setStatus(be, admin, elder.id, "ACTIVE");

    const { invite } = await createInvite(be, george, "new@x.co", "ADMIN");
    await expect(cancelInvite(be, admin, invite.id)).rejects.toMatchObject({ code: "forbidden" });
    await cancelInvite(be, george, invite.id);
    await expect(cancelInvite(be, george, invite.id)).rejects.toBeInstanceOf(NotFoundError);
  });
});

describe("hiding albums (EF-303) and the overview (EF-302, EF-304)", () => {
  it("admins hide Public albums only; hidden albums vanish for all but the owner", async () => {
    const { t, be, george, admin, anu, elder, eventId } = await world();
    const priv = await createAlbum(be, anu, { eventId, title: "Private stuff" });
    await expect(hideAlbum(be, admin, priv.id)).rejects.toBeInstanceOf(NotFoundError); // no peeking via hide

    const pub = await createAlbum(be, anu, { eventId, title: "Party" });
    await setVisibility(be, anu, pub.id, "PUBLIC");
    expect(await getAlbumForViewer(be, admin, pub.id)).toMatchObject({ canModerate: true });
    await expect(hideAlbum(be, anu, pub.id)).rejects.toBeInstanceOf(NotFoundError); // members can't
    await hideAlbum(be, admin, pub.id);

    await expect(getAlbumForViewer(be, elder, pub.id)).rejects.toBeInstanceOf(NotFoundError);
    await expect(getAlbumForViewer(be, george, pub.id)).rejects.toBeInstanceOf(NotFoundError);
    expect(await getAlbumForViewer(be, anu, pub.id)).toMatchObject({ hiddenAt: expect.any(Number) });
    const home = await t.query(api.browse.home, { secret: TEST_SECRET, viewerId: elder.id, now: Date.now() });
    expect(home.rows.flatMap((r) => r.albums)).toHaveLength(0);

    const view = await adminOverview(be, george);
    expect(view.hidden.map((h) => [h.title, h.owner, h.hiddenBy])).toEqual([["Party", "Anu", "Admin"]]);
    expect(view.total.albums).toBe(2);
    // The log names the hidden (once Public) album but never Anu's Private one.
    expect(view.audits.find((a) => a.action === "album.hidden")?.target).toBe("Party");
    expect(JSON.stringify(view.audits)).not.toContain("Private stuff");
    await expect(adminOverview(be, anu)).rejects.toBeInstanceOf(NotFoundError);

    await unhideAlbum(be, george, pub.id);
    expect(await getAlbumForViewer(be, elder, pub.id)).toMatchObject({ title: "Party" });
  });
});
