const GRAPH_HOST = "https://graph.instagram.com";

export type SendOutcome = {
  simulated: boolean;
  detail: string;
  messageId?: string;
};

function graphVersion(): string {
  return process.env.META_GRAPH_VERSION || "v21.0";
}

export function instagramTokenConfigured(): boolean {
  return Boolean(process.env.INSTAGRAM_ACCESS_TOKEN && process.env.INSTAGRAM_ACCESS_TOKEN.trim());
}

export function appSecretConfigured(): boolean {
  return Boolean(process.env.META_APP_SECRET && process.env.META_APP_SECRET.trim());
}

export function verifyTokenConfigured(): boolean {
  return Boolean(process.env.META_WEBHOOK_VERIFY_TOKEN && process.env.META_WEBHOOK_VERIFY_TOKEN.trim());
}

async function graphPost(path: string, body: Record<string, unknown>): Promise<Record<string, unknown>> {
  const token = process.env.INSTAGRAM_ACCESS_TOKEN?.trim();
  if (!token) {
    throw new Error("INSTAGRAM_ACCESS_TOKEN не задан");
  }
  const url = `${GRAPH_HOST}/${graphVersion()}${path}`;
  const response = await fetch(url, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });
  const payload = (await response.json().catch(() => ({}))) as Record<string, unknown>;
  if (!response.ok) {
    const error = payload.error as { message?: string } | undefined;
    throw new Error(error?.message || `Meta API ответил ${response.status}`);
  }
  return payload;
}

export async function sendDirectMessage(recipientId: string, text: string): Promise<SendOutcome> {
  if (!instagramTokenConfigured()) {
    console.info("[simulator] Direct reply", { recipientId, text });
    return {
      simulated: true,
      detail: "Режим симулятора: INSTAGRAM_ACCESS_TOKEN не задан, ответ в Direct записан локально",
    };
  }
  const payload = await graphPost("/me/messages", {
    recipient: { id: recipientId },
    message: { text },
  });
  return {
    simulated: false,
    detail: "Ответ отправлен в Direct через Instagram Messaging API",
    messageId: typeof payload.message_id === "string" ? payload.message_id : undefined,
  };
}

export async function sendPrivateReply(commentId: string, text: string): Promise<SendOutcome> {
  if (!instagramTokenConfigured()) {
    console.info("[simulator] Private reply", { commentId, text });
    return {
      simulated: true,
      detail: "Режим симулятора: личный ответ на комментарий записан локально",
    };
  }
  const payload = await graphPost("/me/messages", {
    recipient: { comment_id: commentId },
    message: { text },
  });
  return {
    simulated: false,
    detail: "Личный ответ на комментарий отправлен через recipient.comment_id",
    messageId: typeof payload.message_id === "string" ? payload.message_id : undefined,
  };
}

export async function sendPublicCommentReply(commentId: string, text: string): Promise<SendOutcome> {
  if (!instagramTokenConfigured()) {
    console.info("[simulator] Public comment reply", { commentId, text });
    return {
      simulated: true,
      detail: "Режим симулятора: публичный ответ на комментарий записан локально",
    };
  }
  const payload = await graphPost(`/${encodeURIComponent(commentId)}/replies`, {
    message: text,
  });
  return {
    simulated: false,
    detail: "Публичный ответ на комментарий опубликован",
    messageId: typeof payload.id === "string" ? payload.id : undefined,
  };
}


export type InstagramDiagnostics = {
  configured: boolean;
  instagramAccount: { id: string; username: string; accountType: string } | null;
  instagramTokenError: string | null;
  webhookSubscribed: boolean | null;
  webhookSubscribeError: string | null;
  subscribedFields: string[] | null;
  checkedAt: string | null;
};

const DIAG_TTL_MS = 5 * 60 * 1000;
let diagCache: { at: number; value: InstagramDiagnostics } | null = null;

function redact(message: string): string {
  const token = process.env.INSTAGRAM_ACCESS_TOKEN?.trim();
  let out = message;
  if (token) out = out.split(token).join("[redacted]");
  return out.replace(/(access_token=)[^&\s]+/gi, "$1[redacted]");
}

type GraphResult = { ok: boolean; status: number; payload: Record<string, unknown>; error: string | null };

async function graphCall(url: string, method: "GET" | "POST", token: string, bearer: boolean): Promise<GraphResult> {
  try {
    const response = await fetch(url, {
      method,
      headers: bearer ? { Authorization: `Bearer ${token}` } : {},
      cache: "no-store",
    });
    const payload = (await response.json().catch(() => ({}))) as Record<string, unknown>;
    const err = payload.error as { message?: string; type?: string; code?: number; error_subcode?: number } | undefined;
    const error = response.ok
      ? null
      : redact(
          `HTTP ${response.status}: ${err?.message || "unknown error"}${err?.type ? ` (type=${err.type}` : ""}${
            err?.type && err?.code !== undefined ? `, code=${err.code}` : ""
          }${err?.type && err?.error_subcode !== undefined ? `, subcode=${err.error_subcode}` : ""}${err?.type ? ")" : ""}`,
        );
    return { ok: response.ok, status: response.status, payload, error };
  } catch (error) {
    return { ok: false, status: 0, payload: {}, error: redact(error instanceof Error ? error.message : "network error") };
  }
}

/**
 * Проверяет токен Instagram и подписывает аккаунт на вебхуки (comments, messages).
 * Результат кэшируется на 5 минут. Никогда не логирует и не возвращает сам токен.
 */
export async function verifyAndSubscribeInstagram(forceRefresh = false): Promise<InstagramDiagnostics> {
  if (!instagramTokenConfigured()) {
    return {
      configured: false,
      instagramAccount: null,
      instagramTokenError: null,
      webhookSubscribed: null,
      webhookSubscribeError: null,
      subscribedFields: null,
      checkedAt: null,
    };
  }
  if (!forceRefresh && diagCache && Date.now() - diagCache.at < DIAG_TTL_MS) {
    return diagCache.value;
  }

  const token = process.env.INSTAGRAM_ACCESS_TOKEN!.trim();
  const version = graphVersion();
  const result: InstagramDiagnostics = {
    configured: true,
    instagramAccount: null,
    instagramTokenError: null,
    webhookSubscribed: null,
    webhookSubscribeError: null,
    subscribedFields: null,
    checkedAt: new Date().toISOString(),
  };

  const me = await graphCall(`${GRAPH_HOST}/${version}/me?fields=id,user_id,username,account_type`, "GET", token, true);
  if (!me.ok) {
    let message = me.error || "unknown error";
    const fb = await graphCall(`https://graph.facebook.com/${version}/me?fields=id,name`, "GET", token, true);
    if (fb.ok) {
      message += " | Этот токен работает на graph.facebook.com (похоже на Facebook/Page-токен, а не токен Instagram Login)";
    }
    result.instagramTokenError = message;
    console.error("[instagram] token check failed:", message);
    diagCache = { at: Date.now(), value: result };
    return result;
  }

  const id = String(me.payload.user_id ?? me.payload.id ?? "");
  result.instagramAccount = {
    id,
    username: String(me.payload.username ?? ""),
    accountType: String(me.payload.account_type ?? ""),
  };
  console.info("[instagram] token ok for account", {
    id,
    appScopedId: String(me.payload.id ?? ""),
    username: result.instagramAccount.username,
    accountType: result.instagramAccount.accountType,
  });

  const ids = Array.from(new Set([id, String(me.payload.id ?? "")].filter(Boolean)));
  const errors: string[] = [];
  outer: for (const target of ["me", ...ids]) {
    const base = `${GRAPH_HOST}/${version}/${encodeURIComponent(target)}/subscribed_apps`;
    let res = await graphCall(`${base}?subscribed_fields=comments,messages`, "POST", token, true);
    if (!res.ok && (res.status === 400 || res.status === 401 || res.status === 403)) {
      errors.push(`${target} (Bearer): ${res.error}`);
      res = await graphCall(
        `${base}?subscribed_fields=comments,messages&access_token=${encodeURIComponent(token)}`,
        "POST",
        token,
        false,
      );
      if (!res.ok) {
        errors.push(`${target} (query): ${res.error}`);
        continue;
      }
    } else if (!res.ok) {
      errors.push(`${target}: ${res.error}`);
      continue;
    }
    if (res.payload.success === false) {
      errors.push(`${target}: success=false`);
      continue;
    }
    result.webhookSubscribed = true;
    console.info("[instagram] subscribed_apps ok via", target);
    break outer;
  }
  if (result.webhookSubscribed !== true) {
    result.webhookSubscribed = false;
    result.webhookSubscribeError = errors.join(" ; ") || "unknown error";
    console.error("[instagram] subscribed_apps failed:", result.webhookSubscribeError);
  }

  // Читаем текущие подписки, чтобы видеть, какие поля реально подписаны.
  const sub = await graphCall(`${GRAPH_HOST}/${version}/me/subscribed_apps`, "GET", token, true);
  if (sub.ok) {
    const data = Array.isArray(sub.payload.data) ? (sub.payload.data as Record<string, unknown>[]) : [];
    const fields = new Set<string>();
    for (const item of data) {
      const f = item.subscribed_fields;
      if (Array.isArray(f)) f.forEach((x) => fields.add(String(x)));
    }
    result.subscribedFields = Array.from(fields);
    console.info("[instagram] current subscribed_apps:", JSON.stringify(data.map((d) => ({ id: d.id, name: d.name, subscribed_fields: d.subscribed_fields }))));
  } else {
    console.error("[instagram] GET subscribed_apps failed:", sub.error);
  }

  diagCache = { at: Date.now(), value: result };
  return result;
}
