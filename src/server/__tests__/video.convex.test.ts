import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { Id } from "../../../convex/_generated/dataModel";
import type { Storage } from "../processing";
import { reconcileVideo, transcodeLocally } from "../video";
import { harness, makeProcessingItem } from "./convex-harness";

const hasFfmpeg = (() => {
  try {
    execFileSync("ffmpeg", ["-version"], { stdio: "ignore" });
    return true;
  } catch {
    return false;
  }
})();
const d = hasFfmpeg ? describe : describe.skip;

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
  it("transcodes to poster + HLS, writes meta.json last, and the reconciler marks it READY", async () => {
    const { t, be } = harness();
    const id = await makeProcessingItem(t, "VIDEO", "mp4");
    const original = `originals/a/${id}.mp4`;

    const files = new Map<string, { body: Buffer; type: string }>([
      [original, { body: sampleVideo(), type: "video/mp4" }],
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

    expect(await reconcileVideo(be, id, storage)).toBe(false); // nothing yet
    await transcodeLocally({ id, originalKey: original }, storage);

    expect(order.at(-1)).toBe(`derived/${id}/meta.json`);
    expect(files.get(`derived/${id}/hls/master.m3u8`)?.type).toBe("application/vnd.apple.mpegurl");
    expect(files.get(`derived/${id}/hls/0/seg_0000.ts`)?.type).toBe("video/mp2t");
    expect(files.get(`derived/${id}/poster.jpg`)?.type).toBe("image/jpeg");

    expect(await reconcileVideo(be, id, storage)).toBe(true);
    const item = (await t.run((ctx) => ctx.db.get(id as Id<"mediaItems">)))!;
    expect(item).toMatchObject({
      status: "READY",
      width: 1280,
      height: 720,
      hlsKey: `derived/${id}/hls/master.m3u8`,
      posterKey: `derived/${id}/poster.jpg`,
    });
    expect(item.durationSec).toBeCloseTo(7, 0);
    expect(await reconcileVideo(be, id, storage)).toBe(false); // idempotent
  }, 60000);
});
