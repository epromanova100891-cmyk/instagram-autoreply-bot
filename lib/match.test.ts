import assert from "node:assert/strict";
import test from "node:test";
import { findMatchingRule } from "./engine";
import { damerauLevenshtein, editBudget, textMatchesKeywords, tokenMatchesKeyword } from "./match";
import type { IncomingEvent, Rule } from "./types";

const PHUKET = ["пхукет", "отдых", "зимовка", "гайд", "хочу"];

function matches(text: string, tolerant = true): boolean {
  return textMatchesKeywords(text, PHUKET, { mode: "contains", tolerant });
}

const POSITIVE = [
  "пхукет",
  "отдых",
  "зимовка",
  "гайд",
  "хочу",
  "Пхукет",
  "Гайд",
  "Отдых",
  "Зимовка",
  "Хочу",
  "ПХУКЕТ",
  "ХОЧУ",
  "ЗИМОВКА",
  "ОТДЫХ",
  "ГАЙД",
  "на Пхукете",
  "про зимовку",
  "хочу гайд",
  "отдыха",
  "зимовке",
  "гайда",
  "хочется",
  "пухкет",
  "пхукт",
  "отдыз",
  "зимофка",
  "гайт",
  "хачу",
  "хочю",
  "Пхукет!!!",
  "гайд,",
  "Хочу гайд 😍",
  "Пхукёт",
];

const NEGATIVE = [
  "привет",
  "спасибо",
  "море",
  "пакет",
  "гид",
  "хорошо",
  "хоккей",
  "поход",
  "гайка",
  "зимой",
  "хотя",
  "гайдлайн",
  "отлично",
  "ссылка",
  "погода",
];

test("edit budget scales with word length", () => {
  assert.equal(editBudget(3), 0);
  assert.equal(editBudget("гайд".length), 1);
  assert.equal(editBudget("хочу".length), 1);
  assert.equal(editBudget("отдых".length), 1);
  assert.equal(editBudget("пхукет".length), 1);
  assert.equal(editBudget("зимовка".length), 2);
});

test("adjacent transposition costs one edit", () => {
  assert.equal(damerauLevenshtein("пхукет", "пухкет"), 1);
  assert.equal(damerauLevenshtein("пхукет", "пакет"), 2);
});

test("phuket keywords match case, forms, and typos", () => {
  for (const sample of POSITIVE) {
    assert.equal(matches(sample), true, sample);
  }
});

test("unrelated Russian words do not match", () => {
  for (const sample of NEGATIVE) {
    assert.equal(matches(sample), false, sample);
  }
});

test("strict mode keeps case and rejects typos", () => {
  assert.equal(textMatchesKeywords("пхукет", ["пхукет"], { mode: "contains", tolerant: false }), true);
  assert.equal(textMatchesKeywords("Пхукет", ["пхукет"], { mode: "contains", tolerant: false }), false);
  assert.equal(textMatchesKeywords("пухкет", ["пхукет"], { mode: "contains", tolerant: false }), false);
  assert.equal(textMatchesKeywords("на пхукете", ["пхукет"], { mode: "exact", tolerant: true }), false);
  assert.equal(textMatchesKeywords("Пхукет!", ["пхукет"], { mode: "exact", tolerant: true }), true);
});

test("inflected token shares a stem without matching a short stranger", () => {
  assert.equal(tokenMatchesKeyword("хочу", "хочется"), true);
  assert.equal(tokenMatchesKeyword("пхукет", "пхукете"), true);
  assert.equal(tokenMatchesKeyword("гайд", "гид"), false);
  assert.equal(tokenMatchesKeyword("пхукет", "пакет"), false);
});

function rule(partial: Partial<Rule> & Pick<Rule, "id" | "name" | "keywords" | "source" | "priority">): Rule {
  return {
    active: true,
    triggerType: "keywords",
    matchMode: "contains",
    replyText: "ответ",
    replyLink: "",
    replyVariants: "",
    publicCommentReply: "",
    cooldownHours: 0,
    typoTolerant: true,
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
    ...partial,
  };
}

function event(text: string, source: IncomingEvent["source"] = "direct"): IncomingEvent {
  return {
    eventId: "t",
    source,
    kind: "text",
    senderId: "u",
    senderName: "Тест",
    text,
    rawSummary: "test",
  };
}

test("guide rule wins on a typo across every channel", () => {
  const rules = [
    rule({
      id: "seed-phuket-guide",
      name: "Пример: гайд по Пхукету",
      priority: 1,
      source: "all",
      keywords: PHUKET,
    }),
    rule({
      id: "seed-reels-want",
      name: "Reels",
      priority: 2,
      source: "reels",
      keywords: ["хочу", "ссылка"],
    }),
  ];
  assert.equal(findMatchingRule(event("пухкет", "stories"), rules)?.id, "seed-phuket-guide");
  assert.equal(findMatchingRule(event("хочется", "reels"), rules)?.id, "seed-phuket-guide");
  assert.equal(findMatchingRule(event("где ссылка", "reels"), rules)?.id, "seed-reels-want");
  assert.equal(findMatchingRule(event("привет", "direct"), rules), null);
});
