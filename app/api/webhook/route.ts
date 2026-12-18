import { NextRequest, NextResponse } from "next/server";
import { processEvent } from "@/lib/engine";
import { parseWebhookPayload, verifyWebhookSignature } from "@/lib/webhook";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const mode = params.get("hub.mode") || params.get("hub_mode");
  const token = params.get("hub.verify_token") || params.get("hub_verify_token");
  const challenge = params.get("hub.challenge") || params.get("hub_challenge");
  const expected = process.env.META_WEBHOOK_VERIFY_TOKEN || "";

  if (mode === "subscribe" && expected && token === expected && challenge) {
    return new NextResponse(challenge, {
      status: 200,
      headers: { "Content-Type": "text/plain; charset=utf-8" },
    });
  }

  return new NextResponse("Forbidden", { status: 403 });
}

export async function POST(request: NextRequest) {
  const rawBody = await request.text();
  const signature = request.headers.get("x-hub-signature-256");
  if (!verifyWebhookSignature(rawBody, signature)) {
    return NextResponse.json({ error: "Invalid signature" }, { status: 401 });
  }

  let payload: unknown = null;
  try {
    payload = rawBody ? JSON.parse(rawBody) : null;
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const events = parseWebhookPayload(payload);
  for (const event of events) {
    try {
      await processEvent(event);
    } catch (error) {
      console.error("webhook event failed", error);
    }
  }

  return NextResponse.json({ ok: true, received: events.length });
}
