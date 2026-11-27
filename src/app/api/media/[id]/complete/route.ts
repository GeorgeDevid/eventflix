import { after } from "next/server";
import { completeMediaUpload } from "@/server/albums";
import { jsonRoute, readJson } from "@/server/api";
import { db } from "@/server/db";
import { processMedia } from "@/server/processing";
import { startVideoJob } from "@/server/video";
import { completeUpload, getObjectBuffer, putObjectBuffer } from "@/server/s3";

export async function POST(req: Request, ctx: RouteContext<"/api/media/[id]/complete">) {
  const { id } = await ctx.params;
  return jsonRoute(async (user) => {
    const body = await readJson<{ uploadId?: string; parts?: { partNumber: number; etag: string }[] }>(req);
    const result = await completeMediaUpload(db(), user, id, body, completeUpload);
    const storage = { get: getObjectBuffer, put: putObjectBuffer };
    if (result.status === "PROCESSING" && result.type === "PHOTO") {
      // Respond now; make the thumbnail after the response is sent (EF-122).
      after(() => processMedia(db(), id, storage));
    }
    if (result.status === "PROCESSING" && result.type === "VIDEO" && result.originalKey) {
      after(() =>
        startVideoJob({ id, originalKey: result.originalKey }, storage).catch((err) =>
          console.error(`Video job ${id}`, err),
        ),
      );
    }
    return { status: result.status };
  });
}
