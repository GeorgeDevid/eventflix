import sharp from "sharp";
import { describe, expect, it } from "vitest";
import type { Id } from "../../../convex/_generated/dataModel";
import { processMedia, type Storage } from "../processing";
import { harness, makeProcessingItem } from "./convex-harness";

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

describe("processMedia", () => {
  it("writes thumbnail and display copies and marks the photo READY", async () => {
    const { t, be } = harness();
    const id = await makeProcessingItem(t, "PHOTO", "jpg");
    const jpg = await sharp({ create: { width: 2000, height: 1000, channels: 3, background: "#c9184a" } })
      .jpeg()
      .toBuffer();
    const { files, storage } = memoryStorage({ [`originals/a/${id}.jpg`]: jpg });
    expect(await processMedia(be, id, storage)).toBe("READY");
    expect([...files.keys()].sort()).toEqual([
      `derived/${id}/display_1920.webp`,
      `derived/${id}/thumb_480.webp`,
      `originals/a/${id}.jpg`,
    ]);
    expect(await t.run((ctx) => ctx.db.get(id as Id<"mediaItems">))).toMatchObject({
      status: "READY",
      width: 2000,
      height: 1000,
      thumbKey: `derived/${id}/thumb_480.webp`,
    });
  });

  it("marks broken files FAILED instead of crashing", async () => {
    const { t, be } = harness();
    const id = await makeProcessingItem(t, "PHOTO", "jpg");
    const { storage } = memoryStorage({ [`originals/a/${id}.jpg`]: Buffer.from("not an image") });
    expect(await processMedia(be, id, storage)).toBe("FAILED");
    expect((await t.run((ctx) => ctx.db.get(id as Id<"mediaItems">)))?.status).toBe("FAILED");
  });

  it("leaves videos for the video pipeline", async () => {
    const { t, be } = harness();
    const id = await makeProcessingItem(t, "VIDEO", "mp4");
    expect(await processMedia(be, id, memoryStorage().storage)).toBe("PROCESSING");
  });
});
