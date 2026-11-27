import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Id } from "../../../convex/_generated/dataModel";
import { NotFoundError, type Viewer } from "@/lib/access";
import {
  abortMediaUpload,
  AlbumError,
  completeMediaUpload,
  createAlbum,
  deleteMediaItem,
  getAlbumForViewer,
  renameAlbum,
  setAlbumCover,
  listMyAlbums,
  restoreAlbum,
  setVisibility,
  startUploads,
  trashAlbum,
  type Planner,
} from "../albums";
import type { Backend } from "../backend";
import { harness, makeUser } from "./convex-harness";

const planner: Planner = async (key, _type, bytes) =>
  bytes > 10
    ? { kind: "multipart", key, uploadId: "UP-1", partSize: 10, urls: ["p1", "p2"] }
    : { kind: "single", key, url: `https://s3/${key}` };

let t: ReturnType<typeof harness>["t"], be: Backend;
let george: Viewer, anu: Viewer, admin: Viewer, elder: Viewer;
let eventId: string, fnId: string, otherFnId: string;

async function setup() {
  ({ t, be } = harness());
  [george, anu, admin, elder] = await Promise.all([
    makeUser(t, { email: "george@x.co", role: "OWNER" }),
    makeUser(t, { email: "anu@x.co", role: "MEMBER" }),
    makeUser(t, { email: "admin@x.co", role: "ADMIN" }),
    makeUser(t, { email: "elder@x.co", role: "VIEWER" }),
  ]);
  const ids = await t.run(async (ctx) => {
    const createdById = george.id as Id<"users">;
    const ev = await ctx.db.insert("events", { slug: "w", title: "Wedding", isFeatured: false, createdById });
    const fn = await ctx.db.insert("functions", { eventId: ev, name: "Reception", sortOrder: 0 });
    const other = await ctx.db.insert("events", {
      slug: "o",
      title: "Other",
      isFeatured: false,
      createdById,
    });
    const otherFn = await ctx.db.insert("functions", { eventId: other, name: "Ceremony", sortOrder: 0 });
    return { ev, fn, otherFn };
  });
  eventId = ids.ev;
  fnId = ids.fn;
  otherFnId = ids.otherFn;
}

describe("albums on Convex", () => {
  beforeEach(setup);

  it("new albums start Private and only the owner can open them", async () => {
    const { id } = await createAlbum(be, anu, {
      eventId,
      functionId: fnId,
      title: "  Reception —  Anu's phone ",
    });
    const mine = await getAlbumForViewer(be, anu, id);
    expect(mine).toMatchObject({ title: "Reception — Anu's phone", visibility: "PRIVATE", canEdit: true });
    for (const v of [george, admin, elder])
      await expect(getAlbumForViewer(be, v, id)).rejects.toBeInstanceOf(NotFoundError);
  });

  it("Public albums are visible to everyone but editable only by the owner, with an audit entry", async () => {
    const { id } = await createAlbum(be, anu, { eventId, title: "Dance floor" });
    await expect(setVisibility(be, george, id, "PUBLIC")).rejects.toBeInstanceOf(NotFoundError);
    await setVisibility(be, anu, id, "PUBLIC");
    expect(await getAlbumForViewer(be, elder, id)).toMatchObject({ visibility: "PUBLIC", canEdit: false });
    const logs = await t.run((ctx) => ctx.db.query("auditLogs").collect());
    const log = logs.find((l) => l.targetId === id && l.action === "album.visibility.changed");
    expect(log?.detail).toEqual({ from: "PRIVATE", to: "PUBLIC" });
  });

  it("validates titles, events and functions; viewers can't create albums", async () => {
    await expect(createAlbum(be, anu, { eventId, title: "   " })).rejects.toBeInstanceOf(AlbumError);
    await expect(createAlbum(be, anu, { eventId, functionId: otherFnId, title: "x" })).rejects.toThrow(
      "isn't part of this event",
    );
    await expect(createAlbum(be, elder, { eventId, title: "x" })).rejects.toBeInstanceOf(NotFoundError);
  });

  it("upload lifecycle: start → complete updates counts and cover; rejects bad files and other people's albums", async () => {
    const { id } = await createAlbum(be, anu, { eventId, title: "Photos" });
    await expect(
      startUploads(be, george, id, [{ name: "a.jpg", type: "image/jpeg", size: 5 }], planner),
    ).rejects.toBeInstanceOf(NotFoundError);

    const res = await startUploads(
      be,
      anu,
      id,
      [
        { name: "small.jpg", type: "image/jpeg", size: 5 },
        { name: "big.mov", type: "video/quicktime", size: 15 },
        { name: "notes.pdf", type: "application/pdf", size: 5 },
      ],
      planner,
    );
    expect(res.rejected).toEqual([
      { index: 2, name: "notes.pdf", message: expect.stringContaining("Only JPG") },
    ]);
    expect(res.accepted.map((a) => a.plan.kind)).toEqual(["single", "multipart"]);
    expect(res.accepted[0].plan.key).toMatch(new RegExp(`^originals/${id}/[A-Za-z0-9_-]+\\.jpg$`));

    const complete = vi.fn().mockResolvedValue(undefined);
    await completeMediaUpload(be, anu, res.accepted[0].mediaId, {}, complete);
    await completeMediaUpload(
      be,
      anu,
      res.accepted[1].mediaId,
      {
        uploadId: "UP-1",
        parts: [
          { partNumber: 1, etag: "e1" },
          { partNumber: 2, etag: "e2" },
        ],
      },
      complete,
    );
    expect(complete).toHaveBeenCalledTimes(1);
    expect(complete).toHaveBeenCalledWith(res.accepted[1].plan.key, "UP-1", [
      { partNumber: 1, etag: "e1" },
      { partNumber: 2, etag: "e2" },
    ]);

    // completing twice is harmless
    await completeMediaUpload(be, anu, res.accepted[0].mediaId, {}, complete);
    const album = await t.run((ctx) => ctx.db.get(id as Id<"albums">));
    expect(album?.itemCount).toBe(2);
    expect(album?.bytesTotal).toBe(20);
    expect(album?.coverMediaId).toBe(res.accepted[0].mediaId);

    await expect(
      completeMediaUpload(be, george, res.accepted[0].mediaId, {}, complete),
    ).rejects.toBeInstanceOf(NotFoundError);
  });

  it("aborting removes an unfinished upload", async () => {
    const { id } = await createAlbum(be, anu, { eventId, title: "Photos" });
    const { accepted } = await startUploads(
      be,
      anu,
      id,
      [{ name: "big.mp4", type: "video/mp4", size: 25 }],
      planner,
    );
    const abort = vi.fn().mockResolvedValue(undefined);
    await abortMediaUpload(be, anu, accepted[0].mediaId, "UP-1", abort);
    expect(abort).toHaveBeenCalledWith(accepted[0].plan.key, "UP-1");
    expect(await t.run((ctx) => ctx.db.query("mediaItems").collect())).toHaveLength(0);
  });

  it("trash hides an album from everyone but its owner, and restore brings it back", async () => {
    const { id } = await createAlbum(be, anu, { eventId, title: "Oops" });
    await setVisibility(be, anu, id, "PUBLIC");
    await trashAlbum(be, anu, id);
    await expect(getAlbumForViewer(be, elder, id)).rejects.toBeInstanceOf(NotFoundError);
    expect((await listMyAlbums(be, anu)).trashed).toHaveLength(1);
    await expect(
      startUploads(be, anu, id, [{ name: "a.jpg", type: "image/jpeg", size: 5 }], planner),
    ).rejects.toBeInstanceOf(AlbumError);
    await restoreAlbum(be, anu, id);
    expect(await getAlbumForViewer(be, elder, id)).toMatchObject({ visibility: "PUBLIC" });
  });

  it("malformed or missing ids look the same as albums you can't see", async () => {
    await expect(getAlbumForViewer(be, anu, "not-an-id")).rejects.toBeInstanceOf(NotFoundError);
    await expect(setVisibility(be, anu, "123", "PUBLIC")).rejects.toBeInstanceOf(NotFoundError);
  });

  it("owners rename albums and delete items; counts, cover and S3 cleanup follow", async () => {
    const { id } = await createAlbum(be, anu, { eventId, title: "Photos" });
    await expect(renameAlbum(be, george, id, "Mine now")).rejects.toBeInstanceOf(NotFoundError);
    await expect(renameAlbum(be, anu, id, "  ")).rejects.toBeInstanceOf(AlbumError);
    await renameAlbum(be, anu, id, "Haldi — Anu's phone", "Morning of the wedding");
    expect(await getAlbumForViewer(be, anu, id)).toMatchObject({
      title: "Haldi — Anu's phone",
      description: "Morning of the wedding",
    });

    const { accepted } = await startUploads(
      be,
      anu,
      id,
      [
        { name: "a.jpg", type: "image/jpeg", size: 5 },
        { name: "b.jpg", type: "image/jpeg", size: 7 },
      ],
      planner,
    );
    const noop = vi.fn().mockResolvedValue(undefined);
    for (const a of accepted) await completeMediaUpload(be, anu, a.mediaId, {}, noop);
    await t.run(async (ctx) => {
      for (const a of accepted) await ctx.db.patch(a.mediaId as Id<"mediaItems">, { status: "READY" });
    });
    const [first, second] = accepted.map((a) => a.mediaId);
    expect((await getAlbumForViewer(be, anu, id)).coverMediaId).toBe(first);

    await setAlbumCover(be, anu, second);
    expect((await getAlbumForViewer(be, anu, id)).coverMediaId).toBe(second);

    const remove = vi.fn().mockResolvedValue(undefined);
    await expect(deleteMediaItem(be, george, second, remove)).rejects.toBeInstanceOf(NotFoundError);
    await deleteMediaItem(be, anu, second, remove);
    expect(remove).toHaveBeenCalledWith(second, accepted[1].plan.key);
    const after = await getAlbumForViewer(be, anu, id);
    expect(after).toMatchObject({ itemCount: 1, coverMediaId: first });
    expect(after.items.map((m) => m.id)).toEqual([first]);
    const album = await t.run((ctx) => ctx.db.get(id as Id<"albums">));
    expect(album?.bytesTotal).toBe(5);
  });

  it("skips files already in the album and repeats within one batch (EF-124)", async () => {
    const { id } = await createAlbum(be, anu, { eventId, title: "Dupes" });
    const fp = (c: string) => `fp1:${c.repeat(64)}`;
    const first = await startUploads(
      be,
      anu,
      id,
      [
        { name: "a.jpg", type: "image/jpeg", size: 5, fingerprint: fp("a") },
        { name: "a copy.jpg", type: "image/jpeg", size: 5, fingerprint: fp("a") },
        { name: "b.jpg", type: "image/jpeg", size: 5, fingerprint: "not-a-fingerprint" },
      ],
      planner,
    );
    expect(first.accepted.map((a) => a.index)).toEqual([0, 2]);
    expect(first.rejected).toEqual([
      { index: 1, name: "a copy.jpg", message: "Already in this album, skipped.", duplicate: true },
    ]);

    // Until the first upload finishes, picking the same file again is allowed (e.g. a retry).
    const again = await startUploads(
      be,
      anu,
      id,
      [{ name: "a.jpg", type: "image/jpeg", size: 5, fingerprint: fp("a") }],
      planner,
    );
    expect(again.accepted).toHaveLength(1);

    await completeMediaUpload(be, anu, first.accepted[0].mediaId, {}, vi.fn().mockResolvedValue(undefined));
    const later = await startUploads(
      be,
      anu,
      id,
      [{ name: "a-renamed.jpg", type: "image/jpeg", size: 5, fingerprint: fp("a") }],
      planner,
    );
    expect(later.accepted).toHaveLength(0);
    expect(later.rejected[0]).toMatchObject({ duplicate: true });

    // The same photo in a different album is fine.
    const other = await createAlbum(be, anu, { eventId, title: "Other" });
    const elsewhere = await startUploads(
      be,
      anu,
      other.id,
      [{ name: "a.jpg", type: "image/jpeg", size: 5, fingerprint: fp("a") }],
      planner,
    );
    expect(elsewhere.accepted).toHaveLength(1);
  });
});
