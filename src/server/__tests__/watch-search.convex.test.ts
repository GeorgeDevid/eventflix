import { describe, expect, it } from "vitest";
import { NotFoundError } from "@/lib/access";
import { api } from "../../../convex/_generated/api";
import type { Id } from "../../../convex/_generated/dataModel";
import { createAlbum, setVisibility } from "../albums";
import { resumePosition, saveProgress } from "../watch";
import { harness, makeUser, TEST_SECRET } from "./convex-harness";

async function world() {
  const { t, be } = harness();
  const george = await makeUser(t, { email: "g@x.co", name: "George", role: "OWNER" });
  const anu = await makeUser(t, { email: "a@x.co", name: "Anu", role: "MEMBER" });
  const eventId = await t.run(async (ctx) => {
    const ev = await ctx.db.insert("events", {
      slug: "w",
      title: "George & Tess Wedding",
      isFeatured: true,
      createdById: george.id as Id<"users">,
    });
    return ev as string;
  });
  const video = async (albumId: string) =>
    t.run(async (ctx) => {
      const id = await ctx.db.insert("mediaItems", {
        albumId: albumId as Id<"albums">,
        uploaderId: anu.id as Id<"users">,
        type: "VIDEO",
        originalKey: "k",
        bytes: 1,
        status: "READY",
        durationSec: 600,
        posterKey: "derived/x/poster.jpg",
      });
      return id as string;
    });
  return { t, be, george, anu, eventId, video };
}

describe("continue watching", () => {
  it("remembers where you stopped, forgets finished videos, and respects visibility", async () => {
    const { t, be, george, anu, eventId, video } = await world();
    const dance = await createAlbum(be, anu, { eventId, title: "Sangeeth dance" });
    const clip = await video(dance.id);

    await expect(saveProgress(be, george, clip, 100, 600)).rejects.toBeInstanceOf(NotFoundError); // Private
    await setVisibility(be, anu, dance.id, "PUBLIC");

    await saveProgress(be, george, clip, 5, 600); // a peek is not remembered
    expect(await resumePosition(be, george, clip)).toBe(0);
    await saveProgress(be, george, clip, 125.7, 600);
    expect(await resumePosition(be, george, clip)).toBe(125);

    const row = await t.query(api.watch.continueWatching, {
      secret: TEST_SECRET,
      viewerId: george.id,
      now: Date.now(),
    });
    expect(row).toHaveLength(1);
    expect(row[0]).toMatchObject({ title: "Sangeeth dance", mediaId: clip, positionSec: 125 });
    expect(row[0].progress).toBeCloseTo(125 / 600);

    await setVisibility(be, anu, dance.id, "PRIVATE"); // gone from George's row once Private again
    expect(
      await t.query(api.watch.continueWatching, {
        secret: TEST_SECRET,
        viewerId: george.id,
        now: Date.now(),
      }),
    ).toHaveLength(0);

    await saveProgress(be, anu, clip, 590, 600); // finished
    expect(await resumePosition(be, anu, clip)).toBe(0);
  });
});

describe("search", () => {
  it("matches every word across title, event, function and owner, among visible albums only", async () => {
    const { t, be, george, anu, eventId } = await world();
    const shared = await createAlbum(be, anu, { eventId, title: "Dance floor" });
    await setVisibility(be, anu, shared.id, "PUBLIC");
    await createAlbum(be, anu, { eventId, title: "Dance rehearsal" }); // Private to Anu

    const search = (viewerId: string, q: string) =>
      t.query(api.browse.search, { secret: TEST_SECRET, viewerId, q, now: Date.now() });
    expect((await search(george.id, "dance")).albums.map((a) => a.title)).toEqual(["Dance floor"]);
    expect((await search(anu.id, "dance")).albums.map((a) => a.title).sort()).toEqual([
      "Dance floor",
      "Dance rehearsal",
    ]);
    expect((await search(george.id, "anu tess floor")).albums).toHaveLength(1);
    expect((await search(george.id, "dance nobody")).albums).toHaveLength(0);
    expect((await search(george.id, "wedding")).events.map((e) => e.title)).toEqual([
      "George & Tess Wedding",
    ]);
    expect(await search(george.id, "   ")).toEqual({ albums: [], events: [] });
  });
});
