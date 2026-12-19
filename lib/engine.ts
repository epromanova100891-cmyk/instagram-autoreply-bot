import {
  getCooldown,
  insertLog,
  isBotEnabled,
  listRules,
  markProcessed,
  touchCooldown,
} from "./db";
import { sendDirectMessage, sendPrivateReply, sendPublicCommentReply } from "./instagram";
import { textMatchesKeywords } from "./match";
import { buildOutgoingReply } from "./variants";
import type { IncomingEvent, LogStatus, ProcessResult, Rule } from "./types";

function sourceMatches(rule: Rule, event: IncomingEvent): boolean {
  return rule.source === "all" || rule.source === event.source;
}

function keywordMatches(rule: Rule, text: string): boolean {
  if (!text.trim() || rule.keywords.length === 0) return false;
  return textMatchesKeywords(text, rule.keywords, {
    mode: rule.matchMode,
    tolerant: rule.typoTolerant !== false,
  });
}

export function findMatchingRule(event: IncomingEvent, rules = listRules()): Rule | null {
  const active = rules.filter((rule) => rule.active && sourceMatches(rule, event));
  const keywordHit = active.find(
    (rule) => rule.triggerType === "keywords" && keywordMatches(rule, event.text),
  );
  if (keywordHit) return keywordHit;
  return active.find((rule) => rule.triggerType === "fallback") ?? null;
}

function cooldownActive(rule: Rule, senderId: string): boolean {
  if (!rule.cooldownHours || rule.cooldownHours <= 0) return false;
  const last = getCooldown(rule.id, senderId);
  if (!last) return false;
  const elapsed = Date.now() - new Date(last).getTime();
  return elapsed < rule.cooldownHours * 60 * 60 * 1000;
}

function logResult(
  event: IncomingEvent,
  status: LogStatus,
  rule: Rule | null,
  replyText: string | null,
  publicCommentReply: string | null,
  detail: string | null,
  simulated: boolean,
): ProcessResult {
  const log = insertLog({
    source: event.source,
    kind: event.kind,
    status,
    senderId: event.senderId,
    senderName: event.senderName,
    incomingText: event.text,
    matchedRuleId: rule?.id ?? null,
    matchedRuleName: rule?.name ?? null,
    replyText,
    publicCommentReply,
    detail,
    simulated,
  });
  return { status, matchedRule: rule, replyText, publicCommentReply, detail, log };
}

export async function processEvent(
  event: IncomingEvent,
  options: { simulate?: boolean; skipDedup?: boolean } = {},
): Promise<ProcessResult> {
  const simulate = Boolean(options.simulate);

  if (!simulate && !options.skipDedup && event.eventId) {
    const fresh = markProcessed(event.eventId);
    if (!fresh) {
      return logResult(event, "skipped", null, null, null, "Повторная доставка вебхука, ответ не отправлялся", simulate);
    }
  }

  if (!simulate && !isBotEnabled()) {
    return logResult(event, "skipped", null, null, null, "Бот выключен", simulate);
  }

  const rules = listRules();
  const rule = findMatchingRule(event, rules);
  if (!rule) {
    return logResult(event, "no_match", null, null, null, "Ни одно активное правило не подошло", simulate);
  }

  if (!simulate && cooldownActive(rule, event.senderId)) {
    return logResult(
      event,
      "skipped",
      rule,
      null,
      null,
      `Пауза: этому человеку уже отвечали по правилу «${rule.name}» меньше ${rule.cooldownHours} ч назад`,
      simulate,
    );
  }

  const outgoing = buildOutgoingReply(event, rule, rules);
  const replyText = outgoing.replyText;
  const publicCommentReply = outgoing.publicCommentReply;

  if (!replyText) {
    return logResult(event, "error", rule, null, publicCommentReply, "У правила пустой текст ответа", simulate);
  }

  if (simulate) {
    return logResult(
      event,
      "test",
      rule,
      replyText,
      publicCommentReply,
      "Симулятор: ответ показан, в Instagram ничего не отправлялось",
      true,
    );
  }

  try {
    if (event.kind === "comment") {
      if (!event.commentId) {
        throw new Error("В событии комментария нет comment_id");
      }
      const dm = await sendPrivateReply(event.commentId, replyText);
      let publicDetail = "";
      if (publicCommentReply) {
        const posted = await sendPublicCommentReply(event.commentId, publicCommentReply);
        publicDetail = posted.simulated
          ? " Публичный ответ на комментарий записан как симуляция."
          : " Публичный ответ на комментарий опубликован.";
      }
      touchCooldown(rule.id, event.senderId);
      const status: LogStatus = dm.simulated ? "test" : "sent";
      return logResult(
        event,
        status,
        rule,
        replyText,
        publicCommentReply,
        `${dm.detail}${publicDetail}`,
        dm.simulated,
      );
    }

    const dm = await sendDirectMessage(event.senderId, replyText);
    touchCooldown(rule.id, event.senderId);
    const status: LogStatus = dm.simulated ? "test" : "sent";
    return logResult(event, status, rule, replyText, null, dm.detail, dm.simulated);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Неизвестная ошибка отправки";
    return logResult(event, "error", rule, replyText, publicCommentReply, message, false);
  }
}

import {
  getClientCooldown,
  insertClientLog,
  listClientRules,
  markClientProcessed,
  touchClientCooldown,
} from "./clients";
import type { ClientRecord } from "./types";

function clientCooldownActive(clientId: string, rule: Rule, senderId: string): boolean {
  if (!rule.cooldownHours || rule.cooldownHours <= 0) return false;
  const last = getClientCooldown(clientId, rule.id, senderId);
  if (!last) return false;
  const elapsed = Date.now() - new Date(last).getTime();
  return elapsed < rule.cooldownHours * 60 * 60 * 1000;
}

function logClientResult(
  clientId: string,
  event: IncomingEvent,
  status: LogStatus,
  rule: Rule | null,
  replyText: string | null,
  publicCommentReply: string | null,
  detail: string | null,
  simulated: boolean,
): ProcessResult {
  const log = insertClientLog(clientId, {
    source: event.source,
    kind: event.kind,
    status,
    senderId: event.senderId,
    senderName: event.senderName,
    incomingText: event.text,
    matchedRuleId: rule?.id ?? null,
    matchedRuleName: rule?.name ?? null,
    replyText,
    publicCommentReply,
    detail,
    simulated,
  });
  return { status, matchedRule: rule, replyText, publicCommentReply, detail, log };
}

export async function processClientEvent(
  client: ClientRecord,
  event: IncomingEvent,
  options: { simulate?: boolean; skipDedup?: boolean } = {},
): Promise<ProcessResult> {
  const simulate = Boolean(options.simulate);

  if (!simulate && !options.skipDedup && event.eventId) {
    const fresh = markClientProcessed(client.id, event.eventId);
    if (!fresh) {
      return logClientResult(
        client.id,
        event,
        "skipped",
        null,
        null,
        null,
        "Повторная доставка вебхука, ответ не отправлялся",
        simulate,
      );
    }
  }

  if (!simulate && !client.botEnabled) {
    return logClientResult(client.id, event, "skipped", null, null, null, "Бот выключен", simulate);
  }

  const rules = listClientRules(client.id);
  const rule = findMatchingRule(event, rules);
  if (!rule) {
    return logClientResult(
      client.id,
      event,
      "no_match",
      null,
      null,
      null,
      "Ни одно активное правило не подошло",
      simulate,
    );
  }

  if (!simulate && clientCooldownActive(client.id, rule, event.senderId)) {
    return logClientResult(
      client.id,
      event,
      "skipped",
      rule,
      null,
      null,
      `Пауза: этому человеку уже отвечали по правилу «${rule.name}» меньше ${rule.cooldownHours} ч назад`,
      simulate,
    );
  }

  const outgoing = buildOutgoingReply(event, rule, rules);
  const replyText = outgoing.replyText;
  const publicCommentReply = outgoing.publicCommentReply;

  if (!replyText) {
    return logClientResult(
      client.id,
      event,
      "error",
      rule,
      null,
      publicCommentReply,
      "У правила пустой текст ответа",
      simulate,
    );
  }

  if (simulate) {
    return logClientResult(
      client.id,
      event,
      "test",
      rule,
      replyText,
      publicCommentReply,
      "Симулятор: ответ показан, в Instagram ничего не отправлялось",
      true,
    );
  }

  const token = client.instagramAccessToken;
  try {
    if (event.kind === "comment") {
      if (!event.commentId) {
        throw new Error("В событии комментария нет comment_id");
      }
      const dm = await sendPrivateReply(event.commentId, replyText, token);
      let publicDetail = "";
      if (publicCommentReply) {
        const posted = await sendPublicCommentReply(event.commentId, publicCommentReply, token);
        publicDetail = posted.simulated
          ? " Публичный ответ на комментарий записан как симуляция."
          : " Публичный ответ на комментарий опубликован.";
      }
      touchClientCooldown(client.id, rule.id, event.senderId);
      const status: LogStatus = dm.simulated ? "test" : "sent";
      return logClientResult(
        client.id,
        event,
        status,
        rule,
        replyText,
        publicCommentReply,
        `${dm.detail}${publicDetail}`,
        dm.simulated,
      );
    }

    const dm = await sendDirectMessage(event.senderId, replyText, token);
    touchClientCooldown(client.id, rule.id, event.senderId);
    const status: LogStatus = dm.simulated ? "test" : "sent";
    return logClientResult(client.id, event, status, rule, replyText, null, dm.detail, dm.simulated);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Неизвестная ошибка отправки";
    return logClientResult(client.id, event, "error", rule, replyText, publicCommentReply, message, false);
  }
}
