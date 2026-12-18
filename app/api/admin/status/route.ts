import { NextResponse } from "next/server";
import { adminPasswordConfigured } from "@/lib/auth";
import { isBotEnabled, listRules } from "@/lib/db";
import {
  appSecretConfigured,
  instagramTokenConfigured,
  verifyTokenConfigured,
} from "@/lib/instagram";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const origin = new URL(request.url).origin;
  return NextResponse.json({
    botEnabled: isBotEnabled(),
    mode: instagramTokenConfigured() ? "live" : "simulator",
    instagramTokenConfigured: instagramTokenConfigured(),
    verifyTokenConfigured: verifyTokenConfigured(),
    appSecretConfigured: appSecretConfigured(),
    adminConfigured: adminPasswordConfigured(),
    webhookUrl: `${origin}/api/webhook`,
    verifyToken: verifyTokenConfigured() ? process.env.META_WEBHOOK_VERIFY_TOKEN : null,
    rulesCount: listRules().length,
  });
}
