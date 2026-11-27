import { abortMediaUpload } from "@/server/albums";
import { jsonRoute, readJson } from "@/server/api";
import { backend } from "@/server/backend";
import { abortUpload } from "@/server/s3";

export async function POST(req: Request, ctx: RouteContext<"/api/media/[id]/abort">) {
  const { id } = await ctx.params;
  return jsonRoute(async (user) => {
    const body = await readJson<{ uploadId?: string }>(req).catch(() => ({ uploadId: undefined }));
    await abortMediaUpload(backend(), user, id, body.uploadId, abortUpload);
  });
}
