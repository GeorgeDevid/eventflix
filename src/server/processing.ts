/**
 * Runs after an upload completes (EF-122). Photos: thumbnail + display copy. Videos wait for EF-123.
 */
import type { PrismaClient } from "@prisma/client";
import { derivedKeys } from "@/lib/media";
import { processPhoto } from "./photo";

export type Storage = {
  get: (key: string) => Promise<Buffer>;
  put: (key: string, body: Buffer, contentType: string) => Promise<void>;
};

export async function processMedia(db: PrismaClient, mediaId: string, storage: Storage) {
  const item = await db.mediaItem.findUnique({
    where: { id: mediaId },
    select: { id: true, type: true, status: true, originalKey: true },
  });
  if (!item || item.status !== "PROCESSING" || item.type !== "PHOTO") return item?.status ?? null;

  try {
    const original = await storage.get(item.originalKey);
    const out = await processPhoto(
      original,
      item.originalKey.endsWith(".heic") || item.originalKey.endsWith(".heif") ? "image/heic" : undefined,
    );
    const keys = derivedKeys(item.id);
    await Promise.all([
      storage.put(keys.thumb, out.thumb, "image/webp"),
      storage.put(keys.display, out.display, "image/webp"),
    ]);
    await db.mediaItem.update({
      where: { id: item.id },
      data: {
        status: "READY",
        thumbKey: keys.thumb,
        displayKey: keys.display,
        width: out.width,
        height: out.height,
        takenAt: out.takenAt,
      },
    });
    return "READY" as const;
  } catch (err) {
    console.error(`Processing failed for ${item.id}`, err);
    await db.mediaItem.update({ where: { id: item.id }, data: { status: "FAILED" } });
    return "FAILED" as const;
  }
}
