import { describe, expect, it, vi } from "vitest";
import { api } from "../../../convex/_generated/api";
import type { Id } from "../../../convex/_generated/dataModel";
import { createAlbum, setVisibility, startUploads, trashAlbum, type Planner } from "../albums";
import { harness, makeUser, TEST_SECRET } from "./convex-harness";

const planner: Planner = async (key) => ({ kind: "single", key, url: `https://s3/${key}` });

describe("library and upload modes", () => {
  it("the photos-only uploader refuses videos on the server too", async () => {
    const { t, be } = harness();
    const anu = await makeUser(t, { email: "a@x.co", role: "MEMBER" });
    const eventId = await t.run(
      async (ctx) =>
        (await ctx.db.insert("events", {
          slug: "e",
          title: "E",
          isFeatured: false,
          createdById: anu.id as Id<"users">,
        })) as string,
    );
    const { id } = await createAlbum(be, anu, { eventId, title: "A" });
    const res = await startUploads(
      be,
      anu,
      id,
      [
        { name: "p.jpg", type: "image/jpeg", size: 5 },
        { name: "v.mp4", type: "video/mp4", size: 5 },
      ],
      planner,
      "PHOTO",
    );
    expect(res.accepted.map((a) => a.name)).toEqual(["p.jpg"]);
    expect(res.rejected).toEqual([
      { index: 1, name: "v.mp4", message: expect.stringContaining("Switch to Videos") },
    ]);
  });

  it("lists every visible photo and video newest first, never other people's Private or trashed ones", async () => {
    const { t, be } = harness();
    const george = await makeUser(t, { email: "g@x.co", role: "OWNER" });
    const anu = await makeUser(t, { email: "a@x.co", role: "MEMBER" });
    const eventId = await t.run(
      async (ctx) =>
        (await ctx.db.insert("events", {
          slug: "w",
          title: "Wedding",
          isFeatured: true,
          createdById: george.id as Id<"users">,
        })) as string,
    );
    const pub = await createAlbum(be, anu, { eventId, title: "Shared" });
    await setVisibility(be, anu, pub.id, "PUBLIC");
    const priv = await createAlbum(be, anu, { eventId, title: "Anu only" });
    const gone = await createAlbum(be, george, { eventId, title: "Trashed" });
    const item = (albumId: string, type: "PHOTO" | "VIDEO", sortAt: number) =>
      t.run((ctx) =>
        ctx.db.insert("mediaItems", {
          albumId: albumId as Id<"albums">,
          uploaderId: anu.id as Id<"users">,
          type,
          originalKey: "k",
          bytes: 1,
          status: "READY",
          sortAt,
          thumbKey: "t",
          displayKey: "d",
        }),
      );
    await item(pub.id, "PHOTO", 100);
    await item(pub.id, "VIDEO", 300);
    await item(priv.id, "PHOTO", 200);
    await item(gone.id, "PHOTO", 400);
    await trashAlbum(be, george, gone.id);

    const page = (viewerId: string, type?: "PHOTO" | "VIDEO") =>
      t.query(api.library.page, {
        secret: TEST_SECRET,
        viewerId,
        type,
        paginationOpts: { numItems: 50, cursor: null },
      });

    const forGeorge = await page(george.id);
    expect(forGeorge.items.map((m) => [m.albumTitle, m.sortAt])).toEqual([
      ["Shared", 300],
      ["Shared", 100],
    ]);
    expect((await page(anu.id)).items.map((m) => m.sortAt)).toEqual([300, 200, 100]);
    expect((await page(george.id, "VIDEO")).items.map((m) => m.type)).toEqual(["VIDEO"]);
    expect(forGeorge.isDone).toBe(true);
    expect(vi.isMockFunction(planner)).toBe(false);
  });
});
