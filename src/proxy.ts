import { NextResponse, type NextRequest } from "next/server";

const SESSION_COOKIE = "ef_session";
const PUBLIC = [
  /^\/sign-in$/,
  /^\/forgot-password$/,
  /^\/reset-password\/[^/]+$/,
  /^\/invite\/[^/]+$/,
  /^\/styleguide$/,
];

/** Optimistic check only: no cookie → sign-in. Pages still verify the session against the database. */
export function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  if (PUBLIC.some((re) => re.test(pathname))) return NextResponse.next();
  if (request.cookies.has(SESSION_COOKIE)) return NextResponse.next();
  const url = new URL("/sign-in", request.url);
  if (pathname !== "/") url.searchParams.set("next", pathname + search);
  return NextResponse.redirect(url);
}

export const config = {
  matcher: ["/((?!_next/|api/|icon.svg|favicon.ico|robots.txt).*)"],
};
