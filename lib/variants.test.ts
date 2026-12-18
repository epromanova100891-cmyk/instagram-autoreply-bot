import assert from "node:assert/strict";
import test from "node:test";
import { findMatchingRule } from "./engine";
import { GUIDE_LINK, GUIDE_REPLY, REPLY_VARIANTS, SEEDED_RULES } from "./seeds";
import { utf8Bytes } from "./text";
import type { IncomingEvent, Rule } from "./types";
import {
  buildOutgoingReply,
  formatOpeningReply,
  parseVariants,
  pickVariant,
} from "./variants";

function asRule(seed: (typeof SEEDED_RULES)[number]): Rule {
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

function event(partial: Partial<IncomingEvent> & Pick<IncomingEvent, "source" | "kind" | "text">): IncomingEvent {
  return {
    eventId: partial.text,
    senderId: "person",
    senderName: "Анна",
    commentId: partial.kind === "comment" ? "c1" : undefined,
    rawSummary: "test",
    ...partial,
  };
}

test("the four public phrases keep their emoji and stay on separate lines", () => {
  assert.deepEqual(parseVariants(REPLY_VARIANTS.join("\n")), REPLY_VARIANTS);
  assert.equal(REPLY_VARIANTS[0], "Загляни в Директ, информацию скинула 💌");
  assert.equal(REPLY_VARIANTS[1], "Информация в директе 🌴");
  assert.equal(REPLY_VARIANTS[2], "Отправила в Direct ✨");
  assert.equal(REPLY_VARIANTS[3], "Ловите в директе 😉");
  for (const phrase of REPLY_VARIANTS) {
    assert.match(phrase, /\p{Extended_Pictographic}/u);
  }
});

test("a fixed random draw can select each of the four phrases", () => {
  const picked = REPLY_VARIANTS.map((_, index) => pickVariant(REPLY_VARIANTS, () => index / REPLY_VARIANTS.length));
  assert.deepEqual(picked, REPLY_VARIANTS);
});

test("repeated draws eventually use every phrase", () => {
  const seen = new Set<string>();
  for (let i = 0; i < 400; i += 1) {
    const phrase = pickVariant(REPLY_VARIANTS);
    assert.ok(phrase);
    seen.add(phrase);
  }
  assert.deepEqual([...seen].sort(), [...REPLY_VARIANTS].sort());
});

test("a matching comment gets one public phrase and the private guide", () => {
  const comment = event({ source: "reels", kind: "comment", text: "хочу ссылку" });
  const rule = findMatchingRule(comment, rules);
  assert.ok(rule);
  for (let index = 0; index < REPLY_VARIANTS.length; index += 1) {
    const outgoing = buildOutgoingReply(comment, rule, rules, () => index / REPLY_VARIANTS.length);
    assert.equal(outgoing.publicCommentReply, REPLY_VARIANTS[index]);
    assert.equal(outgoing.replyText, GUIDE_REPLY);
    assert.equal(outgoing.replyText.includes(GUIDE_LINK), true);
    assert.ok(utf8Bytes(outgoing.replyText) <= 1000);
  }
});

test("Stories and Reels messages open with one phrase and keep the guide link", () => {
  const cases: IncomingEvent[] = [
    event({ source: "stories", kind: "story_reply", text: "очень красиво" }),
    event({ source: "stories", kind: "story_mention", text: "смотри" }),
    event({ source: "stories", kind: "story_reply", text: "пхукет" }),
    event({ source: "reels", kind: "reel_share", text: "хочу гайд" }),
    event({ source: "reels", kind: "reel_share", text: "просто ролик" }),
  ];
  for (const incoming of cases) {
    const rule = findMatchingRule(incoming, rules);
    assert.ok(rule, incoming.text);
    for (let index = 0; index < REPLY_VARIANTS.length; index += 1) {
      const outgoing = buildOutgoingReply(incoming, rule, rules, () => index / REPLY_VARIANTS.length);
      const expected = formatOpeningReply(REPLY_VARIANTS[index], GUIDE_REPLY);
      assert.equal(outgoing.replyText, expected, `${incoming.kind} ${incoming.text}`);
      assert.equal(outgoing.replyText.startsWith(REPLY_VARIANTS[index]), true);
      assert.equal(outgoing.replyText.includes(GUIDE_LINK), true);
      assert.equal(outgoing.publicCommentReply, null);
      assert.ok(utf8Bytes(outgoing.replyText) <= 1000, `${utf8Bytes(outgoing.replyText)} bytes`);
      assert.match(outgoing.replyText, /\p{Extended_Pictographic}/u);
    }
  }
});

test("Direct replies stay the exact guide text", () => {
  for (const text of ["пхукет", "привет", "просто вопрос"]) {
    const incoming = event({ source: "direct", kind: "text", text });
    const rule = findMatchingRule(incoming, rules);
    assert.ok(rule);
    const outgoing = buildOutgoingReply(incoming, rule, rules, () => 0);
    assert.equal(outgoing.replyText, GUIDE_REPLY, text);
    assert.equal(outgoing.publicCommentReply, null);
  }
});
