/**
 * Runs after an upload completes (EF-122). Photos: thumbnail + display copy. Videos wait for EF-123.
 */
import { api } from "../../convex/_generated/api";
import { derivedKeys } from "@/lib/media";
import type { Backend } from "./backend";
import { processPhoto } from "./photo";

export type Storage = {
  get: (key: string) => Promise<Buffer>;
  put: (key: string, body: Buffer, contentType: string) => Promise<void>;
};

export async function processMedia(be: Backend, mediaId: string, storage: Storage) {
  const item = await be.query(api.media.forProcessing, { mediaId });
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
    await be.mutation(api.media.photoReady, {
      mediaId: item.id,
      thumbKey: keys.thumb,
      displayKey: keys.display,
      width: out.width,
      height: out.height,
      takenAt: out.takenAt ? out.takenAt.getTime() : undefined,
    });
    return "READY" as const;
  } catch (err) {
    console.error(`Processing failed for ${item.id}`, err);
    await be.mutation(api.media.processingFailed, { mediaId: item.id });
    return "FAILED" as const;
  }
}
