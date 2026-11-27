import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@prisma/client";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { NotFoundError, type Viewer } from "@/lib/access";
import {
  abortMediaUpload,
  AlbumError,
  completeMediaUpload,
  createAlbum,
  getAlbumForViewer,
  listMyAlbums,
  restoreAlbum,
  setVisibility,
  startUploads,
  trashAlbum,
  type Planner,
} from "../albums";

// Only a dedicated test database: these tests empty the tables they use.
const url = process.env.TEST_DATABASE_URL;
const d = url ? describe : describe.skip;
const db = url
  ? new PrismaClient({ adapter: new PrismaPg({ connectionString: url }) })
  : (null as unknown as PrismaClient);

const planner: Planner = async (key, _type, bytes) =>
  bytes > 10
    ? { kind: "multipart", key, uploadId: "UP-1", partSize: 10, urls: ["p1", "p2"] }
    : { kind: "single", key, url: `https://s3/${key}` };

let george: Viewer, anu: Viewer, admin: Viewer, elder: Viewer;
let eventId: string, fnId: string, otherFnId: string;

async function setup() {
  await db.$executeRawUnsafe(
    `TRUNCATE "LoginAttempt","Session","PasswordReset","Invite","AuditLog","MediaItem","AlbumTag","Album","Function","Event","User" CASCADE`,
  );
  const mk = (email: string, role: "OWNER" | "ADMIN" | "MEMBER" | "VIEWER") =>
    db.user.create({
      data: { email, name: email.split("@")[0], role },
      select: { id: true, role: true, status: true },
    });
  [george, anu, admin, elder] = await Promise.all([
    mk("george@x.co", "OWNER"),
    mk("anu@x.co", "MEMBER"),
    mk("admin@x.co", "ADMIN"),
    mk("elder@x.co", "VIEWER"),
  ]);
  const ev = await db.event.create({
    data: {
      slug: "w",
      title: "Wedding",
      createdById: george.id,
      functions: { create: [{ name: "Reception" }] },
    },
    include: { functions: true },
  });
  const other = await db.event.create({
    data: {
      slug: "o",
      title: "Other",
      createdById: george.id,
      functions: { create: [{ name: "Ceremony" }] },
    },
    include: { functions: true },
  });
  eventId = ev.id;
  fnId = ev.functions[0].id;
  otherFnId = other.functions[0].id;
}

d("albums against Postgres", () => {
  beforeEach(setup);
  afterAll(async () => {
    await db.$disconnect();
  });

  it("new albums start Private and only the owner can open them", async () => {
    const { id } = await createAlbum(db, anu, {
      eventId,
      functionId: fnId,
      title: "  Reception —  Anu's phone ",
    });
    const mine = await getAlbumForViewer(db, anu, id);
    expect(mine).toMatchObject({ title: "Reception — Anu's phone", visibility: "PRIVATE", canEdit: true });
    for (const v of [george, admin, elder])
      await expect(getAlbumForViewer(db, v, id)).rejects.toBeInstanceOf(NotFoundError);
  });

  it("Public albums are visible to everyone but editable only by the owner, with an audit entry", async () => {
    const { id } = await createAlbum(db, anu, { eventId, title: "Dance floor" });
    await expect(setVisibility(db, george, id, "PUBLIC")).rejects.toBeInstanceOf(NotFoundError);
    await setVisibility(db, anu, id, "PUBLIC");
    expect(await getAlbumForViewer(db, elder, id)).toMatchObject({ visibility: "PUBLIC", canEdit: false });
    const log = await db.auditLog.findFirst({ where: { targetId: id, action: "album.visibility.changed" } });
    expect(log?.detail).toEqual({ from: "PRIVATE", to: "PUBLIC" });
  });

  it("validates titles, events and functions; viewers can't create albums", async () => {
    await expect(createAlbum(db, anu, { eventId, title: "   " })).rejects.toBeInstanceOf(AlbumError);
    await expect(createAlbum(db, anu, { eventId, functionId: otherFnId, title: "x" })).rejects.toThrow(
      "isn't part of this event",
    );
    await expect(createAlbum(db, elder, { eventId, title: "x" })).rejects.toBeInstanceOf(NotFoundError);
  });

  it("upload lifecycle: start → complete updates counts and cover; rejects bad files and other people's albums", async () => {
    const { id } = await createAlbum(db, anu, { eventId, title: "Photos" });
    await expect(
      startUploads(db, george, id, [{ name: "a.jpg", type: "image/jpeg", size: 5 }], planner),
    ).rejects.toBeInstanceOf(NotFoundError);

    const res = await startUploads(
      db,
      anu,
      id,
      [
        { name: "small.jpg", type: "image/jpeg", size: 5 },
        { name: "big.mov", type: "video/quicktime", size: 15 },
        { name: "notes.pdf", type: "application/pdf", size: 5 },
      ],
      planner,
    );
    expect(res.rejected).toEqual([{ name: "notes.pdf", message: expect.stringContaining("Only JPG") }]);
    expect(res.accepted.map((a) => a.plan.kind)).toEqual(["single", "multipart"]);
    expect(res.accepted[0].plan.key).toMatch(new RegExp(`^originals/${id}/[A-Za-z0-9_-]+\\.jpg$`));

    const complete = vi.fn().mockResolvedValue(undefined);
    await completeMediaUpload(db, anu, res.accepted[0].mediaId, {}, complete);
    await completeMediaUpload(
      db,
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
    await completeMediaUpload(db, anu, res.accepted[0].mediaId, {}, complete);
    const album = await db.album.findUniqueOrThrow({ where: { id } });
    expect(album.itemCount).toBe(2);
    expect(album.bytesTotal).toBe(BigInt(20));
    expect(album.coverMediaId).toBe(res.accepted[0].mediaId);

    await expect(
      completeMediaUpload(db, george, res.accepted[0].mediaId, {}, complete),
    ).rejects.toBeInstanceOf(NotFoundError);
  });

  it("aborting removes an unfinished upload", async () => {
    const { id } = await createAlbum(db, anu, { eventId, title: "Photos" });
    const { accepted } = await startUploads(
      db,
      anu,
      id,
      [{ name: "big.mp4", type: "video/mp4", size: 25 }],
      planner,
    );
    const abort = vi.fn().mockResolvedValue(undefined);
    await abortMediaUpload(db, anu, accepted[0].mediaId, "UP-1", abort);
    expect(abort).toHaveBeenCalledWith(accepted[0].plan.key, "UP-1");
    expect(await db.mediaItem.count()).toBe(0);
  });

  it("trash hides an album from everyone but its owner, and restore brings it back", async () => {
    const { id } = await createAlbum(db, anu, { eventId, title: "Oops" });
    await setVisibility(db, anu, id, "PUBLIC");
    await trashAlbum(db, anu, id);
    await expect(getAlbumForViewer(db, elder, id)).rejects.toBeInstanceOf(NotFoundError);
    expect((await listMyAlbums(db, anu)).trashed).toHaveLength(1);
    await expect(
      startUploads(db, anu, id, [{ name: "a.jpg", type: "image/jpeg", size: 5 }], planner),
    ).rejects.toBeInstanceOf(AlbumError);
    await restoreAlbum(db, anu, id);
    expect(await getAlbumForViewer(db, elder, id)).toMatchObject({ visibility: "PUBLIC" });
  });
});
