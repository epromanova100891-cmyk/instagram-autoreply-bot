import { NextResponse } from "next/server";
import { deleteClient, isValidPlan, toClientPublic, updateClient } from "@/lib/clients";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body || typeof body !== "object") {
    return NextResponse.json({ error: "Некорректные данные" }, { status: 400 });
  }

  const patch: Parameters<typeof updateClient>[1] = {};
  if (typeof body.name === "string") patch.name = body.name;
  if (typeof body.password === "string" && body.password.length > 0) {
    if (body.password.length < 4) {
      return NextResponse.json({ error: "Пароль должен быть не короче 4 символов" }, { status: 400 });
    }
    patch.password = body.password;
  }
  if (typeof body.instagramAccessToken === "string") {
    patch.instagramAccessToken = body.instagramAccessToken;
  }
  if (typeof body.botEnabled === "boolean") {
    patch.botEnabled = body.botEnabled;
  }
  if (isValidPlan(body.plan)) {
    patch.plan = body.plan;
  }
  if (body.expiresAt === null || typeof body.expiresAt === "string") {
    patch.expiresAt = body.expiresAt ? body.expiresAt.trim() : null;
  }

  const updated = updateClient(id, patch);
  if (!updated) {
    return NextResponse.json({ error: "Клиент не найден" }, { status: 404 });
  }
  return NextResponse.json({ client: toClientPublic(updated) });
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  const ok = deleteClient(id);
  if (!ok) {
    return NextResponse.json({ error: "Клиент не найден" }, { status: 404 });
  }
  return NextResponse.json({ ok: true });
}
