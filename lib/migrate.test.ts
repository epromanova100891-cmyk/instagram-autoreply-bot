import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import Database from "better-sqlite3";
import { GUIDE_REPLY, REELS_COMMENT_KEYWORDS, REPLY_VARIANTS } from "./seeds";

test("existing database gains typo tolerance and the updated Phuket rule", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ig-bot-migrate-"));
  const file = path.join(dir, "bot.db");
  const db = new Database(file);
  db.exec(`
    CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
    CREATE TABLE rules (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      active INTEGER NOT NULL DEFAULT 1,
      priority INTEGER NOT NULL,
      source TEXT NOT NULL,
      trigger_type TEXT NOT NULL,
      match_mode TEXT NOT NULL,
      keywords_json TEXT NOT NULL,
      reply_text TEXT NOT NULL,
      reply_link TEXT NOT NULL DEFAULT '',
      public_comment_reply TEXT NOT NULL DEFAULT '',
      cooldown_hours INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
  `);
  const now = "2026-01-01T00:00:00.000Z";
  db.prepare(`
    INSERT INTO rules (
      id, name, active, priority, source, trigger_type, match_mode, keywords_json,
      reply_text, reply_link, public_comment_reply, cooldown_hours, created_at, updated_at
    ) VALUES (?, ?, 1, 1, 'direct', 'keywords', 'contains', ?, 'старый ответ', '', '', 12, ?, ?)
  `).run("seed-phuket-guide", "Пример: гайд по Пхукету", JSON.stringify(["гайд", "пхукет"]), now, now);
  db.prepare(`
    INSERT INTO rules (
      id, name, active, priority, source, trigger_type, match_mode, keywords_json,
      reply_text, reply_link, public_comment_reply, cooldown_hours, created_at, updated_at
    ) VALUES (?, ?, 1, 2, 'reels', 'keywords', 'exact', ?, 'ссылка', '', '', 6, ?, ?)
  `).run("custom-rule", "Своё правило", JSON.stringify(["ссылка"]), now, now);
  db.prepare(`
    INSERT INTO rules (
      id, name, active, priority, source, trigger_type, match_mode, keywords_json,
      reply_text, reply_link, public_comment_reply, cooldown_hours, created_at, updated_at
    ) VALUES (?, ?, 1, 3, 'reels', 'keywords', 'contains', ?, 'старый ответ на Reels', '', 'Отправила вам в Direct', 6, ?, ?)
  `).run("seed-reels-want", "Пример: комментарий к Reels", JSON.stringify(["хочу", "ссылка"]), now, now);
  db.close();

  process.env.DATABASE_PATH = file;
  const { listRules } = await import("./db");
  const rules = listRules();
  const phuket = rules.find((rule) => rule.id === "seed-phuket-guide");
  const custom = rules.find((rule) => rule.id === "custom-rule");
  assert.ok(phuket);
  assert.deepEqual(phuket.keywords, ["пхукет", "отдых", "зимовка", "гайд", "хочу"]);
  assert.equal(phuket.source, "all");
  assert.equal(phuket.typoTolerant, true);
  assert.equal(phuket.replyText, GUIDE_REPLY);
  assert.equal(phuket.replyLink, "");
  const reels = rules.find((rule) => rule.id === "seed-reels-want");
  assert.ok(reels);
  assert.equal(reels.replyText, GUIDE_REPLY);
  assert.deepEqual(reels.keywords, REELS_COMMENT_KEYWORDS);
  assert.equal(reels.typoTolerant, true);
  assert.equal(reels.publicCommentReply, REPLY_VARIANTS.join("\n"));
  assert.equal(reels.replyVariants, REPLY_VARIANTS.join("\n"));
  assert.equal(phuket.publicCommentReply, REPLY_VARIANTS.join("\n"));
  assert.equal(phuket.replyVariants, REPLY_VARIANTS.join("\n"));
  const stories = rules.find((rule) => rule.id === "seed-stories-warm");
  assert.ok(stories);
  assert.equal(stories.replyText, GUIDE_REPLY);
  assert.equal(stories.replyVariants, REPLY_VARIANTS.join("\n"));
  const reelsFallback = rules.find((rule) => rule.id === "seed-reels-fallback");
  assert.ok(reelsFallback);
  assert.equal(reelsFallback.replyText, GUIDE_REPLY);
  assert.equal(reelsFallback.publicCommentReply, REPLY_VARIANTS.join("\n"));
  const fallback = rules.find((rule) => rule.id === "seed-direct-fallback");
  assert.ok(fallback);
  assert.equal(fallback.source, "direct");
  assert.equal(fallback.triggerType, "fallback");
  assert.equal(fallback.replyText, GUIDE_REPLY);
  assert.ok(custom);
  assert.equal(custom.replyText, "ссылка");
  assert.equal(custom.typoTolerant, true);
  assert.deepEqual(custom.keywords, ["ссылка"]);
  assert.equal(custom.matchMode, "exact");
  assert.equal(custom.replyVariants, "");
  assert.equal(custom.publicCommentReply, "");
});
