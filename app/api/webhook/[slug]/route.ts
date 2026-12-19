import { NextRequest, NextResponse } from "next/server";
import { getClientBySlug } from "@/lib/clients";
import { processClientEvent } from "@/lib/engine";
import { parseWebhookPayload } from "@/lib/webhook";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ slug: string }> },
) {
  const { slug } = await context.params;
  const client = getClientBySlug(slug);
  if (!client) {
    return new NextResponse("Not Found", { status: 404 });
  }

  const params = request.nextUrl.searchParams;
  const mode = params.get("hub.mode") || params.get("hub_mode");
  const token = params.get("hub.verify_token") || params.get("hub_verify_token");
  const challenge = params.get("hub.challenge") || params.get("hub_challenge");

  if (mode === "subscribe" && client.webhookVerifyToken && token === client.webhookVerifyToken && challenge) {
    console.info(`[webhook:${client.slug}] GET verification ok`);
    return new NextResponse(challenge, {
      status: 200,
      headers: { "Content-Type": "text/plain; charset=utf-8" },
    });
  }

  console.warn(`[webhook:${client.slug}] GET verification failed -> 403`);
  return new NextResponse("Forbidden", { status: 403 });
}

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ slug: string }> },
) {
  const { slug } = await context.params;
  const client = getClientBySlug(slug);
  if (!client) {
    return NextResponse.json({ error: "Client not found" }, { status: 404 });
  }

  const rawBody = await request.text();
  let payload: unknown = null;
  try {
    payload = rawBody ? JSON.parse(rawBody) : null;
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const events = parseWebhookPayload(payload);
  for (const event of events) {
    try {
      const result = await processClientEvent(client, event);
      console.info(
        `[webhook:${client.slug}] event processed`,
        JSON.stringify({
          source: event.source,
          kind: event.kind,
          status: result.status,
          matchedRuleName: result.matchedRule?.name ?? null,
        }),
      );
    } catch (error) {
      console.error(
        `[webhook:${client.slug}] event failed`,
        error instanceof Error ? error.message : String(error),
      );
    }
  }

  return NextResponse.json({ ok: true, received: events.length });
}
