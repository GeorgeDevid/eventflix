import { describe, expect, it } from "vitest";
import { parsePlaylistPath, rewriteVariantPlaylist, segmentTtlSeconds } from "../hls";

describe("parsePlaylistPath", () => {
  it("accepts only the master and per-rendition playlists", () => {
    expect(parsePlaylistPath(["master.m3u8"])).toEqual({ kind: "master" });
    expect(parsePlaylistPath(["1", "index.m3u8"])).toEqual({ kind: "variant", variant: "1" });
    expect(parsePlaylistPath(["..", "index.m3u8"])).toBeNull();
    expect(parsePlaylistPath(["0", "seg_0000.ts"])).toBeNull();
    expect(parsePlaylistPath(["poster.jpg"])).toBeNull();
  });
});

describe("rewriteVariantPlaylist", () => {
  const playlist =
    "#EXTM3U\n#EXT-X-TARGETDURATION:6\n#EXTINF:6.0,\nseg_0000.ts\n#EXTINF:2.0,\nseg_0001.ts\n#EXT-X-ENDLIST\n";
  it("signs every segment and keeps the tags", () => {
    const out = rewriteVariantPlaylist(playlist, (n) => `https://cdn/x/${n}?sig=1`);
    expect(out).toBe(
      "#EXTM3U\n#EXT-X-TARGETDURATION:6\n#EXTINF:6.0,\nhttps://cdn/x/seg_0000.ts?sig=1\n#EXTINF:2.0,\nhttps://cdn/x/seg_0001.ts?sig=1\n#EXT-X-ENDLIST\n",
    );
  });
  it("refuses unexpected entries", () => {
    expect(() => rewriteVariantPlaylist("#EXTM3U\nhttps://evil/x.ts\n", (n) => n)).toThrow();
    expect(() => rewriteVariantPlaylist("#EXTM3U\n../../originals/a.mp4\n", (n) => n)).toThrow();
  });
});

describe("segmentTtlSeconds", () => {
  it("covers the whole video plus 30 minutes", () => {
    expect(segmentTtlSeconds(null)).toBe(1800);
    expect(segmentTtlSeconds(2 * 3600)).toBe(2 * 3600 + 1800);
    expect(segmentTtlSeconds(5)).toBe(1805);
  });
});
