/**
 * The only way the app reaches Convex. Adds the server secret to every call and turns Convex
 * errors back into AuthError / AlbumError / NotFoundError, so pages and routes handle them as before.
 */
import { ConvexHttpClient } from "convex/browser";
import type { FunctionArgs, FunctionReference, FunctionReturnType } from "convex/server";
import { ConvexError } from "convex/values";
import { NotFoundError } from "@/lib/access";
import { AlbumError, AuthError, type AuthCode } from "@/lib/errors";
import { serverSecret } from "./server-secret";

type WithoutSecret<F extends FunctionReference<"query" | "mutation">> = Omit<FunctionArgs<F>, "secret">;

export type Backend = {
  query<F extends FunctionReference<"query">>(fn: F, args: WithoutSecret<F>): Promise<FunctionReturnType<F>>;
  mutation<F extends FunctionReference<"mutation">>(
    fn: F,
    args: WithoutSecret<F>,
  ): Promise<FunctionReturnType<F>>;
};

type ErrorData = { kind?: string; code?: AuthCode; message?: string };

/** Re-throws a Convex error as the matching app error. */
export function translateError(err: unknown): never {
  const data = (err instanceof ConvexError ? err.data : (err as { data?: unknown })?.data) as
    ErrorData | undefined;
  if (data && typeof data === "object") {
    if (data.kind === "auth") throw new AuthError(data.code ?? "invalid", data.message ?? "");
    if (data.kind === "album") throw new AlbumError(data.message ?? "");
    if (data.kind === "notfound") throw new NotFoundError();
  }
  throw err;
}

/** Wraps any function caller (the HTTP client, or convex-test in tests). */
export function makeBackend(
  call: (
    kind: "query" | "mutation",
    fn: FunctionReference<"query" | "mutation">,
    args: object,
  ) => Promise<unknown>,
  secret: string,
): Backend {
  const run = (kind: "query" | "mutation", fn: FunctionReference<"query" | "mutation">, args: object) =>
    call(kind, fn, { ...args, secret }).catch(translateError);
  return {
    query: (fn, args) => run("query", fn, args) as never,
    mutation: (fn, args) => run("mutation", fn, args) as never,
  };
}

export function convexUrl() {
  const url = process.env.NEXT_PUBLIC_CONVEX_URL ?? process.env.CONVEX_URL;
  if (!url)
    throw new Error("Missing NEXT_PUBLIC_CONVEX_URL. Connect Convex to the project; see .env.example.");
  return url;
}

const globalForBackend = globalThis as unknown as { eventflixBackend?: Backend };

/** One client per process, created on first use so builds don't need Convex. */
export function backend(): Backend {
  if (!globalForBackend.eventflixBackend) {
    const client = new ConvexHttpClient(convexUrl());
    globalForBackend.eventflixBackend = makeBackend(
      (kind, fn, args) =>
        kind === "query"
          ? client.query(fn as FunctionReference<"query">, args)
          : client.mutation(fn as FunctionReference<"mutation">, args),
      serverSecret(),
    );
  }
  return globalForBackend.eventflixBackend;
}
