import { NextResponse } from "next/server";
import { readClientSession } from "@/lib/auth";
import { getClientBySlug, updateClient } from "@/lib/clients";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(
  request: Request,
  context: { params: Promise<{ slug: string }> },
) {
  const { slug } = await context.params;
  if (!(await readClientSession(slug))) {
    return NextResponse.json({ error: "Нужно войти в кабинет" }, { status: 401 });
  }
  const client = getClientBySlug(slug);
  if (!client) {
    return NextResponse.json({ error: "Кабинет не найден" }, { status: 404 });
  }
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body || typeof body !== "object") {
    return NextResponse.json({ error: "Некорректные данные" }, { status: 400 });
  }

  const patch: Parameters<typeof updateClient>[1] = {};
  if (typeof body.botEnabled === "boolean") patch.botEnabled = body.botEnabled;
  if (typeof body.instagramAccessToken === "string") {
    patch.instagramAccessToken = body.instagramAccessToken;
  }

  const updated = updateClient(client.id, patch);
  if (!updated) {
    return NextResponse.json({ error: "Кабинет не найден" }, { status: 404 });
  }
  return NextResponse.json({
    botEnabled: updated.botEnabled,
    instagramTokenConfigured: Boolean(updated.instagramAccessToken.trim()),
    mode: updated.instagramAccessToken.trim() ? "live" : "simulator",
  });
}
