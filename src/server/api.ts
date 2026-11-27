import "server-only";
import { NotFoundError } from "@/lib/access";
import { AlbumError } from "./albums";
import { getCurrentUser } from "./auth/session";

/** Wraps a JSON route: requires a session, maps known errors to status codes. */
export async function jsonRoute(
  handler: (user: NonNullable<Awaited<ReturnType<typeof getCurrentUser>>>) => Promise<unknown>,
) {
  const user = await getCurrentUser();
  if (!user) return Response.json({ error: "Sign in again." }, { status: 401 });
  try {
    return Response.json((await handler(user)) ?? { ok: true });
  } catch (err) {
    if (err instanceof NotFoundError) return Response.json({ error: "Not found" }, { status: 404 });
    if (err instanceof AlbumError) return Response.json({ error: err.message }, { status: 400 });
    console.error(err);
    return Response.json({ error: "Something went wrong. Try again." }, { status: 500 });
  }
}

export async function readJson<T>(req: Request): Promise<T> {
  try {
    return (await req.json()) as T;
  } catch {
    throw new AlbumError("Bad request body.");
  }
}
