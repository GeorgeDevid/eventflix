import { describe, expect, it } from "vitest";
import { api } from "../../../convex/_generated/api";
import type { Id } from "../../../convex/_generated/dataModel";
import { createAlbum, setVisibility, trashAlbum } from "../albums";
import { harness, makeUser, TEST_SECRET } from "./convex-harness";

describe("home page rows", () => {
  it("shows Public albums and my own, never someone else's Private or trashed albums", async () => {
    const { t, be } = harness();
    const george = await makeUser(t, { email: "g@x.co", role: "OWNER" });
    const anu = await makeUser(t, { email: "a@x.co", role: "MEMBER" });
    const eventId = await t.run(async (ctx) => {
      const ev = await ctx.db.insert("events", {
        slug: "w",
        title: "Wedding",
        isFeatured: true,
        createdById: george.id as Id<"users">,
      });
      await ctx.db.insert("functions", { eventId: ev, name: "Reception", sortOrder: 0 });
      return ev as string;
    });
    const shared = await createAlbum(be, anu, { eventId, title: "Shared" });
    await setVisibility(be, anu, shared.id, "PUBLIC");
    const secret = await createAlbum(be, anu, { eventId, title: "Secret" });
    const gone = await createAlbum(be, george, { eventId, title: "Gone" });
    await setVisibility(be, george, gone.id, "PUBLIC");
    await trashAlbum(be, george, gone.id);
    const georgeOwn = await createAlbum(be, george, { eventId, title: "George private" });

    const home = (viewerId: string) =>
      t.query(api.browse.home, { secret: TEST_SECRET, viewerId, now: Date.now() });
    const titles = (h: Awaited<ReturnType<typeof home>>) =>
      [...new Set(h.rows.flatMap((r) => r.albums.map((a) => a.title)))].sort();

    const forGeorge = await home(george.id);
    expect(titles(forGeorge)).toEqual(["George private", "Shared"]);
    expect(forGeorge.hero).toMatchObject({ title: "Wedding", functions: ["Reception"], albumCount: 2 });
    expect(forGeorge.rows.find((r) => r.id === "mine")?.albums.map((a) => a.id)).toEqual([georgeOwn.id]);

    const forAnu = await home(anu.id);
    expect(titles(forAnu)).toEqual(["Secret", "Shared"]);
    expect(secret.id).toBeTruthy();
  });
});
