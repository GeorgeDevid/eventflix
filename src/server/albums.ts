/**
 * Albums and uploads (EF-112, EF-121, EF-131, EF-141, EF-143).
 * Every function takes the signed-in viewer and enforces access itself, so pages and APIs can't forget to.
 */
import { randomBytes } from "node:crypto";
import type { Prisma, PrismaClient, Visibility } from "@prisma/client";
import { canEditAlbum, canUpload, canView, NotFoundError, type Viewer } from "@/lib/access";
import { checkUpload, MAX_FILES_PER_BATCH, originalKey } from "@/lib/media";
import type { UploadPlan } from "./s3";

export class AlbumError extends Error {
  readonly status = 400;
}

const newMediaId = () => randomBytes(12).toString("base64url");

function cleanTitle(value: string) {
  const title = value.trim().replace(/\s+/g, " ");
  if (!title) throw new AlbumError("Give the album a title.");
  if (title.length > 120) throw new AlbumError("Keep the title under 120 characters.");
  return title;
}

// ---------- reading ----------

export async function listEventsWithFunctions(db: PrismaClient) {
  return db.event.findMany({
    orderBy: [{ isFeatured: "desc" }, { startDate: "desc" }, { createdAt: "asc" }],
    select: {
      id: true,
      title: true,
      functions: { orderBy: { sortOrder: "asc" }, select: { id: true, name: true } },
    },
  });
}

const albumCard = {
  id: true,
  title: true,
  visibility: true,
  itemCount: true,
  ownerId: true,
  deletedAt: true,
  createdAt: true,
  event: { select: { title: true } },
  function: { select: { name: true } },
  owner: { select: { name: true } },
  _count: { select: { items: { where: { status: { in: ["UPLOADING", "PROCESSING"] } } } } },
} satisfies Prisma.AlbumSelect;

export async function listMyAlbums(db: PrismaClient, viewer: Viewer) {
  const albums = await db.album.findMany({
    where: { ownerId: viewer.id },
    orderBy: { createdAt: "desc" },
    select: albumCard,
  });
  return {
    active: albums.filter((a) => !a.deletedAt),
    trashed: albums.filter((a) => a.deletedAt),
  };
}

/** Throws NotFoundError (→ 404) when the album is missing or the viewer may not see it. */
export async function getAlbumForViewer(db: PrismaClient, viewer: Viewer, albumId: string) {
  const album = await db.album.findUnique({
    where: { id: albumId },
    select: {
      ...albumCard,
      description: true,
      allowDownload: true,
      event: { select: { id: true, title: true } },
      function: { select: { id: true, name: true } },
      items: {
        where: { status: { in: ["PROCESSING", "READY", "FAILED"] } },
        orderBy: [{ takenAt: "asc" }, { createdAt: "asc" }],
        select: {
          id: true,
          type: true,
          status: true,
          thumbKey: true,
          displayKey: true,
          posterKey: true,
          hlsKey: true,
          durationSec: true,
          width: true,
          height: true,
          createdAt: true,
        },
      },
    },
  });
  if (!album || !canView(viewer, album)) throw new NotFoundError();
  return { ...album, canEdit: canEditAlbum(viewer, album) };
}

async function ownAlbum(db: PrismaClient, viewer: Viewer, albumId: string) {
  const album = await db.album.findUnique({
    where: { id: albumId },
    select: { id: true, ownerId: true, visibility: true, deletedAt: true, coverMediaId: true },
  });
  // Someone else's album looks the same as a missing one.
  if (!album || !canEditAlbum(viewer, album)) throw new NotFoundError();
  return album;
}

// ---------- writing ----------

export async function createAlbum(
  db: PrismaClient,
  viewer: Viewer,
  input: { eventId: string; functionId?: string | null; title: string; description?: string },
) {
  if (!canUpload(viewer)) throw new NotFoundError();
  const title = cleanTitle(input.title);
  const event = await db.event.findUnique({ where: { id: input.eventId }, select: { id: true } });
  if (!event) throw new AlbumError("Pick an event.");
  let functionId: string | null = null;
  if (input.functionId) {
    const fn = await db.function.findFirst({
      where: { id: input.functionId, eventId: event.id },
      select: { id: true },
    });
    if (!fn) throw new AlbumError("That function isn't part of this event.");
    functionId = fn.id;
  }
  return db.album.create({
    data: {
      ownerId: viewer.id,
      eventId: event.id,
      functionId,
      title,
      description: input.description?.trim().slice(0, 1000) || null,
      visibility: "PRIVATE", // new albums start Private
    },
    select: { id: true },
  });
}

export async function setVisibility(
  db: PrismaClient,
  viewer: Viewer,
  albumId: string,
  visibility: Visibility,
) {
  const album = await ownAlbum(db, viewer, albumId);
  if (album.deletedAt) throw new AlbumError("Restore the album from Trash first.");
  if (album.visibility === visibility) return;
  await db.$transaction([
    db.album.update({ where: { id: albumId }, data: { visibility } }),
    db.auditLog.create({
      data: {
        actorId: viewer.id,
        action: "album.visibility.changed",
        targetType: "Album",
        targetId: albumId,
        detail: { from: album.visibility, to: visibility },
      },
    }),
  ]);
}

export async function renameAlbum(
  db: PrismaClient,
  viewer: Viewer,
  albumId: string,
  title: string,
  description?: string,
) {
  await ownAlbum(db, viewer, albumId);
  await db.album.update({
    where: { id: albumId },
    data: { title: cleanTitle(title), description: description?.trim().slice(0, 1000) || null },
  });
}

/** Moves an album to Trash for 30 days (EF-143). */
export async function trashAlbum(db: PrismaClient, viewer: Viewer, albumId: string, now = new Date()) {
  await ownAlbum(db, viewer, albumId);
  await db.$transaction([
    db.album.update({ where: { id: albumId }, data: { deletedAt: now } }),
    db.auditLog.create({
      data: { actorId: viewer.id, action: "album.trashed", targetType: "Album", targetId: albumId },
    }),
  ]);
}

export async function restoreAlbum(db: PrismaClient, viewer: Viewer, albumId: string) {
  await ownAlbum(db, viewer, albumId);
  await db.$transaction([
    db.album.update({ where: { id: albumId }, data: { deletedAt: null } }),
    db.auditLog.create({
      data: { actorId: viewer.id, action: "album.restored", targetType: "Album", targetId: albumId },
    }),
  ]);
}

// ---------- uploads ----------

export type FileRequest = { name: string; type: string; size: number };
export type Planner = (key: string, contentType: string, bytes: number) => Promise<UploadPlan>;

export async function startUploads(
  db: PrismaClient,
  viewer: Viewer,
  albumId: string,
  files: FileRequest[],
  plan: Planner,
) {
  if (!canUpload(viewer)) throw new NotFoundError();
  const album = await ownAlbum(db, viewer, albumId);
  if (album.deletedAt) throw new AlbumError("Restore the album from Trash before adding to it.");
  if (!Array.isArray(files) || files.length === 0) throw new AlbumError("No files.");
  if (files.length > MAX_FILES_PER_BATCH)
    throw new AlbumError(`Up to ${MAX_FILES_PER_BATCH} files at a time.`);

  const accepted: { mediaId: string; name: string; plan: UploadPlan }[] = [];
  const rejected: { name: string; message: string }[] = [];

  for (const f of files) {
    const name = String(f?.name ?? "file").slice(0, 200);
    const check = checkUpload(String(f?.type ?? ""), Number(f?.size));
    if (!check.ok) {
      rejected.push({ name, message: check.message });
      continue;
    }
    const mediaId = newMediaId();
    const key = originalKey(album.id, mediaId, check.ext);
    await db.mediaItem.create({
      data: {
        id: mediaId,
        albumId: album.id,
        uploaderId: viewer.id,
        type: check.kind,
        originalKey: key,
        bytes: BigInt(f.size),
        status: "UPLOADING",
      },
    });
    accepted.push({ mediaId, name, plan: await plan(key, f.type, f.size) });
  }
  return { accepted, rejected };
}

async function ownUpload(db: PrismaClient, viewer: Viewer, mediaId: string) {
  const item = await db.mediaItem.findUnique({
    where: { id: mediaId },
    select: {
      id: true,
      albumId: true,
      uploaderId: true,
      status: true,
      originalKey: true,
      bytes: true,
      type: true,
    },
  });
  if (!item || item.uploaderId !== viewer.id) throw new NotFoundError();
  return item;
}

export type Completer = (
  key: string,
  uploadId: string,
  parts: { partNumber: number; etag: string }[],
) => Promise<void>;

export async function completeMediaUpload(
  db: PrismaClient,
  viewer: Viewer,
  mediaId: string,
  body: { uploadId?: string; parts?: { partNumber: number; etag: string }[] },
  complete: Completer,
) {
  const item = await ownUpload(db, viewer, mediaId);
  if (item.status !== "UPLOADING")
    return { status: item.status, type: item.type, originalKey: item.originalKey };
  if (body.uploadId) {
    const parts = (body.parts ?? []).map((p) => ({ partNumber: Number(p.partNumber), etag: String(p.etag) }));
    if (parts.length === 0) throw new AlbumError("Missing parts.");
    await complete(item.originalKey, String(body.uploadId), parts);
  }
  await db.$transaction(async (tx) => {
    const updated = await tx.mediaItem.updateMany({
      where: { id: item.id, status: "UPLOADING" },
      data: { status: "PROCESSING" },
    });
    if (updated.count !== 1) return;
    const album = await tx.album.update({
      where: { id: item.albumId },
      data: { itemCount: { increment: 1 }, bytesTotal: { increment: item.bytes } },
      select: { coverMediaId: true },
    });
    if (!album.coverMediaId)
      await tx.album.update({ where: { id: item.albumId }, data: { coverMediaId: item.id } });
  });
  return { status: "PROCESSING" as const, type: item.type, originalKey: item.originalKey };
}

export type Aborter = (key: string, uploadId: string) => Promise<void>;

export async function abortMediaUpload(
  db: PrismaClient,
  viewer: Viewer,
  mediaId: string,
  uploadId: string | undefined,
  abort: Aborter,
) {
  const item = await ownUpload(db, viewer, mediaId);
  if (item.status !== "UPLOADING") return;
  if (uploadId) await abort(item.originalKey, uploadId).catch(() => {}); // lifecycle rule cleans up stragglers after 7 days
  await db.mediaItem.delete({ where: { id: item.id } });
}

/** For the HLS route: the video must be READY and the viewer allowed to see its album. */
export async function getPlayableVideo(db: PrismaClient, viewer: Viewer, mediaId: string) {
  const item = await db.mediaItem.findUnique({
    where: { id: mediaId },
    select: {
      id: true,
      type: true,
      status: true,
      durationSec: true,
      album: { select: { ownerId: true, visibility: true, deletedAt: true } },
    },
  });
  if (!item || item.type !== "VIDEO" || item.status !== "READY" || !canView(viewer, item.album))
    throw new NotFoundError();
  return item;
}
