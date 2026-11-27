import { NotFoundError } from "@/lib/access";
import { parsePlaylistPath, rewriteVariantPlaylist, segmentTtlSeconds } from "@/lib/hls";
import { derivedKeys } from "@/lib/media";
import { getPlayableVideo } from "@/server/albums";
import { getCurrentUser } from "@/server/auth/session";
import { backend } from "@/server/backend";
import { segmentSigner } from "@/server/media-urls";
import { getObjectBuffer } from "@/server/s3";

const headers = { "Content-Type": "application/vnd.apple.mpegurl", "Cache-Control": "private, no-store" };

/** Serves HLS playlists after an access check; segment lines become signed URLs (EF-123/EF-206). */
export async function GET(_req: Request, ctx: RouteContext<"/api/media/[id]/hls/[...path]">) {
  const { id, path } = await ctx.params;
  const user = await getCurrentUser();
  if (!user) return new Response("Sign in again.", { status: 401 });
  const which = parsePlaylistPath(path);
  if (!which) return new Response("Not found", { status: 404 });

  try {
    const item = await getPlayableVideo(backend(), user, id);
    const hls = derivedKeys(item.id).hlsPrefix;
    const text = (await getObjectBuffer(hls + path.join("/"))).toString("utf8");
    if (which.kind === "master") return new Response(text, { headers }); // variant paths are relative to this route

    const variantPrefix = `${hls}${which.variant}/`;
    const sign = await segmentSigner(hls, segmentTtlSeconds(item.durationSec));
    const names = text
      .split("\n")
      .map((l) => l.trim())
      .filter((l) => l && !l.startsWith("#"));
    const signed = new Map(
      await Promise.all(names.map(async (n) => [n, await sign(variantPrefix + n)] as const)),
    );
    return new Response(
      rewriteVariantPlaylist(text, (n) => signed.get(n)!),
      { headers },
    );
  } catch (err) {
    if (err instanceof NotFoundError) return new Response("Not found", { status: 404 });
    console.error(err);
    return new Response("Error", { status: 500 });
  }
}
