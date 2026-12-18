import { NextRequest, NextResponse } from "next/server";
import { processEvent } from "@/lib/engine";
import { parseWebhookPayload, verifyWebhookSignature } from "@/lib/webhook";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Json = Record<string, unknown>;

function collectFieldNames(payload: unknown): string[] {
  const names = new Set<string>();
  const root = payload && typeof payload === "object" ? (payload as Json) : null;
  const entries = root && Array.isArray(root.entry) ? root.entry : [];
  for (const entryRaw of entries) {
    const entry = entryRaw && typeof entryRaw === "object" ? (entryRaw as Json) : null;
    if (!entry) continue;
    if (typeof entry.field === "string") names.add(entry.field);
    if (Array.isArray(entry.messaging)) names.add(`messaging(${entry.messaging.length})`);
    if (Array.isArray(entry.standby)) names.add(`standby(${entry.standby.length})`);
    if (Array.isArray(entry.changes)) {
      for (const changeRaw of entry.changes) {
        const change = changeRaw && typeof changeRaw === "object" ? (changeRaw as Json) : null;
        names.add(typeof change?.field === "string" ? change.field : "change:?");
      }
    }
  }
  return Array.from(names);
}

export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const mode = params.get("hub.mode") || params.get("hub_mode");
  const token = params.get("hub.verify_token") || params.get("hub_verify_token");
  const challenge = params.get("hub.challenge") || params.get("hub_challenge");
  const expected = process.env.META_WEBHOOK_VERIFY_TOKEN || "";

  if (mode === "subscribe" && expected && token === expected && challenge) {
    console.info("[webhook] GET verification ok", { mode });
    return new NextResponse(challenge, {
      status: 200,
      headers: { "Content-Type": "text/plain; charset=utf-8" },
    });
  }

  console.warn("[webhook] GET verification failed -> 403", {
    mode,
    hasToken: Boolean(token),
    tokenMatches: Boolean(expected) && token === expected,
    verifyTokenConfigured: Boolean(expected),
    hasChallenge: Boolean(challenge),
  });
  return new NextResponse("Forbidden", { status: 403 });
}

export async function POST(request: NextRequest) {
  const rawBody = await request.text();
  const signature = request.headers.get("x-hub-signature-256");
  if (!verifyWebhookSignature(rawBody, signature)) {
    console.warn("[webhook] POST rejected: invalid signature", {
      hasSignatureHeader: Boolean(signature),
      bodyBytes: rawBody.length,
    });
    return NextResponse.json({ error: "Invalid signature" }, { status: 401 });
  }

  let payload: unknown = null;
  try {
    payload = rawBody ? JSON.parse(rawBody) : null;
  } catch {
    console.warn("[webhook] POST rejected: invalid JSON", { bodyBytes: rawBody.length });
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const root = payload && typeof payload === "object" ? (payload as Json) : null;
  const entriesCount = root && Array.isArray(root.entry) ? root.entry.length : 0;
  const events = parseWebhookPayload(payload);
  const summary: Json = {
    object: root?.object ?? null,
    entries: entriesCount,
    parsedEvents: events.length,
    bodyBytes: rawBody.length,
  };
  if (events.length === 0) {
    summary.fields = collectFieldNames(payload);
    // Структура без содержимого сообщений помогает понять формат, который не распарсился.
    summary.rawPreview = rawBody.slice(0, 1500);
  }
  console.info("[webhook] POST /api/webhook", JSON.stringify(summary));

  for (const event of events) {
    try {
      const result = await processEvent(event);
      console.info(
        "[webhook] event processed",
        JSON.stringify({
          source: event.source,
          kind: event.kind,
          sender: event.senderName,
          text: event.text.slice(0, 120),
          status: result.status,
          matchedRuleName: result.matchedRule?.name ?? null,
          detail: result.detail,
        }),
      );
    } catch (error) {
      console.error(
        "[webhook] event failed",
        JSON.stringify({
          source: event.source,
          kind: event.kind,
          error: error instanceof Error ? error.message : String(error),
        }),
      );
    }
  }

  return NextResponse.json({ ok: true, received: events.length });
}
