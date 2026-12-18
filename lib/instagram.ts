const GRAPH_HOST = "https://graph.instagram.com";
const FACEBOOK_GRAPH_HOST = "https://graph.facebook.com";

export type SendOutcome = {
  simulated: boolean;
  detail: string;
  messageId?: string;
};

function instagramToken(): string | undefined {
  // Убираем пробелы, переводы строк, кавычки и случайный префикс "Bearer ", если их вставили вместе с токеном.
  let t = process.env.INSTAGRAM_ACCESS_TOKEN?.trim();
  if (!t) return undefined;
  t = t.replace(/^["'`]+|["'`]+$/g, "").trim();
  t = t.replace(/^Bearer\s+/i, "").trim();
  return t || undefined;
}

function graphVersion(): string {
  return process.env.META_GRAPH_VERSION || "v21.0";
}

export function instagramTokenConfigured(): boolean {
  return Boolean(instagramToken());
}

export function appSecretConfigured(): boolean {
  return Boolean(process.env.META_APP_SECRET && process.env.META_APP_SECRET.trim());
}

export function verifyTokenConfigured(): boolean {
  return Boolean(process.env.META_WEBHOOK_VERIFY_TOKEN && process.env.META_WEBHOOK_VERIFY_TOKEN.trim());
}

async function graphPost(path: string, body: Record<string, unknown>): Promise<Record<string, unknown>> {
  const token = instagramToken();
  if (!token) {
    throw new Error("INSTAGRAM_ACCESS_TOKEN не задан");
  }
  const host = (await detectGraphHost()).host;
  const url = `${host}/${graphVersion()}${path}`;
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
  tokenType: "instagram_login" | "facebook_login" | null;
  graphHost: string | null;
  facebookAccount: { id: string; name: string } | null;
  facebookPages: { id: string; name: string; instagramId: string | null; instagramUsername: string | null }[] | null;
  facebookMeSummary: string | null;
  tokenShape: string | null;
};

const DIAG_TTL_MS = 5 * 60 * 1000;
let hostCache: { at: number; host: string } | null = null;

/** Выбирает graph.instagram.com или graph.facebook.com в зависимости от типа токена. */
async function detectGraphHost(): Promise<{ host: string }> {
  if (hostCache && Date.now() - hostCache.at < DIAG_TTL_MS) return { host: hostCache.host };
  const diag = await verifyAndSubscribeInstagram(false);
  const host = diag.graphHost || GRAPH_HOST;
  if (!hostCache) hostCache = { at: Date.now(), host };
  return { host };
}
let diagCache: { at: number; value: InstagramDiagnostics } | null = null;

function redact(message: string): string {
  const token = instagramToken();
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
      tokenType: null,
      graphHost: null,
      facebookAccount: null,
      facebookPages: null,
      facebookMeSummary: null,
      tokenShape: null,
    };
  }
  if (!forceRefresh && diagCache && Date.now() - diagCache.at < DIAG_TTL_MS) {
    return diagCache.value;
  }

  const token = instagramToken()!;
  const version = graphVersion();
  const result: InstagramDiagnostics = {
    configured: true,
    instagramAccount: null,
    instagramTokenError: null,
    webhookSubscribed: null,
    webhookSubscribeError: null,
    subscribedFields: null,
    checkedAt: new Date().toISOString(),
    tokenType: null,
    graphHost: null,
    facebookAccount: null,
    facebookPages: null,
    facebookMeSummary: null,
    tokenShape: null,
  };

  const me = await graphCall(`${GRAPH_HOST}/${version}/me?fields=id,user_id,username,account_type`, "GET", token, true);
  if (!me.ok) {
    let message = me.error || "unknown error";
    const fb = await graphCall(`${FACEBOOK_GRAPH_HOST}/${version}/me?fields=id,name`, "GET", token, true);
    if (fb.ok) {
      // Токен Facebook Login (обычно токен Страницы). Instagram API with Facebook Login работает через graph.facebook.com.
      result.tokenType = "facebook_login";
      result.graphHost = FACEBOOK_GRAPH_HOST;
      result.facebookAccount = { id: String(fb.payload.id ?? ""), name: String(fb.payload.name ?? "") };
      result.facebookMeSummary = redact(
        JSON.stringify(fb.payload, (k, v) => (typeof v === "string" && v.length > 40 ? v.slice(0, 6) + "…" : v)),
      ).slice(0, 500);
      result.tokenShape = `len=${token.length}, prefix=${token.slice(0, 3)}, dotted=${token.includes(".")}, parts=${token.split("|").length}`;
      console.info("[instagram] facebook /me payload:", result.facebookMeSummary, result.tokenShape);
      for (const probe of [
        `${FACEBOOK_GRAPH_HOST}/${version}/me/accounts?fields=id,name,instagram_business_account{id,username}`,
        `${FACEBOOK_GRAPH_HOST}/${version}/17841476834991178?fields=id,username,name`,
        `${FACEBOOK_GRAPH_HOST}/${version}/17841476834991178/subscribed_apps`,
        `${FACEBOOK_GRAPH_HOST}/${version}/me/businesses?fields=id,name`,
      ]) {
        try {
          const resp = await fetch(probe, { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" });
          const text = await resp.text();
          console.info("[instagram] probe2", probe.replace(FACEBOOK_GRAPH_HOST, ""), resp.status, redact(text).slice(0, 600));
        } catch (error) {
          console.error("[instagram] probe2 failed", error instanceof Error ? error.message : error);
        }
      }
      for (const probe of [
        `${FACEBOOK_GRAPH_HOST}/${version}/me`,
        `${FACEBOOK_GRAPH_HOST}/me`,
        `${FACEBOOK_GRAPH_HOST}/${version}/me/permissions`,
        `${FACEBOOK_GRAPH_HOST}/${version}/me?fields=id,name&access_token=${encodeURIComponent(token)}`,
      ]) {
        try {
          const useBearer = !probe.includes("access_token=");
          const resp = await fetch(probe, { headers: useBearer ? { Authorization: `Bearer ${token}` } : {}, cache: "no-store" });
          const text = await resp.text();
          console.info(
            "[instagram] probe",
            probe.replace(/access_token=[^&]+/, "access_token=[redacted]").replace(FACEBOOK_GRAPH_HOST, ""),
            resp.status,
            resp.headers.get("content-type"),
            redact(text).slice(0, 400),
          );
        } catch (error) {
          console.error("[instagram] probe failed", error instanceof Error ? error.message : error);
        }
      }
      const pages = await graphCall(
        `${FACEBOOK_GRAPH_HOST}/${version}/me/accounts?fields=id,name,instagram_business_account{id,username}`,
        "GET",
        token,
        true,
      );
      if (pages.ok && Array.isArray(pages.payload.data)) {
        result.facebookPages = (pages.payload.data as Record<string, unknown>[]).map((pg) => {
          const ig = (pg.instagram_business_account ?? null) as Record<string, unknown> | null;
          return {
            id: String(pg.id ?? ""),
            name: String(pg.name ?? ""),
            instagramId: ig ? String(ig.id ?? "") : null,
            instagramUsername: ig ? String(ig.username ?? "") : null,
          };
        });
      }
      // Для токена Страницы /me — это сама Страница; связанный IG-аккаунт берём из instagram_business_account.
      const pageIg = await graphCall(
        `${FACEBOOK_GRAPH_HOST}/${version}/me?fields=instagram_business_account{id,username}`,
        "GET",
        token,
        true,
      );
      const igAcc = pageIg.ok ? ((pageIg.payload.instagram_business_account ?? null) as Record<string, unknown> | null) : null;
      let igId = igAcc ? String(igAcc.id ?? "") : "";
      let igUsername = igAcc ? String(igAcc.username ?? "") : "";
      if (!igId && result.facebookPages) {
        const linked = result.facebookPages.find((pg) => pg.instagramId);
        if (linked) {
          igId = linked.instagramId || "";
          igUsername = linked.instagramUsername || "";
        }
      }
      if (igId) {
        const igInfo = await graphCall(
          `${FACEBOOK_GRAPH_HOST}/${version}/${encodeURIComponent(igId)}?fields=id,username`,
          "GET",
          token,
          true,
        );
        if (igInfo.ok && igInfo.payload.username) igUsername = String(igInfo.payload.username);
        result.instagramAccount = { id: igId, username: igUsername, accountType: "facebook_login" };
      }
      console.info("[instagram] token is a Facebook Login token", {
        facebookId: result.facebookAccount.id,
        facebookName: result.facebookAccount.name,
        instagramId: igId || null,
        instagramUsername: igUsername || null,
        pages: result.facebookPages,
        pagesError: pages.ok ? null : pages.error,
      });

      const targets = Array.from(new Set([igId, "me"].filter(Boolean)));
      const errors: string[] = [];
      for (const target of targets) {
        const base = `${FACEBOOK_GRAPH_HOST}/${version}/${encodeURIComponent(target)}/subscribed_apps`;
        let res = await graphCall(`${base}?subscribed_fields=comments,messages`, "POST", token, true);
        if (!res.ok) {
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
        }
        if (res.payload.success === false) {
          errors.push(`${target}: success=false`);
          continue;
        }
        result.webhookSubscribed = true;
        console.info("[instagram] facebook subscribed_apps ok via", target);
        break;
      }
      if (result.webhookSubscribed !== true) {
        result.webhookSubscribed = false;
        result.webhookSubscribeError = errors.join(" ; ") || "unknown error";
        console.error("[instagram] facebook subscribed_apps failed:", result.webhookSubscribeError);
      }
      for (const target of targets) {
        const sub = await graphCall(
          `${FACEBOOK_GRAPH_HOST}/${version}/${encodeURIComponent(target)}/subscribed_apps`,
          "GET",
          token,
          true,
        );
        if (sub.ok) {
          const data = Array.isArray(sub.payload.data) ? (sub.payload.data as Record<string, unknown>[]) : [];
          const fields = new Set<string>(result.subscribedFields ?? []);
          for (const item of data) {
            const f = item.subscribed_fields;
            if (Array.isArray(f)) f.forEach((x) => fields.add(String(x)));
          }
          result.subscribedFields = Array.from(fields);
          console.info(
            `[instagram] facebook subscribed_apps (${target}):`,
            JSON.stringify(data.map((d) => ({ id: d.id, name: d.name, subscribed_fields: d.subscribed_fields }))),
          );
        } else {
          console.error(`[instagram] facebook GET subscribed_apps (${target}) failed:`, sub.error);
        }
      }
      diagCache = { at: Date.now(), value: result };
      hostCache = { at: Date.now(), host: FACEBOOK_GRAPH_HOST };
      return result;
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
  hostCache = { at: Date.now(), host: GRAPH_HOST };
  console.info("[instagram] token ok for account", {
    id,
    appScopedId: String(me.payload.id ?? ""),
    username: result.instagramAccount.username,
    accountType: result.instagramAccount.accountType,
  });

  result.tokenType = "instagram_login";
  result.graphHost = GRAPH_HOST;
  const ids = Array.from(new Set([id, String(me.payload.id ?? "")].filter(Boolean)));
  const errors: string[] = [];
  outer: for (const target of ["me", ...ids]) {
    const base = `${result.graphHost}/${version}/${encodeURIComponent(target)}/subscribed_apps`;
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
  const sub = await graphCall(`${result.graphHost}/${version}/me/subscribed_apps`, "GET", token, true);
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
