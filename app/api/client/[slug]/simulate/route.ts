import { NextResponse } from "next/server";
import { readClientSession } from "@/lib/auth";
import { getClientBySlug } from "@/lib/clients";
import { processClientEvent } from "@/lib/engine";
import { buildSimulatorEvent } from "@/lib/webhook";
import type { EventKind, EventSource } from "@/lib/types";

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
  if (!client) return NextResponse.json({ error: "Кабинет не найден" }, { status: 404 });

  const body = (await request.json().catch(() => null)) as {
    source?: EventSource;
    kind?: EventKind;
    text?: string;
    senderName?: string;
  } | null;

  const source: EventSource =
    body?.source === "reels" || body?.source === "stories" ? body.source : "direct";
  const event = buildSimulatorEvent({
    source,
    kind: body?.kind,
    text: typeof body?.text === "string" ? body.text : "",
    senderName: typeof body?.senderName === "string" ? body.senderName : "Тест",
  });
  const result = await processClientEvent(client, event, { simulate: true, skipDedup: true });
  return NextResponse.json(result);
}
