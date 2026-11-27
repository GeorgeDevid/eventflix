import "dotenv/config";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@prisma/client";
import { afterAll, describe, expect, it } from "vitest";
import type { Storage } from "../processing";
import { reconcileVideo, transcodeLocally } from "../video";

const hasFfmpeg = (() => {
  try {
    execFileSync("ffmpeg", ["-version"], { stdio: "ignore" });
    return true;
  } catch {
    return false;
  }
})();
const url = process.env.TEST_DATABASE_URL;
const d = url && hasFfmpeg ? describe : describe.skip;
const db = url
  ? new PrismaClient({ adapter: new PrismaPg({ connectionString: url }) })
  : (null as unknown as PrismaClient);

function sampleVideo() {
  const dir = mkdtempSync(join(tmpdir(), "ef-vid-"));
  const file = join(dir, "in.mp4");
  execFileSync("ffmpeg", [
    "-v",
    "error",
    "-f",
    "lavfi",
    "-i",
    "testsrc=duration=7:size=1280x720:rate=24",
    "-f",
    "lavfi",
    "-i",
    "sine=duration=7",
    "-c:v",
    "libx264",
    "-pix_fmt",
    "yuv420p",
    "-c:a",
    "aac",
    "-shortest",
    file,
  ]);
  return readFileSync(file);
}

d("video pipeline", () => {
  afterAll(async () => {
    await db.$disconnect();
  });

  it("transcodes to poster + HLS, writes meta.json last, and the reconciler marks it READY", async () => {
    await db.$executeRawUnsafe(`TRUNCATE "MediaItem","Album","Event","User" CASCADE`);
    const u = await db.user.create({ data: { email: "v@x.co", name: "V" } });
    const e = await db.event.create({ data: { slug: "e", title: "E", createdById: u.id } });
    const a = await db.album.create({ data: { ownerId: u.id, eventId: e.id, title: "A" } });
    await db.mediaItem.create({
      data: {
        id: "vid1",
        albumId: a.id,
        uploaderId: u.id,
        type: "VIDEO",
        originalKey: "originals/a/vid1.mp4",
        bytes: BigInt(1),
        status: "PROCESSING",
      },
    });

    const files = new Map<string, { body: Buffer; type: string }>([
      ["originals/a/vid1.mp4", { body: sampleVideo(), type: "video/mp4" }],
    ]);
    const order: string[] = [];
    const storage: Storage = {
      get: async (k) => {
        const f = files.get(k);
        if (!f) throw new Error("NoSuchKey");
        return f.body;
      },
      put: async (k, body, type) => {
        order.push(k);
        files.set(k, { body, type });
      },
    };

    expect(await reconcileVideo(db, "vid1", storage)).toBe(false); // nothing yet
    await transcodeLocally({ id: "vid1", originalKey: "originals/a/vid1.mp4" }, storage);

    expect(order.at(-1)).toBe("derived/vid1/meta.json");
    expect(files.get("derived/vid1/hls/master.m3u8")?.type).toBe("application/vnd.apple.mpegurl");
    expect(files.get("derived/vid1/hls/0/seg_0000.ts")?.type).toBe("video/mp2t");
    expect(files.get("derived/vid1/poster.jpg")?.type).toBe("image/jpeg");

    expect(await reconcileVideo(db, "vid1", storage)).toBe(true);
    const item = await db.mediaItem.findUniqueOrThrow({ where: { id: "vid1" } });
    expect(item).toMatchObject({
      status: "READY",
      width: 1280,
      height: 720,
      hlsKey: "derived/vid1/hls/master.m3u8",
      posterKey: "derived/vid1/poster.jpg",
    });
    expect(item.durationSec).toBeCloseTo(7, 0);
    expect(await reconcileVideo(db, "vid1", storage)).toBe(false); // idempotent
  }, 60000);
});
