/**
 * Albums and uploads (EF-112, EF-121, EF-131, EF-141, EF-143).
 * Every function takes the signed-in viewer; Convex (convex/albums.ts, convex/media.ts) applies the
 * access rules itself, so pages and APIs can't forget to. S3 work stays here.
 */
import { api } from "../../convex/_generated/api";
import type { Viewer } from "@/lib/access";
import { AlbumError } from "@/lib/errors";
import type { Backend } from "./backend";
import type { UploadPlan } from "./s3";

export { AlbumError };
export type Visibility = "PUBLIC" | "PRIVATE";

// ---------- reading ----------

export function listEventsWithFunctions(be: Backend) {
  return be.query(api.albums.listEventsWithFunctions, {});
}

export function listMyAlbums(be: Backend, viewer: Viewer) {
  return be.query(api.albums.listMine, { viewerId: viewer.id });
}

/** Throws NotFoundError (→ 404) when the album is missing or the viewer may not see it. */
export function getAlbumForViewer(be: Backend, viewer: Viewer, albumId: string) {
  return be.query(api.albums.getForViewer, { viewerId: viewer.id, albumId });
}

// ---------- writing ----------

export function createAlbum(
  be: Backend,
  viewer: Viewer,
  input: { eventId: string; functionId?: string | null; title: string; description?: string },
) {
  return be.mutation(api.albums.create, {
    viewerId: viewer.id,
    eventId: input.eventId,
    functionId: input.functionId || undefined,
    title: input.title,
    description: input.description,
  });
}

export async function setVisibility(be: Backend, viewer: Viewer, albumId: string, visibility: Visibility) {
  await be.mutation(api.albums.setVisibility, { viewerId: viewer.id, albumId, visibility });
}

export async function renameAlbum(
  be: Backend,
  viewer: Viewer,
  albumId: string,
  title: string,
  description?: string,
) {
  await be.mutation(api.albums.rename, { viewerId: viewer.id, albumId, title, description });
}

/** Moves an album to Trash for 30 days (EF-143). */
export async function trashAlbum(be: Backend, viewer: Viewer, albumId: string, now = new Date()) {
  await be.mutation(api.albums.trash, { viewerId: viewer.id, albumId, now: now.getTime() });
}

export async function restoreAlbum(be: Backend, viewer: Viewer, albumId: string) {
  await be.mutation(api.albums.restore, { viewerId: viewer.id, albumId });
}

// ---------- uploads ----------

export type FileRequest = { name: string; type: string; size: number; fingerprint?: string };
export type Planner = (key: string, contentType: string, bytes: number) => Promise<UploadPlan>;

export async function startUploads(
  be: Backend,
  viewer: Viewer,
  albumId: string,
  files: FileRequest[],
  plan: Planner,
  only?: "PHOTO" | "VIDEO",
) {
  if (!Array.isArray(files) || files.length === 0) throw new AlbumError("No files.");
  const clean = files.map((f) => ({
    name: String(f?.name ?? "file"),
    type: String(f?.type ?? ""),
    size: Number(f?.size) || 0,
    fingerprint: typeof f?.fingerprint === "string" ? f.fingerprint : undefined,
  }));
  const { accepted, rejected } = await be.mutation(api.media.startUploads, {
    viewerId: viewer.id,
    albumId,
    files: clean,
    only,
  });
  return {
    accepted: await Promise.all(
      accepted.map(async (a) => ({
        index: a.index,
        mediaId: a.mediaId,
        name: a.name,
        plan: await plan(a.key, a.type, a.size),
      })),
    ),
    rejected,
  };
}

export type Completer = (
  key: string,
  uploadId: string,
  parts: { partNumber: number; etag: string }[],
) => Promise<void>;

export async function completeMediaUpload(
  be: Backend,
  viewer: Viewer,
  mediaId: string,
  body: { uploadId?: string; parts?: { partNumber: number; etag: string }[] },
  complete: Completer,
) {
  const item = await be.query(api.media.uploadInfo, { viewerId: viewer.id, mediaId });
  if (item.status !== "UPLOADING")
    return { status: item.status, type: item.type, originalKey: item.originalKey };
  if (body.uploadId) {
    const parts = (body.parts ?? []).map((p) => ({ partNumber: Number(p.partNumber), etag: String(p.etag) }));
    if (parts.length === 0) throw new AlbumError("Missing parts.");
    await complete(item.originalKey, String(body.uploadId), parts);
  }
  // Counted into the album once, even if the browser retries.
  await be.mutation(api.media.markUploaded, { viewerId: viewer.id, mediaId });
  return { status: "PROCESSING" as const, type: item.type, originalKey: item.originalKey };
}

export type Aborter = (key: string, uploadId: string) => Promise<void>;

export async function abortMediaUpload(
  be: Backend,
  viewer: Viewer,
  mediaId: string,
  uploadId: string | undefined,
  abort: Aborter,
) {
  const item = await be.query(api.media.uploadInfo, { viewerId: viewer.id, mediaId });
  if (item.status !== "UPLOADING") return;
  if (uploadId) await abort(item.originalKey, uploadId).catch(() => {}); // lifecycle rule cleans up stragglers after 7 days
  await be.mutation(api.media.deleteUpload, { viewerId: viewer.id, mediaId });
}

/** For the HLS route: the video must be READY and the viewer allowed to see its album. */
export function getPlayableVideo(be: Backend, viewer: Viewer, mediaId: string) {
  return be.query(api.media.playableVideo, { viewerId: viewer.id, mediaId });
}

// ---------- owner edits (EF-143) ----------

export type ObjectRemover = (mediaId: string, originalKey: string) => Promise<void>;

/** Deletes one photo or video, then its S3 files. Only the album owner can. */
export async function deleteMediaItem(be: Backend, viewer: Viewer, mediaId: string, remove: ObjectRemover) {
  const { originalKey } = await be.mutation(api.media.deleteItem, { viewerId: viewer.id, mediaId });
  await remove(mediaId, originalKey);
}

export async function setAlbumCover(be: Backend, viewer: Viewer, mediaId: string) {
  await be.mutation(api.media.setCover, { viewerId: viewer.id, mediaId });
}
