import { composeDm, normalizeKeywords, utf8Bytes } from "./text";
import type { MatchMode, RuleInput, SourceFilter, TriggerType } from "./types";
import { COMMENT_CHAR_LIMIT, DM_BYTE_LIMIT } from "./types";
import { formatOpeningReply, parseVariants } from "./variants";

const SOURCES: SourceFilter[] = ["all", "direct", "reels", "stories"];
const TRIGGERS: TriggerType[] = ["keywords", "fallback"];
const MODES: MatchMode[] = ["contains", "exact"];

export function parseRuleInput(body: unknown, partial = false): { ok: true; value: Partial<RuleInput> } | { ok: false; error: string } {
  if (!body || typeof body !== "object") return { ok: false, error: "Некорректные данные правила" };
  const data = body as Record<string, unknown>;
  const value: Partial<RuleInput> = {};

  if (!partial || data.name !== undefined) {
    if (typeof data.name !== "string" || !data.name.trim()) return { ok: false, error: "Укажите название правила" };
    value.name = data.name.trim();
  }
  if (data.active !== undefined) {
    if (typeof data.active !== "boolean") return { ok: false, error: "Поле active должно быть да/нет" };
    value.active = data.active;
  }
  if (!partial || data.source !== undefined) {
    if (!SOURCES.includes(data.source as SourceFilter)) return { ok: false, error: "Выберите источник" };
    value.source = data.source as SourceFilter;
  }
  if (!partial || data.triggerType !== undefined) {
    if (!TRIGGERS.includes(data.triggerType as TriggerType)) return { ok: false, error: "Выберите тип срабатывания" };
    value.triggerType = data.triggerType as TriggerType;
  }
  if (!partial || data.matchMode !== undefined) {
    if (data.matchMode === undefined && partial) {
      // keep existing
    } else if (!MODES.includes(data.matchMode as MatchMode)) {
      return { ok: false, error: "Выберите режим совпадения" };
    } else {
      value.matchMode = data.matchMode as MatchMode;
    }
  }
  if (!partial || data.keywords !== undefined) {
    const keywords = Array.isArray(data.keywords)
      ? data.keywords.map((item) => String(item))
      : typeof data.keywords === "string"
        ? data.keywords.split(/[,;\n]/)
        : [];
    value.keywords = normalizeKeywords(keywords);
  }
  if (data.typoTolerant !== undefined) {
    if (typeof data.typoTolerant !== "boolean") {
      return { ok: false, error: "Поле опечаток должно быть да или нет" };
    }
    value.typoTolerant = data.typoTolerant;
  }
  if (!partial || data.replyText !== undefined) {
    if (typeof data.replyText !== "string" || !data.replyText.trim()) {
      return { ok: false, error: "Напишите текст ответа" };
    }
    value.replyText = data.replyText;
  }
  if (data.replyLink !== undefined) {
    if (typeof data.replyLink !== "string") return { ok: false, error: "Ссылка должна быть текстом" };
    value.replyLink = data.replyLink;
  }
  if (data.replyVariants !== undefined) {
    if (typeof data.replyVariants !== "string") {
      return { ok: false, error: "Фразы для Stories и Reels должны быть текстом" };
    }
    value.replyVariants = data.replyVariants;
  }
  if (data.publicCommentReply !== undefined) {
    if (typeof data.publicCommentReply !== "string") {
      return { ok: false, error: "Публичный ответ должен быть текстом" };
    }
    value.publicCommentReply = data.publicCommentReply;
    const tooLong = parseVariants(data.publicCommentReply).find((line) => line.length > COMMENT_CHAR_LIMIT);
    if (tooLong) {
      return { ok: false, error: "Одна из публичных фраз длиннее 2200 символов" };
    }
  }
  if (!partial || data.cooldownHours !== undefined) {
    const hours = Number(data.cooldownHours ?? 0);
    if (!Number.isFinite(hours) || hours < 0 || hours > 720) {
      return { ok: false, error: "Пауза должна быть от 0 до 720 часов" };
    }
    value.cooldownHours = hours;
  }

  const trigger = value.triggerType;
  if (trigger === "keywords" && value.keywords && value.keywords.length === 0) {
    return { ok: false, error: "Добавьте хотя бы одно ключевое слово" };
  }

  if (value.replyText !== undefined) {
    const composed = composeDm(value.replyText, value.replyLink || "");
    if (!composed) return { ok: false, error: "Текст ответа пустой" };
    if (utf8Bytes(composeDm(value.replyText, value.replyLink || "")) > DM_BYTE_LIMIT) {
      return { ok: false, error: "Ответ длиннее лимита Instagram: 1000 байт UTF-8" };
    }
    if (utf8Bytes(`${value.replyText.trim()}${value.replyLink ? `\n${value.replyLink.trim()}` : ""}`) > DM_BYTE_LIMIT) {
      return { ok: false, error: "Ответ вместе со ссылкой длиннее 1000 байт UTF-8" };
    }
    const openings = parseVariants(value.replyVariants || "");
    const body = composeDm(value.replyText, value.replyLink || "");
    const overflow = openings.find((opening) => utf8Bytes(formatOpeningReply(opening, body)) > DM_BYTE_LIMIT);
    if (overflow) {
      return { ok: false, error: "Фраза вместе с текстом ответа длиннее 1000 байт UTF-8" };
    }
  }

  return { ok: true, value };
}
