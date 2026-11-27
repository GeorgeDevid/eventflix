/**
 * HLS playlist handling for signed playback (EF-123 / EF-206).
 * The app serves playlists after an access check and rewrites each segment line into a short-lived signed URL.
 */

/** Only these playlist paths exist: the master and one index per rendition. */
export function parsePlaylistPath(
  parts: string[],
): { kind: "master" } | { kind: "variant"; variant: string } | null {
  if (parts.length === 1 && parts[0] === "master.m3u8") return { kind: "master" };
  if (parts.length === 2 && /^\d{1,2}$/.test(parts[0]) && parts[1] === "index.m3u8")
    return { kind: "variant", variant: parts[0] };
  return null;
}

/** Rewrites segment lines (non-comment, non-empty) with signed absolute URLs. Rejects anything that isn't a plain segment name. */
export function rewriteVariantPlaylist(text: string, signSegment: (name: string) => string): string {
  return text
    .split("\n")
    .map((line) => {
      const t = line.trim();
      if (!t || t.startsWith("#")) return line;
      if (!/^seg_\d{4,6}\.ts$/.test(t)) throw new Error(`Unexpected playlist entry: ${t}`);
      return signSegment(t);
    })
    .join("\n");
}

/** Segment links must outlive the video: at least the duration plus 30 minutes, never under 10 minutes. */
export function segmentTtlSeconds(durationSec: number | null | undefined) {
  return Math.max(600, Math.ceil((durationSec ?? 0) + 30 * 60));
}
