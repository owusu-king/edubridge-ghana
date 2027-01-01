import { NextResponse, type NextRequest } from "next/server";
import { SESSION_LIFETIME_MS } from "@/server/auth/policy";
import { PARENT_SESSION_LIFETIME_MS } from "@/server/parents/policy";
import { buildCsp } from "@/web/csp";
import { LAST_SCHOOL_COOKIE, lastSchoolCookieOptions, schoolSlugFromPath } from "@/web/last-school";
import { PARENT_COOKIE, SESSION_COOKIE, sessionCookieOptions } from "@/web/session-cookie";

/**
 * /verify: anyone can check a learner record (Transfer Passport). / is the landing page for visitors (page.tsx).
 * /app is where the installed app opens; it sends each person to their school, their children or sign-in.
 */
const PUBLIC_PATHS = [
  "/",
  "/app",
  "/login",
  "/login/verify",
  "/forgot-password",
  "/p/login",
  "/p/login/verify",
  "/verify",
  "/trust",
];
/** Balance links (/b/) are read-only and carry their own secret. */
/** /logo/: school logos are public, like the sign on a school gate. */
/** /apply/: a school's online application form (ADM-02), open only when the school turns it on. */
const PUBLIC_PREFIXES = ["/invite/", "/reset-password/", "/b/", "/logo/", "/apply/"];

/**
 * No database access here: real session validation happens on the server in src/web/auth.ts.
 *  1. Send visitors without a session cookie to sign in, remembering where they were going. The parent
 *     area (/p) has its own session cookie and sign-in page.
 *  2. Refresh the cookie's expiry on navigation; the database row remains the source of truth.
 *  3. Attach a nonce-based Content-Security-Policy to every page.
 */
export function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  const parentArea = pathname === "/p" || pathname.startsWith("/p/");
  const cookie = parentArea ? PARENT_COOKIE : SESSION_COOKIE;
  const token = request.cookies.get(cookie)?.value;

  const isPublic = PUBLIC_PATHS.includes(pathname) || PUBLIC_PREFIXES.some((p) => pathname.startsWith(p));
  if (!token && !isPublic) {
    const url = request.nextUrl.clone();
    url.pathname = parentArea ? "/p/login" : "/login";
    url.search = pathname === "/p" ? "" : `?next=${encodeURIComponent(pathname + search)}`;
    return NextResponse.redirect(url);
  }

  const nonce = btoa(crypto.randomUUID());
  const csp = buildCsp(nonce, process.env.NODE_ENV !== "production");
  const requestHeaders = new Headers(request.headers);
  requestHeaders.set("content-security-policy", csp);
  // For the server's record of pages EduBridge support opens (always overwritten, never from the client).
  requestHeaders.set("x-edubridge-path", pathname);
  const response = NextResponse.next({ request: { headers: requestHeaders } });
  response.headers.set("content-security-policy", csp);
  // Ask Chrome and Edge for the device's light or dark setting on every request, so "System" gives an installed
  // app's title bar the right colour (app/layout.tsx). Critical: the first page is fetched again with it if missing.
  response.headers.set("accept-ch", "Sec-CH-Prefers-Color-Scheme");
  response.headers.set("critical-ch", "Sec-CH-Prefers-Color-Scheme");
  if (token && request.method === "GET") {
    const lifetime = parentArea ? PARENT_SESSION_LIFETIME_MS : SESSION_LIFETIME_MS;
    response.cookies.set(cookie, token, sessionCookieOptions(lifetime));
    // Remember the school being opened, so the account pages can keep its sidebar (see last-school.ts).
    const school = schoolSlugFromPath(pathname);
    if (school && request.cookies.get(LAST_SCHOOL_COOKIE)?.value !== school) {
      response.cookies.set(LAST_SCHOOL_COOKIE, school, lastSchoolCookieOptions);
    }
  }
  return response;
}

/** Files anyone may load. landing/ holds the landing page's video and its still (public/landing). */
export const config = {
  matcher: [
    "/((?!api/|_next/|icons/|landing/|manifest.webmanifest|sw.js|icon.svg|apple-icon.png|favicon.ico|robots.txt).*)",
  ],
};
