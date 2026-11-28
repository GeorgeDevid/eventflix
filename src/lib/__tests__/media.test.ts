import { describe, expect, it } from "vitest";
import { checkUpload, derivedKeys, GB, MB, originalKey, PART_SIZE, partCount } from "../media";

describe("checkUpload", () => {
  it("accepts phone photos and videos", () => {
    expect(checkUpload("image/heic", 3 * MB)).toEqual({ ok: true, kind: "PHOTO", ext: "heic" });
    expect(checkUpload("video/quicktime", 2 * GB)).toEqual({ ok: true, kind: "VIDEO", ext: "mov" });
  });
  it("enforces size limits", () => {
    expect(checkUpload("image/jpeg", 50 * MB).ok).toBe(true);
    expect(checkUpload("image/jpeg", 50 * MB + 1)).toMatchObject({ ok: false, reason: "too-large" });
    expect(checkUpload("video/mp4", 5 * GB + 1)).toMatchObject({ ok: false, reason: "too-large" });
    expect(checkUpload("video/mp4", 0)).toMatchObject({ ok: false, reason: "empty-file" });
  });
  it("rejects other file types", () => {
    expect(checkUpload("application/pdf", 1000)).toMatchObject({ ok: false, reason: "unsupported-type" });
  });
});

describe("partCount", () => {
  it("splits into 10 MB parts", () => {
    expect(partCount(1)).toBe(1);
    expect(partCount(PART_SIZE)).toBe(1);
    expect(partCount(PART_SIZE + 1)).toBe(2);
    expect(partCount(5 * GB)).toBe(512);
  });
});

describe("keys", () => {
  it("builds the documented layout", () => {
    expect(originalKey("alb_1", "med_9", "heic")).toBe("originals/alb_1/med_9.heic");
    expect(derivedKeys("med_9").hlsMaster).toBe("derived/med_9/hls/master.m3u8");
  });
  it("refuses ids that could escape their folder", () => {
    expect(() => originalKey("../x", "m", "jpg")).toThrow();
    expect(() => originalKey("a", "m/../../x", "jpg")).toThrow();
    expect(() => derivedKeys("")).toThrow();
  });
});

describe("photos-only and videos-only uploads", () => {
  it("refuses the other kind with a clear message, and filters the file picker", async () => {
    const { acceptFor, checkUpload } = await import("../media");
    expect(checkUpload("image/jpeg", 10, "PHOTO")).toMatchObject({ ok: true, kind: "PHOTO" });
    expect(checkUpload("video/mp4", 10, "PHOTO")).toMatchObject({
      ok: false,
      reason: "wrong-kind",
      message: expect.stringContaining("Switch to Videos"),
    });
    expect(checkUpload("image/heic", 10, "VIDEO")).toMatchObject({
      ok: false,
      reason: "wrong-kind",
      message: expect.stringContaining("Switch to Photos"),
    });
    expect(checkUpload("video/quicktime", 10, "VIDEO")).toMatchObject({ ok: true, kind: "VIDEO" });
    expect(acceptFor("PHOTO")).not.toContain("video/");
    expect(acceptFor("VIDEO")).not.toContain("image/");
  });
});
