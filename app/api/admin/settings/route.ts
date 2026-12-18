import { NextResponse } from "next/server";
import { isBotEnabled, setBotEnabled } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  return NextResponse.json({ botEnabled: isBotEnabled() });
}

export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as { botEnabled?: boolean } | null;
  if (typeof body?.botEnabled !== "boolean") {
    return NextResponse.json({ error: "Передайте botEnabled: true или false" }, { status: 400 });
  }
  setBotEnabled(body.botEnabled);
  return NextResponse.json({ botEnabled: isBotEnabled() });
}
