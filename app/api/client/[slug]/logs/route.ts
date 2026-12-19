import { NextRequest, NextResponse } from "next/server";
import { readClientSession } from "@/lib/auth";
import { getClientBySlug, listClientLogs } from "@/lib/clients";
import type { EventSource, LogStatus } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ slug: string }> },
) {
  const { slug } = await context.params;
  if (!(await readClientSession(slug))) {
    return NextResponse.json({ error: "Нужно войти в кабинет" }, { status: 401 });
  }
  const client = getClientBySlug(slug);
  if (!client) return NextResponse.json({ error: "Кабинет не найден" }, { status: 404 });

  const params = request.nextUrl.searchParams;
  const source = (params.get("source") || "all") as EventSource | "all";
  const status = (params.get("status") || "all") as LogStatus | "all";
  const limit = Number(params.get("limit") || 100);
  return NextResponse.json({ logs: listClientLogs(client.id, { source, status, limit }) });
}
