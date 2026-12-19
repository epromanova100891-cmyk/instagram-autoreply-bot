import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import {
  CLIENT_SESSION_COOKIE,
  SESSION_COOKIE,
  clientSessionIsValid,
  sessionIsValid,
} from "@/lib/session";

const PUBLIC_PATHS = new Set([
  "/",
  "/privacy",
  "/terms",
  "/login",
  "/api/webhook",
  "/api/health",
  "/api/auth/login",
  "/api/auth/logout",
]);

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;

  if (
    PUBLIC_PATHS.has(pathname) ||
    pathname.startsWith("/_next") ||
    pathname.startsWith("/api/webhook/") ||
    pathname === "/favicon.ico" ||
    pathname === "/icon.svg"
  ) {
    return NextResponse.next();
  }

  // Client cabinet pages: /c/<slug> and /c/<slug>/login
  if (pathname.startsWith("/c/")) {
    const parts = pathname.split("/").filter(Boolean); // ["c", slug, ...]
    const slug = parts[1];
    if (!slug) return NextResponse.next();
    if (parts[2] === "login") return NextResponse.next();
    const ok = await clientSessionIsValid(request.cookies.get(CLIENT_SESSION_COOKIE)?.value, slug);
    if (ok) return NextResponse.next();
    const login = request.nextUrl.clone();
    login.pathname = `/c/${slug}/login`;
    login.search = "";
    return NextResponse.redirect(login);
  }

  // Client cabinet API: /api/client/<slug>/...
  if (pathname.startsWith("/api/client/")) {
    const parts = pathname.split("/").filter(Boolean); // ["api", "client", slug, ...]
    const slug = parts[2];
    const section = parts[3];
    if (section === "auth") return NextResponse.next();
    const ok = Boolean(
      slug && (await clientSessionIsValid(request.cookies.get(CLIENT_SESSION_COOKIE)?.value, slug)),
    );
    if (ok) return NextResponse.next();
    return NextResponse.json({ error: "Нужно войти в кабинет" }, { status: 401 });
  }

  // Everything else (e.g. /admin, /api/admin/*, /api/auth/me) requires admin session
  const authed = await sessionIsValid(request.cookies.get(SESSION_COOKIE)?.value);
  if (authed) return NextResponse.next();

  if (pathname.startsWith("/api/")) {
    return NextResponse.json({ error: "Нужно войти в админку" }, { status: 401 });
  }

  const login = request.nextUrl.clone();
  login.pathname = "/login";
  login.search = "";
  return NextResponse.redirect(login);
}

export const config = {
  matcher: ["/((?!_next/static|_next/image).*)"],
};
