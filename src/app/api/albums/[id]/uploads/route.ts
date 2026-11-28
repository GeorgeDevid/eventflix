import { startUploads, type FileRequest } from "@/server/albums";
import { jsonRoute, readJson } from "@/server/api";
import { backend } from "@/server/backend";
import { planUpload } from "@/server/s3";

/** Start uploads: creates media rows and returns presigned S3 URLs (EF-121). */
export async function POST(req: Request, ctx: RouteContext<"/api/albums/[id]/uploads">) {
  const { id } = await ctx.params;
  return jsonRoute(async (user) => {
    const body = await readJson<{ files: FileRequest[]; only?: string }>(req);
    const only = body.only === "PHOTO" || body.only === "VIDEO" ? body.only : undefined;
    return startUploads(backend(), user, id, body.files, planUpload, only);
  });
}
