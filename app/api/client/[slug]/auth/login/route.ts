import { NextResponse } from "next/server";
import { getClientBySlug, verifyClientPassword } from "@/lib/clients";
import {
  CLIENT_SESSION_COOKIE,
  createClientSessionValue,
  sessionCookieOptions,
} from "@/lib/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(
  request: Request,
  context: { params: Promise<{ slug: string }> },
) {
  const { slug } = await context.params;
  const client = getClientBySlug(slug);
  if (!client) {
    return NextResponse.json({ error: "Кабинет не найден" }, { status: 404 });
  }
  const body = (await request.json().catch(() => null)) as { password?: string } | null;
  const password = typeof body?.password === "string" ? body.password : "";
  if (!verifyClientPassword(password, client.passwordHash)) {
    return NextResponse.json({ error: "Неверный пароль" }, { status: 401 });
  }
  const value = await createClientSessionValue(client.slug);
  const response = NextResponse.json({ ok: true, slug: client.slug, name: client.name });
  response.cookies.set(CLIENT_SESSION_COOKIE, value, sessionCookieOptions());
  return response;
}
