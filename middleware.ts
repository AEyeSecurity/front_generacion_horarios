import { isPublicPage, hasUnexpiredAccess } from "@/lib/page-session";
import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

// En middleware.ts, especificar el edge runtime sí está permitido y es bienvenido
export const runtime = "experimental-edge";

const ACCESS = process.env.AUTH_ACCESS_COOKIE!;

export function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;

  // Allow static assets from /public (any file with an extension) and Next.js internal assets
  if (pathname.startsWith("/_next") || /\.[a-zA-Z0-9]+$/.test(pathname)) {
    return NextResponse.next();
  }

  if (pathname.startsWith("/api/")) return NextResponse.next();

  const active = hasUnexpiredAccess(req.cookies.get(ACCESS)?.value);
  const publicPage = isPublicPage(pathname);
  const expiredCookies = !active && (req.cookies.has(ACCESS) || req.cookies.has(process.env.AUTH_REFRESH_COOKIE!));
  // Strip stale credentials from this very render, not only from the next request.
  if (expiredCookies) {
    req.cookies.delete(ACCESS);
    req.cookies.delete(process.env.AUTH_REFRESH_COOKIE!);
  }
  let response: NextResponse;
  if (!publicPage && !active) {
    const url = req.nextUrl.clone();
    url.pathname = '/login';
    url.search = '';
    url.searchParams.set('next', pathname + req.nextUrl.search);
    response = NextResponse.redirect(url);
  } else {
    response = NextResponse.next({ request: { headers: req.headers } });
  }
  if (expiredCookies) {
    for (const name of [ACCESS, process.env.AUTH_REFRESH_COOKIE!]) {
      response.cookies.set(name, '', { path: '/', domain: process.env.AUTH_COOKIE_DOMAIN || undefined, httpOnly: true, secure: process.env.AUTH_COOKIE_SECURE === 'true', sameSite: 'lax', maxAge: 0 });
    }
  }
  return response;
}

export const config = {
  matcher: ["/((?!_next|assets|favicon.ico|.*\\..*).*)"],
};
