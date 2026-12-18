import { NextRequest, NextResponse } from "next/server";
import { listLogs } from "@/lib/db";
import type { EventSource, LogStatus } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const SOURCES = new Set(["all", "direct", "reels", "stories"]);
const STATUSES = new Set(["all", "sent", "test", "error", "no_match", "skipped"]);

export async function GET(request: NextRequest) {
  const source = request.nextUrl.searchParams.get("source") || "all";
  const status = request.nextUrl.searchParams.get("status") || "all";
  if (!SOURCES.has(source) || !STATUSES.has(status)) {
    return NextResponse.json({ error: "Некорректный фильтр" }, { status: 400 });
  }
  return NextResponse.json({
    logs: listLogs({
      source: source as EventSource | "all",
      status: status as LogStatus | "all",
    }),
  });
}
