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
