import { NextRequest, NextResponse } from "next/server";
import { adminPasswordConfigured } from "@/lib/auth";
import { getDb, isBotEnabled, listLogs } from "@/lib/db";
import {
  appSecretConfigured,
  instagramTokenConfigured,
  verifyAndSubscribeInstagram,
  verifyTokenConfigured,
} from "@/lib/instagram";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const refresh = request.nextUrl.searchParams.get("refresh");

  let instagramAccount: { id: string; username: string; accountType: string } | null = null;
  let instagramTokenError: string | null = null;
  let webhookSubscribed: boolean | null = null;
  let webhookSubscribeError: string | null = null;
  let subscribedFields: string[] | null = null;
  let instagramCheckedAt: string | null = null;
  let tokenType: string | null = null;
  let graphHost: string | null = null;
  let facebookAccount: { id: string; name: string } | null = null;
  let facebookPages: unknown = null;
  let facebookMeSummary: string | null = null;
  let tokenShape: string | null = null;

  if (instagramTokenConfigured()) {
    try {
      const diag = await verifyAndSubscribeInstagram(refresh === "1");
      instagramAccount = diag.instagramAccount;
      instagramTokenError = diag.instagramTokenError;
      webhookSubscribed = diag.webhookSubscribed;
      webhookSubscribeError = diag.webhookSubscribeError;
      subscribedFields = diag.subscribedFields;
      instagramCheckedAt = diag.checkedAt;
      tokenType = diag.tokenType;
      graphHost = diag.graphHost;
      facebookAccount = diag.facebookAccount;
      facebookPages = diag.facebookPages;
      facebookMeSummary = diag.facebookMeSummary;
      tokenShape = diag.tokenShape;
    } catch (error) {
      instagramTokenError = error instanceof Error ? error.message : "Ошибка проверки токена";
    }
  }

  let loggedEventsCount = 0;
  let lastLoggedEvent: {
    createdAt: string;
    source: string;
    kind: string;
    status: string;
    incomingText: string;
    detail: string | null;
  } | null = null;
  try {
    const row = getDb().prepare("SELECT COUNT(*) AS c FROM logs").get() as { c: number } | undefined;
    loggedEventsCount = row?.c ?? 0;
    const last = listLogs({ limit: 1 })[0];
    if (last) {
      lastLoggedEvent = {
        createdAt: last.createdAt,
        source: last.source,
        kind: last.kind,
        status: last.status,
        incomingText: last.incomingText,
        detail: last.detail,
      };
    }
  } catch (error) {
    console.error("[health] logs read failed", error instanceof Error ? error.message : error);
  }

  return NextResponse.json({
    ok: true,
    service: "instagram-autoreply-bot",
    botEnabled: isBotEnabled(),
    adminLocked: !adminPasswordConfigured(),
    mode: instagramTokenConfigured() ? "live" : "simulator",
    instagramTokenConfigured: instagramTokenConfigured(),
    verifyTokenConfigured: verifyTokenConfigured(),
    appSecretConfigured: appSecretConfigured(),
    instagramAccount,
    instagramTokenError,
    webhookSubscribed,
    webhookSubscribeError,
    subscribedFields,
    instagramCheckedAt,
    tokenType,
    graphHost,
    facebookAccount,
    facebookPages,
    facebookMeSummary,
    tokenShape,
    loggedEventsCount,
    lastLoggedEvent,
  });
}
