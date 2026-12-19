import { NextResponse } from "next/server";
import { readClientSession } from "@/lib/auth";
import { getClientBySlug, listClientRules } from "@/lib/clients";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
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
  const origin = new URL(request.url).origin;
  return NextResponse.json({
    name: client.name,
    slug: client.slug,
    plan: client.plan,
    expiresAt: client.expiresAt,
    botEnabled: client.botEnabled,
    mode: client.instagramAccessToken.trim() ? "live" : "simulator",
    instagramTokenConfigured: Boolean(client.instagramAccessToken.trim()),
    webhookUrl: `${origin}/api/webhook/${client.slug}`,
    verifyToken: client.webhookVerifyToken,
    rulesCount: listClientRules(client.id).length,
  });
}
