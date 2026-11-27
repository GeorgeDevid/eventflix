/**
 * Upload rules and S3 key layout (plan doc section 5 and EF-121).
 * Pure functions: safe to use on the client for early validation and on the server for enforcement.
 */

export const MB = 1024 * 1024;
export const GB = 1024 * MB;

export const MAX_PHOTO_BYTES = 50 * MB;
export const MAX_VIDEO_BYTES = 5 * GB;
export const MAX_FILES_PER_BATCH = 200;
/** Multipart part size. Files at or under this size use a single PUT. */
export const PART_SIZE = 10 * MB;

export type MediaKind = "PHOTO" | "VIDEO";

const ACCEPTED: Record<string, { kind: MediaKind; ext: string }> = {
  "image/jpeg": { kind: "PHOTO", ext: "jpg" },
  "image/png": { kind: "PHOTO", ext: "png" },
  "image/heic": { kind: "PHOTO", ext: "heic" },
  "image/heif": { kind: "PHOTO", ext: "heif" },
  "image/webp": { kind: "PHOTO", ext: "webp" },
  "video/mp4": { kind: "VIDEO", ext: "mp4" },
  "video/quicktime": { kind: "VIDEO", ext: "mov" },
};

export const ACCEPT_ATTRIBUTE = Object.keys(ACCEPTED).join(",");

export type UploadCheck =
  | { ok: true; kind: MediaKind; ext: string }
  | { ok: false; reason: "unsupported-type" | "empty-file" | "too-large"; message: string };

export function checkUpload(contentType: string, bytes: number): UploadCheck {
  const match = ACCEPTED[contentType.toLowerCase()];
  if (!match) {
    return {
      ok: false,
      reason: "unsupported-type",
      message: "Only JPG, PNG, HEIC, WebP, MP4 and MOV files can be uploaded.",
    };
  }
  if (!Number.isFinite(bytes) || bytes <= 0) {
    return { ok: false, reason: "empty-file", message: "This file is empty." };
  }
  const limit = match.kind === "PHOTO" ? MAX_PHOTO_BYTES : MAX_VIDEO_BYTES;
  if (bytes > limit) {
    const label = match.kind === "PHOTO" ? "Photos can be up to 50 MB." : "Videos can be up to 5 GB.";
    return { ok: false, reason: "too-large", message: label };
  }
  return { ok: true, kind: match.kind, ext: match.ext };
}

export function partCount(bytes: number, partSize = PART_SIZE): number {
  return Math.max(1, Math.ceil(bytes / partSize));
}

const ID = /^[A-Za-z0-9_-]{1,64}$/;

function safeId(value: string, label: string): string {
  if (!ID.test(value)) throw new Error(`Invalid ${label}`);
  return value;
}

/** originals/{albumId}/{mediaId}.{ext} — never served directly. */
export function originalKey(albumId: string, mediaId: string, ext: string): string {
  if (!/^[a-z0-9]{2,5}$/.test(ext)) throw new Error("Invalid extension");
  return `originals/${safeId(albumId, "album id")}/${safeId(mediaId, "media id")}.${ext}`;
}

/** Processed copies served through CloudFront. */
export function derivedKeys(mediaId: string) {
  const base = `derived/${safeId(mediaId, "media id")}`;
  return {
    prefix: `${base}/`,
    thumb: `${base}/thumb_480.webp`,
    display: `${base}/display_1920.webp`,
    poster: `${base}/poster.jpg`,
    hlsPrefix: `${base}/hls/`,
    hlsMaster: `${base}/hls/master.m3u8`,
  };
}

/** A new key per upload, so browsers and CloudFront never show a stale profile photo. */
export function avatarKey(userId: string, version: number): string {
  return `avatars/${safeId(userId, "user id")}-${Math.trunc(version).toString(36)}.webp`;
}
