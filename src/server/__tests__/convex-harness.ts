/**
 * Runs the real Convex functions in memory (convex-test) behind the same Backend the app uses,
 * so tests cover the Next.js logic, the Convex functions and the error translation together.
 */
import { convexTest } from "convex-test";
import type { FunctionReference } from "convex/server";
import schema from "../../../convex/schema";
import { makeBackend } from "../backend";
import { hashPassword } from "../password";
import type { SessionUser } from "../auth/core";

export const TEST_SECRET = "test-server-secret";
const modules = import.meta.glob(["../../../convex/**/*.ts", "../../../convex/_generated/*.js"]);

export function harness() {
  process.env.EVENTFLIX_SERVER_SECRET = TEST_SECRET;
  const t = convexTest(schema, modules);
  const be = makeBackend(
    (kind, fn, args) =>
      kind === "query"
        ? t.query(fn as FunctionReference<"query">, args)
        : t.mutation(fn as FunctionReference<"mutation">, args),
    TEST_SECRET,
  );
  return { t, be };
}

export async function makeUser(
  t: ReturnType<typeof convexTest>,
  fields: { email: string; name?: string; role?: SessionUser["role"]; password?: string },
): Promise<SessionUser> {
  const passwordHash = fields.password ? await hashPassword(fields.password) : undefined;
  const id = await t.run((ctx) =>
    ctx.db.insert("users", {
      email: fields.email,
      name: fields.name ?? fields.email.split("@")[0],
      role: fields.role ?? "MEMBER",
      status: "ACTIVE",
      passwordHash,
    }),
  );
  return {
    id,
    email: fields.email,
    name: fields.name ?? fields.email.split("@")[0],
    role: fields.role ?? "MEMBER",
    status: "ACTIVE",
    avatarKey: null,
  };
}

/** One PROCESSING media item in a fresh album. Returns its id. */
export async function makeProcessingItem(
  t: ReturnType<typeof convexTest>,
  type: "PHOTO" | "VIDEO",
  ext: string,
) {
  return t.run(async (ctx) => {
    const u = await ctx.db.insert("users", { email: "p@x.co", name: "P", role: "MEMBER", status: "ACTIVE" });
    const e = await ctx.db.insert("events", { slug: "e", title: "E", isFeatured: false, createdById: u });
    const a = await ctx.db.insert("albums", {
      ownerId: u,
      eventId: e,
      title: "A",
      visibility: "PRIVATE",
      itemCount: 0,
      bytesTotal: 0,
      allowDownload: false,
    });
    const id = await ctx.db.insert("mediaItems", {
      albumId: a,
      uploaderId: u,
      type,
      originalKey: "",
      bytes: 1,
      status: "PROCESSING",
    });
    await ctx.db.patch(id, { originalKey: `originals/a/${id}.${ext}` });
    return id as string;
  });
}
