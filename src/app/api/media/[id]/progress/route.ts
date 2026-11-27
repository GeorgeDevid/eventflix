import { jsonRoute, readJson } from "@/server/api";
import { backend } from "@/server/backend";
import { saveProgress } from "@/server/watch";

/** Continue watching (EF-207): the player reports where you are every few seconds. */
export async function POST(req: Request, ctx: RouteContext<"/api/media/[id]/progress">) {
  const { id } = await ctx.params;
  return jsonRoute(async (user) => {
    const body = await readJson<{ position: number; duration: number }>(req);
    await saveProgress(backend(), user, id, body.position, body.duration);
    return { ok: true };
  });
}
