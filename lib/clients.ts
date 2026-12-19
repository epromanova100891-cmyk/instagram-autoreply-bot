import crypto from "node:crypto";
import { getDb } from "./db";
import { normalizeKeywords } from "./text";
import { normalizeVariantText } from "./variants";
import type {
  ClientPlan,
  ClientPublic,
  ClientRecord,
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

type ClientRow = {
  id: string;
  name: string;
  slug: string;
  password_hash: string;
  instagram_access_token: string;
  webhook_verify_token: string;
  bot_enabled: number;
  plan: ClientPlan;
  expires_at: string | null;
  created_at: string;
  updated_at: string;
};

type ClientRuleRow = {
  id: string;
  client_id: string;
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

type ClientLogRow = {
  id: string;
  client_id: string;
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

const VALID_PLANS: ClientPlan[] = ["self", "turnkey", "yearly"];
const SLUG_RE = /^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$/;

export function normalizeSlug(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
}

export function isValidSlug(slug: string): boolean {
  return SLUG_RE.test(slug);
}

export function isValidPlan(plan: unknown): plan is ClientPlan {
  return typeof plan === "string" && VALID_PLANS.includes(plan as ClientPlan);
}

export function hashClientPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(password, salt, 64).toString("hex");
  return `scrypt$${salt}$${derived}`;
}

export function verifyClientPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split("$");
  if (parts.length !== 3 || parts[0] !== "scrypt") return false;
  const [, salt, hashHex] = parts;
  if (!salt || !hashHex) return false;
  const expected = Buffer.from(hashHex, "hex");
  const actual = crypto.scryptSync(password, salt, expected.length);
  if (actual.length !== expected.length) return false;
  return crypto.timingSafeEqual(actual, expected);
}

function mapClient(row: ClientRow): ClientRecord {
  return {
    id: row.id,
    name: row.name,
    slug: row.slug,
    passwordHash: row.password_hash,
    instagramAccessToken: row.instagram_access_token,
    webhookVerifyToken: row.webhook_verify_token,
    botEnabled: row.bot_enabled === 1,
    plan: isValidPlan(row.plan) ? row.plan : "self",
    expiresAt: row.expires_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapClientRule(row: ClientRuleRow): Rule {
  return {
    id: row.id,
    name: row.name,
    active: row.active === 1,
    priority: row.priority,
    source: row.source,
    triggerType: row.trigger_type,
    matchMode: row.match_mode,
    keywords: JSON.parse(row.keywords_json || "[]"),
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

function mapClientLog(row: ClientLogRow): LogEntry {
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
    simulated: row.simulated === 1,
  };
}

export function toClientPublic(client: ClientRecord, rulesCount?: number): ClientPublic {
  const count =
    rulesCount !== undefined
      ? rulesCount
      : ((
          getDb()
            .prepare("SELECT COUNT(*) AS c FROM client_rules WHERE client_id = ?")
            .get(client.id) as { c: number } | undefined
        )?.c ?? 0);
  return {
    id: client.id,
    name: client.name,
    slug: client.slug,
    webhookVerifyToken: client.webhookVerifyToken,
    botEnabled: client.botEnabled,
    plan: client.plan,
    expiresAt: client.expiresAt,
    createdAt: client.createdAt,
    updatedAt: client.updatedAt,
    instagramTokenConfigured: Boolean(client.instagramAccessToken.trim()),
    rulesCount: count,
  };
}

export function listClients(): ClientPublic[] {
  const db = getDb();
  const rows = db
    .prepare("SELECT * FROM clients ORDER BY created_at DESC")
    .all() as ClientRow[];
  const counts = new Map<string, number>();
  const countRows = db
    .prepare("SELECT client_id, COUNT(*) AS c FROM client_rules GROUP BY client_id")
    .all() as Array<{ client_id: string; c: number }>;
  for (const r of countRows) counts.set(r.client_id, r.c);
  return rows.map((row) => toClientPublic(mapClient(row), counts.get(row.id) ?? 0));
}

export function getClientById(id: string): ClientRecord | null {
  const row = getDb().prepare("SELECT * FROM clients WHERE id = ?").get(id) as ClientRow | undefined;
  return row ? mapClient(row) : null;
}

export function getClientBySlug(slug: string): ClientRecord | null {
  const row = getDb()
    .prepare("SELECT * FROM clients WHERE slug = ?")
    .get(slug.toLowerCase()) as ClientRow | undefined;
  return row ? mapClient(row) : null;
}

export function createClient(input: {
  name: string;
  slug: string;
  password: string;
  plan?: ClientPlan;
  instagramAccessToken?: string;
  expiresAt?: string | null;
}): ClientRecord {
  const db = getDb();
  const slug = normalizeSlug(input.slug);
  if (!isValidSlug(slug)) {
    throw new Error("Slug должен состоять из латинских букв, цифр и дефиса (3–40 символов)");
  }
  const existing = getClientBySlug(slug);
  if (existing) {
    throw new Error(`Клиент со slug «${slug}» уже существует`);
  }
  const now = new Date().toISOString();
  const id = crypto.randomUUID();
  const verifyToken = `fd_${crypto.randomBytes(16).toString("hex")}`;
  const passwordHash = hashClientPassword(input.password);
  const plan: ClientPlan = input.plan && isValidPlan(input.plan) ? input.plan : "self";
  const token = (input.instagramAccessToken || "").trim();
  const expiresAt = input.expiresAt?.trim() || null;

  db.prepare(`
    INSERT INTO clients (
      id, name, slug, password_hash, instagram_access_token,
      webhook_verify_token, bot_enabled, plan, expires_at, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?)
  `).run(id, input.name.trim(), slug, passwordHash, token, verifyToken, plan, expiresAt, now, now);

  return getClientById(id)!;
}

export function updateClient(
  id: string,
  patch: {
    name?: string;
    password?: string;
    instagramAccessToken?: string;
    botEnabled?: boolean;
    plan?: ClientPlan;
    expiresAt?: string | null;
  },
): ClientRecord | null {
  const current = getClientById(id);
  if (!current) return null;
  const now = new Date().toISOString();
  const name = patch.name !== undefined ? patch.name.trim() || current.name : current.name;
  const passwordHash =
    patch.password !== undefined && patch.password.length > 0
      ? hashClientPassword(patch.password)
      : current.passwordHash;
  const token =
    patch.instagramAccessToken !== undefined
      ? patch.instagramAccessToken.trim()
      : current.instagramAccessToken;
  const botEnabled = patch.botEnabled !== undefined ? patch.botEnabled : current.botEnabled;
  const plan = patch.plan !== undefined && isValidPlan(patch.plan) ? patch.plan : current.plan;
  const expiresAt = patch.expiresAt !== undefined ? patch.expiresAt : current.expiresAt;

  getDb()
    .prepare(`
      UPDATE clients
      SET name = ?, password_hash = ?, instagram_access_token = ?,
          bot_enabled = ?, plan = ?, expires_at = ?, updated_at = ?
      WHERE id = ?
    `)
    .run(name, passwordHash, token, botEnabled ? 1 : 0, plan, expiresAt, now, id);

  return getClientById(id);
}

export function deleteClient(id: string): boolean {
  const result = getDb().prepare("DELETE FROM clients WHERE id = ?").run(id);
  return result.changes > 0;
}

/* ---------- Per-Client Rules ---------- */

function compactClientPriorities(clientId: string) {
  const db = getDb();
  const rows = db
    .prepare("SELECT id FROM client_rules WHERE client_id = ? ORDER BY priority ASC, created_at ASC")
    .all(clientId) as Array<{ id: string }>;
  const update = db.prepare("UPDATE client_rules SET priority = ? WHERE id = ? AND client_id = ?");
  const run = db.transaction(() => {
    rows.forEach((row, index) => update.run(index + 1, row.id, clientId));
  });
  run();
}

export function listClientRules(clientId: string): Rule[] {
  const rows = getDb()
    .prepare("SELECT * FROM client_rules WHERE client_id = ? ORDER BY priority ASC, created_at ASC")
    .all(clientId) as ClientRuleRow[];
  return rows.map(mapClientRule);
}

export function getClientRule(clientId: string, ruleId: string): Rule | null {
  const row = getDb()
    .prepare("SELECT * FROM client_rules WHERE id = ? AND client_id = ?")
    .get(ruleId, clientId) as ClientRuleRow | undefined;
  return row ? mapClientRule(row) : null;
}

export function createClientRule(clientId: string, input: RuleInput): Rule {
  const db = getDb();
  const maxRow = db
    .prepare("SELECT COALESCE(MAX(priority), 0) AS max_priority FROM client_rules WHERE client_id = ?")
    .get(clientId) as { max_priority: number };
  const now = new Date().toISOString();
  const id = crypto.randomUUID();
  db.prepare(`
    INSERT INTO client_rules (
      id, client_id, name, active, priority, source, trigger_type, match_mode,
      keywords_json, typo_tolerant, reply_text, reply_link, reply_variants,
      public_comment_reply, cooldown_hours, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    id,
    clientId,
    input.name.trim(),
    input.active === false ? 0 : 1,
    maxRow.max_priority + 1,
    input.source,
    input.triggerType,
    input.matchMode,
    JSON.stringify(normalizeKeywords(input.keywords)),
    input.typoTolerant === false ? 0 : 1,
    input.replyText.trim(),
    (input.replyLink || "").trim(),
    normalizeVariantText(input.replyVariants || ""),
    (input.publicCommentReply || "").trim(),
    Math.max(0, Math.round(input.cooldownHours || 0)),
    now,
    now,
  );
  return getClientRule(clientId, id)!;
}

export function updateClientRule(
  clientId: string,
  ruleId: string,
  patch: Partial<RuleInput>,
): Rule | null {
  const current = getClientRule(clientId, ruleId);
  if (!current) return null;
  const next = {
    name: patch.name !== undefined ? patch.name.trim() : current.name,
    active: patch.active !== undefined ? patch.active : current.active,
    source: patch.source ?? current.source,
    triggerType: patch.triggerType ?? current.triggerType,
    matchMode: patch.matchMode ?? current.matchMode,
    keywords: patch.keywords !== undefined ? normalizeKeywords(patch.keywords) : current.keywords,
    typoTolerant: patch.typoTolerant !== undefined ? patch.typoTolerant : current.typoTolerant,
    replyText: patch.replyText !== undefined ? patch.replyText.trim() : current.replyText,
    replyLink: patch.replyLink !== undefined ? patch.replyLink.trim() : current.replyLink,
    replyVariants:
      patch.replyVariants !== undefined
        ? normalizeVariantText(patch.replyVariants)
        : current.replyVariants,
    publicCommentReply:
      patch.publicCommentReply !== undefined
        ? patch.publicCommentReply.trim()
        : current.publicCommentReply,
    cooldownHours:
      patch.cooldownHours !== undefined
        ? Math.max(0, Math.round(patch.cooldownHours))
        : current.cooldownHours,
  };
  getDb()
    .prepare(`
      UPDATE client_rules
      SET name = ?, active = ?, source = ?, trigger_type = ?, match_mode = ?,
          keywords_json = ?, typo_tolerant = ?, reply_text = ?, reply_link = ?,
          reply_variants = ?, public_comment_reply = ?, cooldown_hours = ?, updated_at = ?
      WHERE id = ? AND client_id = ?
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
      new Date().toISOString(),
      ruleId,
      clientId,
    );
  return getClientRule(clientId, ruleId);
}

export function deleteClientRule(clientId: string, ruleId: string): boolean {
  const result = getDb()
    .prepare("DELETE FROM client_rules WHERE id = ? AND client_id = ?")
    .run(ruleId, clientId);
  if (result.changes > 0) compactClientPriorities(clientId);
  return result.changes > 0;
}

export function moveClientRule(clientId: string, ruleId: string, direction: "up" | "down"): Rule[] {
  const db = getDb();
  const rules = listClientRules(clientId);
  const index = rules.findIndex((rule) => rule.id === ruleId);
  if (index === -1) return rules;
  const swapIndex = direction === "up" ? index - 1 : index + 1;
  if (swapIndex < 0 || swapIndex >= rules.length) return rules;
  const current = rules[index];
  const neighbor = rules[swapIndex];
  const update = db.prepare("UPDATE client_rules SET priority = ? WHERE id = ? AND client_id = ?");
  const run = db.transaction(() => {
    update.run(neighbor.priority, current.id, clientId);
    update.run(current.priority, neighbor.id, clientId);
  });
  run();
  return listClientRules(clientId);
}

/* ---------- Per-Client Logs, Dedup & Cooldowns ---------- */

export function insertClientLog(
  clientId: string,
  entry: Omit<LogEntry, "id" | "createdAt">,
): LogEntry {
  const log: LogEntry = {
    id: crypto.randomUUID(),
    createdAt: new Date().toISOString(),
    ...entry,
  };
  getDb()
    .prepare(`
      INSERT INTO client_logs (
        id, client_id, created_at, source, kind, status, sender_id, sender_name,
        incoming_text, matched_rule_id, matched_rule_name, reply_text,
        public_comment_reply, detail, simulated
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `)
    .run(
      log.id,
      clientId,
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

export function listClientLogs(
  clientId: string,
  filters: {
    source?: EventSource | "all";
    status?: LogStatus | "all";
    limit?: number;
  } = {},
): LogEntry[] {
  const clauses: string[] = ["client_id = ?"];
  const params: unknown[] = [clientId];
  if (filters.source && filters.source !== "all") {
    clauses.push("source = ?");
    params.push(filters.source);
  }
  if (filters.status && filters.status !== "all") {
    clauses.push("status = ?");
    params.push(filters.status);
  }
  const limit = Math.min(Math.max(filters.limit || 100, 1), 300);
  const rows = getDb()
    .prepare(`SELECT * FROM client_logs WHERE ${clauses.join(" AND ")} ORDER BY created_at DESC LIMIT ?`)
    .all(...params, limit) as ClientLogRow[];
  return rows.map(mapClientLog);
}

export function markClientProcessed(clientId: string, eventId: string): boolean {
  try {
    getDb()
      .prepare("INSERT INTO client_processed_events (client_id, event_id, created_at) VALUES (?, ?, ?)")
      .run(clientId, eventId, new Date().toISOString());
    return true;
  } catch {
    return false;
  }
}

export function getClientCooldown(clientId: string, ruleId: string, senderId: string): string | null {
  const row = getDb()
    .prepare("SELECT last_replied_at FROM client_cooldowns WHERE client_id = ? AND rule_id = ? AND sender_id = ?")
    .get(clientId, ruleId, senderId) as { last_replied_at: string } | undefined;
  return row?.last_replied_at ?? null;
}

export function touchClientCooldown(clientId: string, ruleId: string, senderId: string) {
  getDb()
    .prepare(`
      INSERT INTO client_cooldowns (client_id, rule_id, sender_id, last_replied_at)
      VALUES (?, ?, ?, ?)
      ON CONFLICT(client_id, rule_id, sender_id) DO UPDATE SET last_replied_at = excluded.last_replied_at
    `)
    .run(clientId, ruleId, senderId, new Date().toISOString());
}
