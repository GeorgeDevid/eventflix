import { readFileSync } from "node:fs";
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { processPhoto } from "../photo";

async function phoneJpeg() {
  // 1200×800 landscape pixels, tagged "rotate 90°" like a phone held upright, with GPS and a capture date.
  return sharp({ create: { width: 1200, height: 800, channels: 3, background: { r: 201, g: 24, b: 74 } } })
    .jpeg()
    .withMetadata({ orientation: 6 })
    .withExifMerge({
      IFD0: { Make: "TestPhone" },
      IFD2: { DateTimeOriginal: "2026:12:31 16:05:00" },
      IFD3: {
        GPSLatitudeRef: "N",
        GPSLatitude: "10/1 11/1 0/1",
        GPSLongitudeRef: "E",
        GPSLongitude: "76/1 23/1 0/1",
      },
    })
    .toBuffer();
}

describe("processPhoto", () => {
  it("turns a sideways phone photo upright and sizes the copies", async () => {
    const out = await processPhoto(await phoneJpeg(), "image/jpeg");
    expect({ width: out.width, height: out.height }).toEqual({ width: 800, height: 1200 });
    const thumb = await sharp(out.thumb).metadata();
    const display = await sharp(out.display).metadata();
    expect(thumb).toMatchObject({ format: "webp", width: 320, height: 480 });
    expect(display).toMatchObject({ format: "webp", width: 800, height: 1200 }); // never enlarged
  });

  it("removes EXIF, including GPS location, from the copies", async () => {
    const out = await processPhoto(await phoneJpeg(), "image/jpeg");
    for (const buf of [out.thumb, out.display]) {
      const meta = await sharp(buf).metadata();
      expect(meta.exif).toBeUndefined();
      expect(buf.includes(Buffer.from("TestPhone"))).toBe(false);
    }
  });

  it("reads when the photo was taken", async () => {
    const out = await processPhoto(await phoneJpeg(), "image/jpeg");
    expect(out.takenAt?.toISOString().slice(0, 16)).toBe("2026-12-31T16:05");
  });

  it("converts iPhone HEIC photos", async () => {
    const out = await processPhoto(readFileSync("test/fixtures/sample.heic"));
    const thumb = await sharp(out.thumb).metadata();
    expect(thumb.format).toBe("webp");
    expect(Math.max(thumb.width!, thumb.height!)).toBe(480);
    expect(out.width * out.height).toBe(640 * 480);
  });

  it("shrinks large photos to 1920 on the long side", async () => {
    const big = await sharp({ create: { width: 4032, height: 3024, channels: 3, background: "#e9b949" } })
      .jpeg()
      .toBuffer();
    const out = await processPhoto(big, "image/jpeg");
    expect(await sharp(out.display).metadata()).toMatchObject({ width: 1920, height: 1440 });
  });
});
