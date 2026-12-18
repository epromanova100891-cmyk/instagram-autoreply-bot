import { createHmac, timingSafeEqual } from "node:crypto";
import type { EventKind, EventSource, IncomingEvent } from "./types";

type Json = Record<string, unknown>;

function asRecord(value: unknown): Json | null {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Json) : null;
}

function asArray(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

function asString(value: unknown): string {
  return typeof value === "string" ? value : typeof value === "number" ? String(value) : "";
}

const REEL_TYPES = new Set(["ig_reel", "reel", "share"]);
const STORY_TYPES = new Set(["story_mention"]);

function attachmentTypes(message: Json): string[] {
  return asArray(message.attachments)
    .map((item) => asString(asRecord(item)?.type).toLowerCase())
    .filter(Boolean);
}

function attachmentTitles(message: Json): string[] {
  return asArray(message.attachments)
    .map((item) => {
      const payload = asRecord(asRecord(item)?.payload);
      return asString(payload?.title) || asString(payload?.url);
    })
    .filter(Boolean);
}

function classifyMessage(message: Json): { source: EventSource; kind: EventKind; text: string } {
  const replyTo = asRecord(message.reply_to);
  const story = asRecord(replyTo?.story);
  const types = attachmentTypes(message);
  const text = asString(message.text).trim();
  const titles = attachmentTitles(message);

  if (story) {
    return {
      source: "stories",
      kind: text && /^[\p{Extended_Pictographic}\s]+$/u.test(text) ? "story_reaction" : "story_reply",
      text: text || "[ответ на Stories]",
    };
  }
  if (types.some((type) => STORY_TYPES.has(type))) {
    return {
      source: "stories",
      kind: "story_mention",
      text: text || "[упоминание в Stories]",
    };
  }
  if (types.some((type) => REEL_TYPES.has(type) || type === "ig_post")) {
    const reelish = types.some((type) => REEL_TYPES.has(type));
    return {
      source: reelish ? "reels" : "direct",
      kind: reelish ? "reel_share" : "attachment",
      text: text || titles[0] || (reelish ? "[репост Reels]" : "[вложение]"),
    };
  }
  if (types.length > 0 && !text) {
    return {
      source: "direct",
      kind: "attachment",
      text: `[вложение: ${types.join(", ")}]`,
    };
  }
  return {
    source: "direct",
    kind: types.length > 0 ? "attachment" : "text",
    text: text || "[сообщение без текста]",
  };
}

function senderName(from: Json | null, fallbackId: string): string {
  return asString(from?.username) || asString(from?.name) || fallbackId || "неизвестный отправитель";
}

function parseMessagingItem(item: Json, accountId: string): IncomingEvent | null {
  const message = asRecord(item.message);
  if (message?.is_echo === true || message?.is_deleted === true) return null;

  const sender = asRecord(item.sender);
  const recipient = asRecord(item.recipient);
  const senderId = asString(sender?.id);
  const recipientId = asString(recipient?.id);
  if (accountId && senderId && senderId === accountId) return null;
  if (senderId && recipientId && senderId === recipientId) return null;

  if (message) {
    const classified = classifyMessage(message);
    const mid = asString(message.mid) || `${senderId}:${asString(item.timestamp)}:${classified.kind}`;
    return {
      eventId: `msg:${mid}`,
      source: classified.source,
      kind: classified.kind,
      senderId: senderId || "unknown",
      senderName: senderName(sender, senderId),
      text: classified.text,
      rawSummary: classified.kind,
    };
  }

  const reaction = asRecord(item.reaction);
  if (reaction) {
    if (asString(reaction.action) === "unreact") return null;
    const emoji = asString(reaction.emoji) || asString(reaction.reaction) || "реакция";
    const storyHint = Boolean(asRecord(reaction.story) || asString(reaction.story_id));
    return {
      eventId: `react:${asString(reaction.mid) || senderId}:${emoji}`,
      source: storyHint ? "stories" : "direct",
      kind: storyHint ? "story_reaction" : "reaction",
      senderId: senderId || "unknown",
      senderName: senderName(sender, senderId),
      text: emoji,
      rawSummary: "reaction",
    };
  }

  const postback = asRecord(item.postback);
  if (postback) {
    const text = asString(postback.title) || asString(postback.payload) || "[кнопка]";
    return {
      eventId: `postback:${asString(postback.mid) || `${senderId}:${text}`}`,
      source: "direct",
      kind: "postback",
      senderId: senderId || "unknown",
      senderName: senderName(sender, senderId),
      text,
      rawSummary: "postback",
    };
  }

  return null;
}

function parseCommentValue(value: Json, accountId: string): IncomingEvent | null {
  const from = asRecord(value.from);
  const fromId = asString(from?.id) || asString(value.from_id);
  if (accountId && fromId && fromId === accountId) return null;
  if (value.parent_id) {
    // Reply threads still get a private reply only for the original commenter action.
  }
  const media = asRecord(value.media);
  const commentId = asString(value.id) || asString(value.comment_id);
  const text = asString(value.text).trim() || "[комментарий без текста]";
  const product = asString(media?.media_product_type).toUpperCase();
  return {
    eventId: `comment:${commentId || `${fromId}:${text}`}`,
    source: "reels",
    kind: "comment",
    senderId: fromId || "unknown",
    senderName: senderName(from, fromId),
    text,
    commentId: commentId || undefined,
    mediaId: asString(media?.id) || undefined,
    mediaProductType: product || undefined,
    rawSummary: product ? `comment:${product}` : "comment",
  };
}

export function parseWebhookPayload(payload: unknown): IncomingEvent[] {
  const root = asRecord(payload);
  if (!root) return [];
  const events: IncomingEvent[] = [];

  for (const entryRaw of asArray(root.entry)) {
    const entry = asRecord(entryRaw);
    if (!entry) continue;
    const accountId = asString(entry.id);

    for (const messagingRaw of asArray(entry.messaging)) {
      const messaging = asRecord(messagingRaw);
      if (!messaging) continue;
      const event = parseMessagingItem(messaging, accountId);
      if (event) events.push(event);
    }

    for (const changeRaw of asArray(entry.changes)) {
      const change = asRecord(changeRaw);
      if (!change) continue;
      const field = asString(change.field);
      if (field !== "comments" && field !== "live_comments") continue;
      const value = asRecord(change.value);
      if (!value) continue;
      const event = parseCommentValue(value, accountId);
      if (event) events.push(event);
    }

    if (asString(entry.field) === "comments" || asString(entry.field) === "live_comments") {
      const value = asRecord(entry.value);
      if (value) {
        const event = parseCommentValue(value, accountId);
        if (event) events.push(event);
      }
    }
  }

  return events;
}

export function verifyWebhookSignature(rawBody: string, header: string | null): boolean {
  const secret = process.env.META_APP_SECRET?.trim();
  if (!secret) return true;
  if (!header || !header.startsWith("sha256=")) return false;
  const expected = createHmac("sha256", secret).update(rawBody, "utf8").digest("hex");
  const received = header.slice("sha256=".length);
  const left = Buffer.from(expected, "utf8");
  const right = Buffer.from(received, "utf8");
  if (left.length !== right.length) return false;
  return timingSafeEqual(left, right);
}

export function buildSimulatorEvent(input: {
  source: EventSource;
  text: string;
  senderName?: string;
  kind?: EventKind;
}): IncomingEvent {
  const senderNameValue = (input.senderName || "Тестовый подписчик").trim() || "Тестовый подписчик";
  const senderId = `sim:${senderNameValue.toLocaleLowerCase("ru-RU")}`;
  const text = input.text.trim();
  let kind: EventKind = input.kind || "text";
  if (!input.kind) {
    if (input.source === "stories") kind = "story_reply";
    if (input.source === "reels") kind = "comment";
  }
  return {
    eventId: `sim:${crypto.randomUUID()}`,
    source: input.source,
    kind,
    senderId,
    senderName: senderNameValue,
    text: text || (input.source === "stories" ? "[ответ на Stories]" : "[пустое сообщение]"),
    commentId: input.source === "reels" && kind === "comment" ? `sim-comment-${crypto.randomUUID()}` : undefined,
    rawSummary: "simulator",
  };
}
