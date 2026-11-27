import { completeMediaUpload } from "@/server/albums";
import { jsonRoute, readJson } from "@/server/api";
import { db } from "@/server/db";
import { completeUpload } from "@/server/s3";

export async function POST(req: Request, ctx: RouteContext<"/api/media/[id]/complete">) {
  const { id } = await ctx.params;
  return jsonRoute(async (user) => {
    const body = await readJson<{ uploadId?: string; parts?: { partNumber: number; etag: string }[] }>(req);
    return completeMediaUpload(db(), user, id, body, completeUpload);
  });
}
