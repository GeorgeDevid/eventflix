/**
 * Every Eventflix function is called by the Next.js server only. Convex functions are reachable by
 * anyone who knows the deployment URL, so each one requires the server secret as an argument.
 */
import { customMutation, customQuery } from "convex-helpers/server/customFunctions";
import { ConvexError, v } from "convex/values";
import type { Viewer } from "../src/lib/access";
import type { Doc, Id, TableNames } from "./_generated/dataModel";
import { mutation, query, type MutationCtx, type QueryCtx } from "./_generated/server";

function checkSecret(given: string) {
  const expected = process.env.EVENTFLIX_SERVER_SECRET;
  let diff = expected && expected.length === given.length ? 0 : 1;
  for (let i = 0; i < given.length; i++) diff |= given.charCodeAt(i) ^ (expected?.charCodeAt(i) ?? 0);
  if (diff !== 0) throw new ConvexError({ kind: "forbidden", message: "Not allowed." });
}

const secretArgs = {
  args: { secret: v.string() },
  input: async (_ctx: unknown, { secret }: { secret: string }) => {
    checkSecret(secret);
    return { ctx: {}, args: {} };
  },
};

export const serverQuery = customQuery(query, secretArgs);
export const serverMutation = customMutation(mutation, secretArgs);

// ---------- errors the Next.js side turns back into its own error classes ----------

export type AuthCode = "invalid" | "locked" | "expired" | "weak-password" | "forbidden";
export const authError = (code: AuthCode, message: string) =>
  new ConvexError({ kind: "auth", code, message });
export const albumError = (message: string) => new ConvexError({ kind: "album", message });
export const notFound = () => new ConvexError({ kind: "notfound", message: "Not found" });

// ---------- helpers ----------

/** Parses an id that came from a URL. Malformed ids look the same as missing rows. */
export function idOf<T extends TableNames>(ctx: QueryCtx, table: T, raw: string): Id<T> {
  const id = ctx.db.normalizeId(table, raw);
  if (!id) throw notFound();
  return id;
}

export async function loadViewer(ctx: QueryCtx, viewerId: string): Promise<Viewer & { user: Doc<"users"> }> {
  const id = ctx.db.normalizeId("users", viewerId);
  const user = id ? await ctx.db.get(id) : null;
  if (!user) throw notFound();
  return { id: user._id, role: user.role, status: user.status, user };
}

export async function audit(
  ctx: MutationCtx,
  actorId: Id<"users">,
  action: string,
  targetType: string,
  targetId: string,
  detail?: unknown,
) {
  await ctx.db.insert("auditLogs", { actorId, action, targetType, targetId, detail });
}

export const normalizeEmail = (email: string) => email.trim().toLowerCase();

export function sessionUser(u: Doc<"users">) {
  return {
    id: u._id as string,
    name: u.name,
    email: u.email,
    role: u.role,
    status: u.status,
    avatarKey: u.avatarKey ?? null,
  };
}
