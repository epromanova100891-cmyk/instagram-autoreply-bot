import fs from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";
import {
  GUIDE_REPLY,
  PHUKET_KEYWORDS,
  REELS_COMMENT_KEYWORDS,
  REPLY_VARIANTS_TEXT,
  SEEDED_RULES,
} from "./seeds";
import { normalizeKeywords } from "./text";
import { normalizeVariantText } from "./variants";
import type {
  EventKind,
  EventSource,
  LogEntry,
  LogStatus,
  MatchMode,
  Rule,
  RuleInput,
  SourceFilter,
  TriggerType,
} from "./types";

type RuleRow = {
  id: string;
  name: string;
  active: number;
  priority: number;
  source: SourceFilter;
  trigger_type: TriggerType;
  match_mode: MatchMode;
  keywords_json: string;
  typo_tolerant: number;
  reply_text: string;
  reply_link: string;
  reply_variants: string;
  public_comment_reply: string;
  cooldown_hours: number;
  created_at: string;
  updated_at: string;
};

type LogRow = {
  id: string;
  created_at: string;
  source: EventSource;
  kind: EventKind;
  status: LogStatus;
  sender_id: string;
  sender_name: string;
  incoming_text: string;
  matched_rule_id: string | null;
  matched_rule_name: string | null;
  reply_text: string | null;
  public_comment_reply: string | null;
  detail: string | null;
  simulated: number;
};

const globalForDb = globalThis as unknown as { __igBotDb?: Database.Database };

function dbPath(): string {
  return process.env.DATABASE_PATH || path.join(process.cwd(), "data", "bot.db");
}

function openDb(): Database.Database {
  if (globalForDb.__igBotDb) return globalForDb.__igBotDb;
  const file = dbPath();
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new Database(file);
  db.pragma("journal_mode = WAL");
  db.pragma("foreign_keys = ON");
  migrate(db);
  seedIfEmpty(db);
  upgradeSeededPhuket(db);
  upgradeSeededReplies(db);
  upgradeSeededVariants(db);
  placeReelsFallback(db);
  compactPriorities(db);
  globalForDb.__igBotDb = db;
  return db;
}

function migrate(db: Database.Database) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS rules (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      active INTEGER NOT NULL DEFAULT 1,
      priority INTEGER NOT NULL,
      source TEXT NOT NULL,
      trigger_type TEXT NOT NULL,
      match_mode TEXT NOT NULL,
      keywords_json TEXT NOT NULL,
      typo_tolerant INTEGER NOT NULL DEFAULT 1,
      reply_text TEXT NOT NULL,
      reply_link TEXT NOT NULL DEFAULT '',
      reply_variants TEXT NOT NULL DEFAULT '',
      public_comment_reply TEXT NOT NULL DEFAULT '',
      cooldown_hours INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS logs (
      id TEXT PRIMARY KEY,
      created_at TEXT NOT NULL,
      source TEXT NOT NULL,
      kind TEXT NOT NULL,
      status TEXT NOT NULL,
      sender_id TEXT NOT NULL,
      sender_name TEXT NOT NULL,
      incoming_text TEXT NOT NULL,
      matched_rule_id TEXT,
      matched_rule_name TEXT,
      reply_text TEXT,
      public_comment_reply TEXT,
      detail TEXT,
      simulated INTEGER NOT NULL DEFAULT 0
    );
    CREATE TABLE IF NOT EXISTS processed_events (
      event_id TEXT PRIMARY KEY,
      created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS cooldowns (
      rule_id TEXT NOT NULL,
      sender_id TEXT NOT NULL,
      last_replied_at TEXT NOT NULL,
      PRIMARY KEY (rule_id, sender_id)
    );
    CREATE INDEX IF NOT EXISTS idx_logs_created ON logs (created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_rules_priority ON rules (priority ASC);

    CREATE TABLE IF NOT EXISTS clients (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      slug TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      instagram_access_token TEXT NOT NULL DEFAULT '',
      webhook_verify_token TEXT NOT NULL,
      bot_enabled INTEGER NOT NULL DEFAULT 1,
      plan TEXT NOT NULL DEFAULT 'self',
      expires_at TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS client_rules (
      id TEXT PRIMARY KEY,
      client_id TEXT NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      active INTEGER NOT NULL DEFAULT 1,
      priority INTEGER NOT NULL,
      source TEXT NOT NULL,
      trigger_type TEXT NOT NULL,
      match_mode TEXT NOT NULL,
      keywords_json TEXT NOT NULL,
      typo_tolerant INTEGER NOT NULL DEFAULT 1,
      reply_text TEXT NOT NULL,
      reply_link TEXT NOT NULL DEFAULT '',
      reply_variants TEXT NOT NULL DEFAULT '',
      public_comment_reply TEXT NOT NULL DEFAULT '',
      cooldown_hours INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS client_logs (
      id TEXT PRIMARY KEY,
      client_id TEXT NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
      created_at TEXT NOT NULL,
      source TEXT NOT NULL,
      kind TEXT NOT NULL,
      status TEXT NOT NULL,
      sender_id TEXT NOT NULL,
      sender_name TEXT NOT NULL,
      incoming_text TEXT NOT NULL,
      matched_rule_id TEXT,
      matched_rule_name TEXT,
      reply_text TEXT,
      public_comment_reply TEXT,
      detail TEXT,
      simulated INTEGER NOT NULL DEFAULT 0
    );
    CREATE TABLE IF NOT EXISTS client_processed_events (
      client_id TEXT NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
      event_id TEXT NOT NULL,
      created_at TEXT NOT NULL,
      PRIMARY KEY (client_id, event_id)
    );
    CREATE TABLE IF NOT EXISTS client_cooldowns (
      client_id TEXT NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
      rule_id TEXT NOT NULL,
      sender_id TEXT NOT NULL,
      last_replied_at TEXT NOT NULL,
      PRIMARY KEY (client_id, rule_id, sender_id)
    );
    CREATE INDEX IF NOT EXISTS idx_client_rules_priority ON client_rules (client_id, priority ASC);
    CREATE INDEX IF NOT EXISTS idx_client_logs_created ON client_logs (client_id, created_at DESC);
  `);
  const bot = db.prepare("SELECT value FROM settings WHERE key = ?").get("bot_enabled") as
    | { value: string }
    | undefined;
  if (!bot) {
    db.prepare("INSERT INTO settings (key, value) VALUES (?, ?)").run("bot_enabled", "1");
  }
  const columns = db.prepare("PRAGMA table_info(rules)").all() as Array<{ name: string }>;
  if (!columns.some((column) => column.name === "typo_tolerant")) {
    db.exec("ALTER TABLE rules ADD COLUMN typo_tolerant INTEGER NOT NULL DEFAULT 1");
  }
  const latest = db.prepare("PRAGMA table_info(rules)").all() as Array<{ name: string }>;
  if (!latest.some((column) => column.name === "reply_variants")) {
    db.exec("ALTER TABLE rules ADD COLUMN reply_variants TEXT NOT NULL DEFAULT ''");
  }
}

function upgradeSeededPhuket(db: Database.Database) {
  const flag = db.prepare("SELECT value FROM settings WHERE key = ?").get("seed_phuket_keywords_v2") as
    | { value: string }
    | undefined;
  if (flag) return;
  db.prepare(`
    UPDATE rules
    SET source = 'all',
        keywords_json = ?,
        typo_tolerant = 1,
        updated_at = ?
    WHERE id = 'seed-phuket-guide'
  `).run(JSON.stringify(PHUKET_KEYWORDS), new Date().toISOString());
  db.prepare("INSERT INTO settings (key, value) VALUES ('seed_phuket_keywords_v2', '1')").run();
}

function upgradeSeededReplies(db: Database.Database) {
  const flag = db.prepare("SELECT value FROM settings WHERE key = ?").get("seed_guide_reply_v1") as
    | { value: string }
    | undefined;
  if (flag) return;
  const now = new Date().toISOString();
  db.prepare(`
    UPDATE rules
    SET reply_text = ?, reply_link = '', updated_at = ?
    WHERE id = 'seed-phuket-guide'
  `).run(GUIDE_REPLY, now);
  db.prepare(`
    UPDATE rules
    SET reply_text = ?, reply_link = '', keywords_json = ?, typo_tolerant = 1,
        match_mode = 'contains', trigger_type = 'keywords', source = 'reels', updated_at = ?
    WHERE id = 'seed-reels-want'
  `).run(GUIDE_REPLY, JSON.stringify(REELS_COMMENT_KEYWORDS), now);

  const fallback = db.prepare("SELECT id FROM rules WHERE id = ?").get("seed-direct-fallback") as
    | { id: string }
    | undefined;
  if (fallback) {
    db.prepare(`
      UPDATE rules
      SET name = ?, source = 'direct', trigger_type = 'fallback', match_mode = 'contains',
          keywords_json = '[]', typo_tolerant = 1, reply_text = ?, reply_link = '',
          public_comment_reply = '', active = 1, updated_at = ?
      WHERE id = 'seed-direct-fallback'
    `).run("По умолчанию: любое сообщение в Direct", GUIDE_REPLY, now);
  } else {
    const max = db.prepare("SELECT COALESCE(MAX(priority), 0) AS n FROM rules").get() as { n: number };
    db.prepare(`
      INSERT INTO rules (
        id, name, active, priority, source, trigger_type, match_mode, keywords_json, typo_tolerant,
        reply_text, reply_link, public_comment_reply, cooldown_hours, created_at, updated_at
      ) VALUES (?, ?, 1, ?, 'direct', 'fallback', 'contains', '[]', 1, ?, '', '', 12, ?, ?)
    `).run("seed-direct-fallback", "По умолчанию: любое сообщение в Direct", max.n + 1, GUIDE_REPLY, now, now);
  }
  db.prepare("INSERT INTO settings (key, value) VALUES ('seed_guide_reply_v1', '1')").run();
}

function upgradeSeededVariants(db: Database.Database) {
  const flag = db.prepare("SELECT value FROM settings WHERE key = ?").get("seed_reply_variants_v1") as
    | { value: string }
    | undefined;
  if (flag) return;
  const now = new Date().toISOString();
  db.prepare(`
    UPDATE rules
    SET reply_variants = ?, public_comment_reply = ?, updated_at = ?
    WHERE id = 'seed-phuket-guide'
  `).run(REPLY_VARIANTS_TEXT, REPLY_VARIANTS_TEXT, now);
  const stories = db.prepare("SELECT id FROM rules WHERE id = ?").get("seed-stories-warm") as { id: string } | undefined;
  if (stories) {
    db.prepare(`
      UPDATE rules
      SET name = ?, reply_text = ?, reply_link = '', reply_variants = ?, public_comment_reply = '', updated_at = ?
      WHERE id = 'seed-stories-warm'
    `).run("Пример: Stories — фраза и гайд", GUIDE_REPLY, REPLY_VARIANTS_TEXT, now);
  } else {
    const max = db.prepare("SELECT COALESCE(MAX(priority), 0) AS n FROM rules").get() as { n: number };
    db.prepare(`
      INSERT INTO rules (
        id, name, active, priority, source, trigger_type, match_mode, keywords_json, typo_tolerant,
        reply_text, reply_link, reply_variants, public_comment_reply, cooldown_hours, created_at, updated_at
      ) VALUES (?, ?, 1, ?, 'stories', 'fallback', 'contains', '[]', 1, ?, '', ?, '', 24, ?, ?)
    `).run("seed-stories-warm", "Пример: Stories — фраза и гайд", max.n + 1, GUIDE_REPLY, REPLY_VARIANTS_TEXT, now, now);
  }
  db.prepare(`
    UPDATE rules
    SET reply_variants = ?, public_comment_reply = ?, updated_at = ?
    WHERE id = 'seed-reels-want'
  `).run(REPLY_VARIANTS_TEXT, REPLY_VARIANTS_TEXT, now);

  const reelsFallback = db.prepare("SELECT id FROM rules WHERE id = ?").get("seed-reels-fallback") as
    | { id: string }
    | undefined;
  if (!reelsFallback) {
    const max = db.prepare("SELECT COALESCE(MAX(priority), 0) AS n FROM rules").get() as { n: number };
    db.prepare(`
      INSERT INTO rules (
        id, name, active, priority, source, trigger_type, match_mode, keywords_json, typo_tolerant,
        reply_text, reply_link, reply_variants, public_comment_reply, cooldown_hours, created_at, updated_at
      ) VALUES (?, ?, 1, ?, 'reels', 'fallback', 'contains', '[]', 1, ?, '', ?, ?, 12, ?, ?)
    `).run(
      "seed-reels-fallback",
      "По умолчанию: комментарии и сообщения Reels",
      max.n + 1,
      GUIDE_REPLY,
      REPLY_VARIANTS_TEXT,
      REPLY_VARIANTS_TEXT,
      now,
      now,
    );
  }
  db.prepare("INSERT INTO settings (key, value) VALUES ('seed_reply_variants_v1', '1')").run();
}

function placeReelsFallback(db: Database.Database) {
  const reels = db.prepare("SELECT priority FROM rules WHERE id = ?").get("seed-reels-fallback") as
    | { priority: number }
    | undefined;
  const direct = db.prepare("SELECT priority FROM rules WHERE id = ?").get("seed-direct-fallback") as
    | { priority: number }
    | undefined;
  if (!reels || !direct || reels.priority < direct.priority) return;
  db.prepare("UPDATE rules SET priority = priority + 1 WHERE priority >= ? AND id != 'seed-reels-fallback'").run(
    direct.priority,
  );
  db.prepare("UPDATE rules SET priority = ? WHERE id = 'seed-reels-fallback'").run(direct.priority);
}

function compactPriorities(db: Database.Database) {
  const rows = db.prepare("SELECT id FROM rules ORDER BY priority ASC, created_at ASC").all() as Array<{
    id: string;
  }>;
  const update = db.prepare("UPDATE rules SET priority = ? WHERE id = ?");
  const tx = db.transaction(() => {
    rows.forEach((row, index) => update.run(index + 1, row.id));
  });
  tx();
}

function seedIfEmpty(db: Database.Database) {
  const count = db.prepare("SELECT COUNT(*) AS n FROM rules").get() as { n: number };
  if (count.n > 0) return;
  const now = new Date().toISOString();
  const seeds = SEEDED_RULES;

  const insert = db.prepare(`
    INSERT INTO rules (
      id, name, active, priority, source, trigger_type, match_mode, keywords_json, typo_tolerant,
      reply_text, reply_link, reply_variants, public_comment_reply, cooldown_hours, created_at, updated_at
    ) VALUES (
      @id, @name, @active, @priority, @source, @triggerType, @matchMode, @keywordsJson, @typoTolerant,
      @replyText, @replyLink, @replyVariants, @publicCommentReply, @cooldownHours, @createdAt, @updatedAt
    )
  `);

  const tx = db.transaction(() => {
    for (const seed of seeds) {
      insert.run({
        id: seed.id,
        name: seed.name,
        active: seed.active ? 1 : 0,
        priority: seed.priority,
        source: seed.source,
        triggerType: seed.triggerType,
        matchMode: seed.matchMode,
        keywordsJson: JSON.stringify(normalizeKeywords(seed.keywords)),
        typoTolerant: seed.typoTolerant === false ? 0 : 1,
        replyText: seed.replyText,
        replyLink: seed.replyLink || "",
        replyVariants: seed.replyVariants || "",
        publicCommentReply: seed.publicCommentReply || "",
        cooldownHours: seed.cooldownHours,
        createdAt: now,
        updatedAt: now,
      });
    }
  });
  tx();
}

function mapRule(row: RuleRow): Rule {
  return {
    id: row.id,
    name: row.name,
    active: Boolean(row.active),
    priority: row.priority,
    source: row.source,
    triggerType: row.trigger_type,
    matchMode: row.match_mode,
    keywords: JSON.parse(row.keywords_json) as string[],
    typoTolerant: row.typo_tolerant !== 0,
    replyText: row.reply_text,
    replyLink: row.reply_link,
    replyVariants: row.reply_variants || "",
    publicCommentReply: row.public_comment_reply,
    cooldownHours: row.cooldown_hours,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapLog(row: LogRow): LogEntry {
  return {
    id: row.id,
    createdAt: row.created_at,
    source: row.source,
    kind: row.kind,
    status: row.status,
    senderId: row.sender_id,
    senderName: row.sender_name,
    incomingText: row.incoming_text,
    matchedRuleId: row.matched_rule_id,
    matchedRuleName: row.matched_rule_name,
    replyText: row.reply_text,
    publicCommentReply: row.public_comment_reply,
    detail: row.detail,
    simulated: Boolean(row.simulated),
  };
}

export function getDb(): Database.Database {
  return openDb();
}

export function isBotEnabled(): boolean {
  const row = getDb().prepare("SELECT value FROM settings WHERE key = ?").get("bot_enabled") as
    | { value: string }
    | undefined;
  return row?.value !== "0";
}

export function setBotEnabled(enabled: boolean) {
  getDb()
    .prepare(
      "INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
    )
    .run("bot_enabled", enabled ? "1" : "0");
}

export function listRules(): Rule[] {
  const rows = getDb()
    .prepare("SELECT * FROM rules ORDER BY priority ASC, created_at ASC")
    .all() as RuleRow[];
  return rows.map(mapRule);
}

export function getRule(id: string): Rule | null {
  const row = getDb().prepare("SELECT * FROM rules WHERE id = ?").get(id) as RuleRow | undefined;
  return row ? mapRule(row) : null;
}

export function createRule(input: RuleInput): Rule {
  const db = getDb();
  const now = new Date().toISOString();
  const max = db.prepare("SELECT COALESCE(MAX(priority), 0) AS n FROM rules").get() as { n: number };
  const id = crypto.randomUUID();
  db.prepare(`
    INSERT INTO rules (
      id, name, active, priority, source, trigger_type, match_mode, keywords_json, typo_tolerant,
      reply_text, reply_link, reply_variants, public_comment_reply, cooldown_hours, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    id,
    input.name.trim(),
    input.active === false ? 0 : 1,
    max.n + 1,
    input.source,
    input.triggerType,
    input.matchMode,
    JSON.stringify(normalizeKeywords(input.keywords)),
    input.typoTolerant === false ? 0 : 1,
    input.replyText.trim(),
    (input.replyLink || "").trim(),
    normalizeVariantText(input.replyVariants || ""),
    normalizeVariantText(input.publicCommentReply || ""),
    Math.max(0, Math.floor(input.cooldownHours || 0)),
    now,
    now,
  );
  return getRule(id)!;
}

export function updateRule(id: string, input: Partial<RuleInput> & { active?: boolean }): Rule | null {
  const current = getRule(id);
  if (!current) return null;
  const next: Rule = {
    ...current,
    name: input.name !== undefined ? input.name.trim() : current.name,
    active: input.active !== undefined ? input.active : current.active,
    source: input.source ?? current.source,
    triggerType: input.triggerType ?? current.triggerType,
    matchMode: input.matchMode ?? current.matchMode,
    keywords: input.keywords ? normalizeKeywords(input.keywords) : current.keywords,
    typoTolerant: input.typoTolerant !== undefined ? input.typoTolerant : current.typoTolerant,
    replyText: input.replyText !== undefined ? input.replyText.trim() : current.replyText,
    replyLink: input.replyLink !== undefined ? input.replyLink.trim() : current.replyLink,
    replyVariants:
      input.replyVariants !== undefined ? normalizeVariantText(input.replyVariants) : current.replyVariants,
    publicCommentReply:
      input.publicCommentReply !== undefined
        ? normalizeVariantText(input.publicCommentReply)
        : current.publicCommentReply,
    cooldownHours:
      input.cooldownHours !== undefined
        ? Math.max(0, Math.floor(input.cooldownHours))
        : current.cooldownHours,
    updatedAt: new Date().toISOString(),
  };
  getDb()
    .prepare(`
      UPDATE rules SET
        name = ?, active = ?, source = ?, trigger_type = ?, match_mode = ?, keywords_json = ?,
        typo_tolerant = ?, reply_text = ?, reply_link = ?, reply_variants = ?, public_comment_reply = ?, cooldown_hours = ?, updated_at = ?
      WHERE id = ?
    `)
    .run(
      next.name,
      next.active ? 1 : 0,
      next.source,
      next.triggerType,
      next.matchMode,
      JSON.stringify(next.keywords),
      next.typoTolerant ? 1 : 0,
      next.replyText,
      next.replyLink,
      next.replyVariants,
      next.publicCommentReply,
      next.cooldownHours,
      next.updatedAt,
      id,
    );
  return getRule(id);
}

export function deleteRule(id: string): boolean {
  const db = getDb();
  const result = db.prepare("DELETE FROM rules WHERE id = ?").run(id);
  if (result.changes > 0) compactPriorities(db);
  return result.changes > 0;
}

export function reorderRules(ids: string[]): Rule[] {
  const db = getDb();
  const existing = listRules();
  const known = new Set(existing.map((rule) => rule.id));
  const ordered = ids.filter((id) => known.has(id));
  for (const rule of existing) {
    if (!ordered.includes(rule.id)) ordered.push(rule.id);
  }
  const update = db.prepare("UPDATE rules SET priority = ?, updated_at = ? WHERE id = ?");
  const now = new Date().toISOString();
  const tx = db.transaction(() => {
    ordered.forEach((id, index) => update.run(index + 1, now, id));
  });
  tx();
  return listRules();
}

export function moveRule(id: string, direction: "up" | "down"): Rule[] {
  const rules = listRules();
  const index = rules.findIndex((rule) => rule.id === id);
  if (index < 0) return rules;
  const swapWith = direction === "up" ? index - 1 : index + 1;
  if (swapWith < 0 || swapWith >= rules.length) return rules;
  const ids = rules.map((rule) => rule.id);
  [ids[index], ids[swapWith]] = [ids[swapWith], ids[index]];
  return reorderRules(ids);
}

export function insertLog(entry: Omit<LogEntry, "id" | "createdAt"> & { id?: string; createdAt?: string }): LogEntry {
  const log: LogEntry = {
    id: entry.id || crypto.randomUUID(),
    createdAt: entry.createdAt || new Date().toISOString(),
    source: entry.source,
    kind: entry.kind,
    status: entry.status,
    senderId: entry.senderId,
    senderName: entry.senderName,
    incomingText: entry.incomingText,
    matchedRuleId: entry.matchedRuleId,
    matchedRuleName: entry.matchedRuleName,
    replyText: entry.replyText,
    publicCommentReply: entry.publicCommentReply,
    detail: entry.detail,
    simulated: entry.simulated,
  };
  getDb()
    .prepare(`
      INSERT INTO logs (
        id, created_at, source, kind, status, sender_id, sender_name, incoming_text,
        matched_rule_id, matched_rule_name, reply_text, public_comment_reply, detail, simulated
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `)
    .run(
      log.id,
      log.createdAt,
      log.source,
      log.kind,
      log.status,
      log.senderId,
      log.senderName,
      log.incomingText,
      log.matchedRuleId,
      log.matchedRuleName,
      log.replyText,
      log.publicCommentReply,
      log.detail,
      log.simulated ? 1 : 0,
    );
  return log;
}

export function listLogs(filters: {
  source?: EventSource | "all";
  status?: LogStatus | "all";
  limit?: number;
}): LogEntry[] {
  const clauses: string[] = [];
  const params: unknown[] = [];
  if (filters.source && filters.source !== "all") {
    clauses.push("source = ?");
    params.push(filters.source);
  }
  if (filters.status && filters.status !== "all") {
    clauses.push("status = ?");
    params.push(filters.status);
  }
  const where = clauses.length ? `WHERE ${clauses.join(" AND ")}` : "";
  const limit = Math.min(Math.max(filters.limit || 100, 1), 300);
  const rows = getDb()
    .prepare(`SELECT * FROM logs ${where} ORDER BY created_at DESC LIMIT ?`)
    .all(...params, limit) as LogRow[];
  return rows.map(mapLog);
}

export function markProcessed(eventId: string): boolean {
  try {
    getDb()
      .prepare("INSERT INTO processed_events (event_id, created_at) VALUES (?, ?)")
      .run(eventId, new Date().toISOString());
    return true;
  } catch {
    return false;
  }
}

export function getCooldown(ruleId: string, senderId: string): string | null {
  const row = getDb()
    .prepare("SELECT last_replied_at FROM cooldowns WHERE rule_id = ? AND sender_id = ?")
    .get(ruleId, senderId) as { last_replied_at: string } | undefined;
  return row?.last_replied_at ?? null;
}

export function touchCooldown(ruleId: string, senderId: string) {
  getDb()
    .prepare(`
      INSERT INTO cooldowns (rule_id, sender_id, last_replied_at)
      VALUES (?, ?, ?)
      ON CONFLICT(rule_id, sender_id) DO UPDATE SET last_replied_at = excluded.last_replied_at
    `)
    .run(ruleId, senderId, new Date().toISOString());
}
