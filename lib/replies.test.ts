import assert from "node:assert/strict";
import test from "node:test";
import { findMatchingRule } from "./engine";
import { GUIDE_REPLY, REELS_COMMENT_KEYWORDS, SEEDED_RULES } from "./seeds";
import { composeDm, utf8Bytes } from "./text";
import type { SeedRule as Seed } from "./seeds";
import type { IncomingEvent, Rule } from "./types";

function asRule(seed: Seed): Rule {
  return {
    id: seed.id,
    name: seed.name,
    active: seed.active !== false,
    priority: seed.priority,
    source: seed.source,
    triggerType: seed.triggerType,
    matchMode: seed.matchMode,
    keywords: seed.keywords,
    typoTolerant: seed.typoTolerant !== false,
    replyText: seed.replyText,
    replyLink: seed.replyLink || "",
    replyVariants: seed.replyVariants || "",
    publicCommentReply: seed.publicCommentReply || "",
    cooldownHours: seed.cooldownHours,
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
  };
}

const rules = SEEDED_RULES.map(asRule);

function direct(text: string): IncomingEvent {
  return {
    eventId: text,
    source: "direct",
    kind: "text",
    senderId: "person",
    senderName: "Анна",
    text,
    rawSummary: "test",
  };
}

function reelComment(text: string): IncomingEvent {
  return {
    eventId: `reel:${text}`,
    source: "reels",
    kind: "comment",
    senderId: "person",
    senderName: "Анна",
    text,
    commentId: "c1",
    rawSummary: "test",
  };
}

function replyOf(event: IncomingEvent): string {
  const rule = findMatchingRule(event, rules);
  assert.ok(rule, event.text);
  return composeDm(rule.replyText, rule.replyLink);
}

test("guide reply is the exact text and fits the Direct limit", () => {
  const bytes = utf8Bytes(GUIDE_REPLY);
  assert.ok(bytes <= 1000, `reply is ${bytes} bytes`);
  assert.ok(bytes <= 700, `reply should sit well under the limit, got ${bytes}`);
  assert.equal(composeDm(GUIDE_REPLY, ""), GUIDE_REPLY);
  assert.equal(GUIDE_REPLY.endsWith("https://t.me/Phuketpodcluch_bot"), true);
});

test("every Direct message receives the guide reply", () => {
  const samples = [
    "пхукет",
    "Пхукет",
    "ПХУКЕТ",
    "на Пхукете",
    "отдых",
    "ОТДЫХ",
    "отдыха",
    "зимовка",
    "ЗИМОВКА",
    "про зимовку",
    "гайд",
    "Гайд",
    "ГАЙД",
    "гайда",
    "хочу",
    "ХОЧУ",
    "хочется",
    "пухкет",
    "пхукт",
    "отдыз",
    "зимофка",
    "гайт",
    "хачу",
    "хочю",
    "Хочу гайд 😍",
    "привет",
    "здравствуйте",
    "подскажите по визе",
    "сколько стоит жильё",
    "???",
  ];
  for (const sample of samples) {
    assert.equal(replyOf(direct(sample)), GUIDE_REPLY, sample);
  }
});

test("Reels comments with the guide words get the same Direct reply", () => {
  for (const keyword of REELS_COMMENT_KEYWORDS) {
    assert.equal(replyOf(reelComment(keyword)), GUIDE_REPLY, keyword);
    assert.equal(replyOf(reelComment(keyword.toLocaleUpperCase("ru-RU"))), GUIDE_REPLY, keyword);
  }
  for (const sample of ["хочу ссылку", "пухкет", "где гайд", "отдыз на зимофке"]) {
    assert.equal(replyOf(reelComment(sample)), GUIDE_REPLY, sample);
  }
});

test("a custom rule is not required for the seeded Direct fallback", () => {
  const fallback = rules.find((rule) => rule.id === "seed-direct-fallback");
  assert.ok(fallback);
  assert.equal(fallback.source, "direct");
  assert.equal(fallback.triggerType, "fallback");
  assert.equal(fallback.replyText, GUIDE_REPLY);
  const matched = findMatchingRule(direct("просто вопрос"), rules);
  assert.equal(matched?.id, "seed-direct-fallback");
  const keyword = findMatchingRule(direct("Пхукёт!!!"), rules);
  assert.equal(keyword?.id, "seed-phuket-guide");
});
