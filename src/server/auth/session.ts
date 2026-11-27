import "server-only";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { backend } from "../backend";
import { createSession, revokeSession, userFromSession, type SessionUser } from "./core";

export const SESSION_COOKIE = "ef_session";

export async function clientInfo() {
  const h = await headers();
  const ip = h.get("x-forwarded-for")?.split(",")[0]?.trim() || h.get("x-real-ip") || undefined;
  const proto = h.get("x-forwarded-proto") ?? "http";
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000";
  return {
    ip,
    userAgent: h.get("user-agent") ?? undefined,
    // Links in emails point at production, never at a preview build.
    origin:
      process.env.APP_URL ??
      (process.env.VERCEL_PROJECT_PRODUCTION_URL
        ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
        : `${proto}://${host}`),
  };
}

export async function startSession(userId: string, remember: boolean) {
  const { userAgent } = await clientInfo();
  const { token, expiresAt } = await createSession(backend(), userId, remember, userAgent);
  (await cookies()).set(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    // Without "Remember me" the cookie ends with the browser session (the server session also expires in 12 h).
    ...(remember ? { expires: expiresAt } : {}),
  });
}

export async function endSession() {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (token) await revokeSession(backend(), token);
  jar.delete(SESSION_COOKIE);
}

/** Reads the request, so call it inside a <Suspense> boundary. */
export async function getCurrentUser(): Promise<SessionUser | null> {
  await connection(); // per-request: session expiry is checked against the current time
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  return userFromSession(backend(), token);
}

export async function requireUser(): Promise<SessionUser> {
  const user = await getCurrentUser();
  if (!user) redirect("/sign-in");
  return user;
}
