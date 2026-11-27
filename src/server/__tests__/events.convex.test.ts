import { describe, expect, it } from "vitest";
import { NotFoundError } from "@/lib/access";
import { api } from "../../../convex/_generated/api";
import { AlbumError, createAlbum } from "../albums";
import { createEvent, updateEvent } from "../events";
import { harness, makeUser, TEST_SECRET } from "./convex-harness";

describe("events", () => {
  it("owner and admins manage events; members can't; one featured at a time; functions keep their albums", async () => {
    const { t, be } = harness();
    const george = await makeUser(t, { email: "g@x.co", role: "OWNER" });
    const admin = await makeUser(t, { email: "ad@x.co", role: "ADMIN" });
    const anu = await makeUser(t, { email: "a@x.co", role: "MEMBER" });

    await expect(
      createEvent(be, anu, { title: "Nope", isFeatured: false, functions: [] }),
    ).rejects.toBeInstanceOf(NotFoundError);
    await expect(
      createEvent(be, george, { title: "  ", isFeatured: false, functions: [] }),
    ).rejects.toBeInstanceOf(AlbumError);
    await expect(
      createEvent(be, george, { title: "X", startDate: 10, endDate: 5, isFeatured: false, functions: [] }),
    ).rejects.toThrow("before the start");

    const first = await createEvent(be, george, {
      title: "George & Tess Wedding",
      isFeatured: true,
      functions: ["Ceremony", " Reception ", "ceremony", ""],
    });
    const second = await createEvent(be, admin, {
      title: "George & Tess Wedding",
      isFeatured: true,
      functions: ["Mehndi"],
    });
    const list = await t.query(api.events.list, { secret: TEST_SECRET, viewerId: anu.id });
    expect(list.map((e) => [e.title, e.isFeatured, e.functions])).toEqual([
      ["George & Tess Wedding", true, ["Mehndi"]],
      ["George & Tess Wedding", false, ["Ceremony", "Reception"]],
    ]);
    const slugs = await t.run(async (ctx) =>
      (await ctx.db.query("events").collect()).map((e) => e.slug).sort(),
    );
    expect(slugs).toEqual(["george-tess-wedding", "george-tess-wedding-2"]);

    const view = await t.query(api.events.get, {
      secret: TEST_SECRET,
      viewerId: anu.id,
      eventId: first.id,
      now: Date.now(),
    });
    const ceremony = view.functions.find((f) => f.name === "Ceremony")!;
    await createAlbum(be, anu, { eventId: first.id, functionId: ceremony.id, title: "Vows" });

    await expect(
      updateEvent(be, george, first.id, { title: "W", isFeatured: false, functions: ["Reception"] }),
    ).rejects.toThrow('"Ceremony" still has albums');
    await updateEvent(be, george, first.id, {
      title: "George & Tess Wedding",
      isFeatured: false,
      functions: ["Thale Divasam", "CEREMONY", "Reception"],
    });
    const after = await t.query(api.events.get, {
      secret: TEST_SECRET,
      viewerId: anu.id,
      eventId: first.id,
      now: Date.now(),
    });
    expect(after.functions.map((f) => f.name)).toEqual(["Thale Divasam", "CEREMONY", "Reception"]);
    expect(after.functions[1].id).toBe(ceremony.id); // same function, albums kept
    expect(after.groups.find((g) => g.id === ceremony.id)?.albums).toHaveLength(1); // Anu's own Private album
    expect(after.canManage).toBe(false);
    expect(second.id).toBeTruthy();
  });
});
