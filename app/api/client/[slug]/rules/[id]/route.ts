import { NextResponse } from "next/server";
import { readClientSession } from "@/lib/auth";
import {
  deleteClientRule,
  getClientBySlug,
  moveClientRule,
  updateClientRule,
} from "@/lib/clients";
import { parseRuleInput } from "@/lib/validate";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ slug: string; id: string }> },
) {
  const { slug, id } = await context.params;
  if (!(await readClientSession(slug))) {
    return NextResponse.json({ error: "Нужно войти в кабинет" }, { status: 401 });
  }
  const client = getClientBySlug(slug);
  if (!client) return NextResponse.json({ error: "Кабинет не найден" }, { status: 404 });

  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (body && (body.move === "up" || body.move === "down")) {
    const rules = moveClientRule(client.id, id, body.move);
    return NextResponse.json({ rules });
  }

  const parsed = parseRuleInput(body, true);
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 });
  const rule = updateClientRule(client.id, id, parsed.value);
  if (!rule) return NextResponse.json({ error: "Правило не найдено" }, { status: 404 });
  return NextResponse.json({ rule });
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ slug: string; id: string }> },
) {
  const { slug, id } = await context.params;
  if (!(await readClientSession(slug))) {
    return NextResponse.json({ error: "Нужно войти в кабинет" }, { status: 401 });
  }
  const client = getClientBySlug(slug);
  if (!client) return NextResponse.json({ error: "Кабинет не найден" }, { status: 404 });
  const ok = deleteClientRule(client.id, id);
  if (!ok) return NextResponse.json({ error: "Правило не найдено" }, { status: 404 });
  return NextResponse.json({ ok: true });
}
