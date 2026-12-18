import { NextResponse } from "next/server";
import { createRule, listRules, reorderRules } from "@/lib/db";
import { parseRuleInput } from "@/lib/validate";
import type { RuleInput } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  return NextResponse.json({ rules: listRules() });
}

export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  const parsed = parseRuleInput(body, false);
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 });
  const rule = createRule(parsed.value as RuleInput);
  return NextResponse.json({ rule }, { status: 201 });
}

export async function PUT(request: Request) {
  const body = (await request.json().catch(() => null)) as { ids?: string[] } | null;
  if (!Array.isArray(body?.ids)) {
    return NextResponse.json({ error: "Передайте порядок правил в ids" }, { status: 400 });
  }
  return NextResponse.json({ rules: reorderRules(body.ids.map(String)) });
}
