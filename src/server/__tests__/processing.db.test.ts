import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@prisma/client";
import sharp from "sharp";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { processMedia, type Storage } from "../processing";

const url = process.env.TEST_DATABASE_URL;
const d = url ? describe : describe.skip;
const db = url
  ? new PrismaClient({ adapter: new PrismaPg({ connectionString: url }) })
  : (null as unknown as PrismaClient);

function memoryStorage(seed: Record<string, Buffer> = {}) {
  const files = new Map(Object.entries(seed));
  const storage: Storage = {
    get: async (k) => {
      const f = files.get(k);
      if (!f) throw new Error("NoSuchKey");
      return f;
    },
    put: async (k, b) => void files.set(k, b),
  };
  return { files, storage };
}

async function item(type: "PHOTO" | "VIDEO", key: string) {
  await db.$executeRawUnsafe(`TRUNCATE "MediaItem","Album","Event","User" CASCADE`);
  const u = await db.user.create({ data: { email: "p@x.co", name: "P" } });
  const e = await db.event.create({ data: { slug: "e", title: "E", createdById: u.id } });
  const a = await db.album.create({ data: { ownerId: u.id, eventId: e.id, title: "A" } });
  return db.mediaItem.create({
    data: {
      id: "med1",
      albumId: a.id,
      uploaderId: u.id,
      type,
      originalKey: key,
      bytes: BigInt(1),
      status: "PROCESSING",
    },
  });
}

d("processMedia", () => {
  beforeEach(async () => {});
  afterAll(async () => {
    await db.$disconnect();
  });

  it("writes thumbnail and display copies and marks the photo READY", async () => {
    await item("PHOTO", "originals/a/med1.jpg");
    const jpg = await sharp({ create: { width: 2000, height: 1000, channels: 3, background: "#c9184a" } })
      .jpeg()
      .toBuffer();
    const { files, storage } = memoryStorage({ "originals/a/med1.jpg": jpg });
    expect(await processMedia(db, "med1", storage)).toBe("READY");
    expect([...files.keys()].sort()).toEqual([
      "derived/med1/display_1920.webp",
      "derived/med1/thumb_480.webp",
      "originals/a/med1.jpg",
    ]);
    expect(await db.mediaItem.findUnique({ where: { id: "med1" } })).toMatchObject({
      status: "READY",
      width: 2000,
      height: 1000,
      thumbKey: "derived/med1/thumb_480.webp",
    });
  });

  it("marks broken files FAILED instead of crashing", async () => {
    await item("PHOTO", "originals/a/med1.jpg");
    const { storage } = memoryStorage({ "originals/a/med1.jpg": Buffer.from("not an image") });
    expect(await processMedia(db, "med1", storage)).toBe("FAILED");
  });

  it("leaves videos for the video pipeline", async () => {
    await item("VIDEO", "originals/a/med1.mp4");
    expect(await processMedia(db, "med1", memoryStorage().storage)).toBe("PROCESSING");
  });
});
