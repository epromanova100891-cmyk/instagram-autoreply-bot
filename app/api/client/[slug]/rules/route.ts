import { NextResponse } from "next/server";
import { readClientSession } from "@/lib/auth";
import { createClientRule, getClientBySlug, listClientRules } from "@/lib/clients";
import { parseRuleInput } from "@/lib/validate";
import type { RuleInput } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
  _request: Request,
  context: { params: Promise<{ slug: string }> },
) {
  const { slug } = await context.params;
  if (!(await readClientSession(slug))) {
    return NextResponse.json({ error: "Нужно войти в кабинет" }, { status: 401 });
  }
  const client = getClientBySlug(slug);
  if (!client) return NextResponse.json({ error: "Кабинет не найден" }, { status: 404 });
  return NextResponse.json({ rules: listClientRules(client.id) });
}

export async function POST(
  request: Request,
  context: { params: Promise<{ slug: string }> },
) {
  const { slug } = await context.params;
  if (!(await readClientSession(slug))) {
    return NextResponse.json({ error: "Нужно войти в кабинет" }, { status: 401 });
  }
  const client = getClientBySlug(slug);
  if (!client) return NextResponse.json({ error: "Кабинет не найден" }, { status: 404 });
  const body = await request.json().catch(() => null);
  const parsed = parseRuleInput(body, false);
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 });
  const rule = createClientRule(client.id, parsed.value as RuleInput);
  return NextResponse.json({ rule }, { status: 201 });
}
