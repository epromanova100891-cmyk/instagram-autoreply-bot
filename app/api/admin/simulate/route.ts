import { NextResponse } from "next/server";
import { processEvent } from "@/lib/engine";
import type { EventKind, EventSource } from "@/lib/types";
import { buildSimulatorEvent } from "@/lib/webhook";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const SOURCES = new Set(["direct", "reels", "stories"]);

export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as {
    source?: string;
    text?: string;
    senderName?: string;
    kind?: EventKind;
  } | null;

  if (!body?.source || !SOURCES.has(body.source)) {
    return NextResponse.json({ error: "Выберите источник: Direct, Reels или Истории" }, { status: 400 });
  }
  if (typeof body.text !== "string" || !body.text.trim()) {
    return NextResponse.json({ error: "Введите текст входящего сообщения или комментария" }, { status: 400 });
  }

  const event = buildSimulatorEvent({
    source: body.source as EventSource,
    text: body.text,
    senderName: body.senderName,
    kind: body.kind,
  });
  const result = await processEvent(event, { simulate: true, skipDedup: true });
  return NextResponse.json({
    event,
    matchedRule: result.matchedRule,
    replyText: result.replyText,
    publicCommentReply: result.publicCommentReply,
    status: result.status,
    detail: result.detail,
    log: result.log,
  });
}
