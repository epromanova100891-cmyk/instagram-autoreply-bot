import { NextResponse } from "next/server";
import {
  SESSION_COOKIE,
  adminPasswordConfigured,
  createSessionValue,
  passwordMatches,
  sessionCookieOptions,
} from "@/lib/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  if (!adminPasswordConfigured()) {
    return NextResponse.json(
      { error: "Админка закрыта: пароль ADMIN_PASSWORD ещё не задан" },
      { status: 503 },
    );
  }

  const body = (await request.json().catch(() => null)) as { password?: string } | null;
  const password = body?.password || "";
  if (!(await passwordMatches(password))) {
    return NextResponse.json({ error: "Неверный пароль" }, { status: 401 });
  }

  const response = NextResponse.json({ ok: true });
  response.cookies.set(SESSION_COOKIE, await createSessionValue(), sessionCookieOptions());
  return response;
}
