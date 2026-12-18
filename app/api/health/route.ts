import { NextResponse } from "next/server";
import { adminPasswordConfigured } from "@/lib/auth";
import { isBotEnabled } from "@/lib/db";
import {
  appSecretConfigured,
  instagramTokenConfigured,
  verifyTokenConfigured,
} from "@/lib/instagram";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  return NextResponse.json({
    ok: true,
    service: "instagram-autoreply-bot",
    botEnabled: isBotEnabled(),
    adminLocked: !adminPasswordConfigured(),
    mode: instagramTokenConfigured() ? "live" : "simulator",
    instagramTokenConfigured: instagramTokenConfigured(),
    verifyTokenConfigured: verifyTokenConfigured(),
    appSecretConfigured: appSecretConfigured(),
  });
}
