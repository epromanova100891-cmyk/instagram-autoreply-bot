import { NextResponse } from "next/server";
import { adminPasswordConfigured, readSession } from "@/lib/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  return NextResponse.json({
    authenticated: await readSession(),
    adminConfigured: adminPasswordConfigured(),
  });
}
