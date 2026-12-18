import { NextResponse } from "next/server";
import { deleteRule, getRule, moveRule, updateRule } from "@/lib/db";
import { parseRuleInput } from "@/lib/validate";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

export async function GET(_request: Request, context: Ctx) {
  const { id } = await context.params;
  const rule = getRule(id);
  if (!rule) return NextResponse.json({ error: "Правило не найдено" }, { status: 404 });
  return NextResponse.json({ rule });
}

export async function PATCH(request: Request, context: Ctx) {
  const { id } = await context.params;
  if (!getRule(id)) return NextResponse.json({ error: "Правило не найдено" }, { status: 404 });
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (body?.move === "up" || body?.move === "down") {
    return NextResponse.json({ rules: moveRule(id, body.move) });
  }
  const parsed = parseRuleInput(body, true);
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 });
  const rule = updateRule(id, parsed.value);
  return NextResponse.json({ rule });
}

export async function DELETE(_request: Request, context: Ctx) {
  const { id } = await context.params;
  const removed = deleteRule(id);
  if (!removed) return NextResponse.json({ error: "Правило не найдено" }, { status: 404 });
  return NextResponse.json({ ok: true });
}
