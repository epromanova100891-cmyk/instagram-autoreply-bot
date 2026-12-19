import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";

test("multi-client workspace isolates clients from owner and from each other", async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "fastdirect-clients-"));
  const dbFile = path.join(tmpDir, "bot.db");
  const prevDbPath = process.env.DATABASE_PATH;
  process.env.DATABASE_PATH = dbFile;
  (globalThis as unknown as { __igBotDb?: unknown }).__igBotDb = undefined;

  try {
    const dbMod = await import("./db");
    const clientsMod = await import("./clients");
    const engineMod = await import("./engine");
    const webhookMod = await import("./webhook");

    const ownerRulesBefore = dbMod.listRules();
    assert.ok(ownerRulesBefore.length > 0, "owner seeded rules exist");

    const c1 = clientsMod.createClient({
      name: "Анна Travel",
      slug: "anna-travel",
      password: "secret-password-1",
      plan: "turnkey",
    });
    assert.equal(c1.slug, "anna-travel");
    assert.equal(c1.plan, "turnkey");
    assert.ok(c1.webhookVerifyToken.startsWith("fd_"));
    assert.equal(clientsMod.verifyClientPassword("secret-password-1", c1.passwordHash), true);
    assert.equal(clientsMod.verifyClientPassword("wrong", c1.passwordHash), false);

    const c2 = clientsMod.createClient({
      name: "Иван Fitness",
      slug: "ivan-fitness",
      password: "secret-password-2",
      plan: "yearly",
    });

    clientsMod.createClientRule(c1.id, {
      name: "Гайд Анны",
      source: "all",
      triggerType: "keywords",
      matchMode: "contains",
      keywords: ["турция", "отель"],
      typoTolerant: true,
      replyText: "Ловите список отелей!",
      replyLink: "https://t.me/anna_bot",
      publicCommentReply: "Отправили в Директ!",
      cooldownHours: 12,
    });

    assert.equal(clientsMod.listClientRules(c1.id).length, 1);
    assert.equal(clientsMod.listClientRules(c2.id).length, 0);
    assert.equal(dbMod.listRules().length, ownerRulesBefore.length, "owner rules untouched");

    const event = webhookMod.buildSimulatorEvent({
      source: "reels",
      kind: "comment",
      text: "Хочу про отели в турции!",
      senderName: "Мария",
    });

    const res1 = await engineMod.processClientEvent(c1, event, { skipDedup: true });
    assert.equal(res1.status, "test"); // no IG token -> simulator mode
    assert.equal(res1.matchedRule?.name, "Гайд Анны");
    assert.ok(res1.replyText?.includes("https://t.me/anna_bot"));

    // Cooldown triggers on second identical sender
    const res1Second = await engineMod.processClientEvent(c1, event, { skipDedup: true });
    assert.equal(res1Second.status, "skipped");

    // Client 2 does not match Client 1's rule
    const res2 = await engineMod.processClientEvent(c2, event, { skipDedup: true });
    assert.equal(res2.status, "no_match");

    assert.equal(clientsMod.listClientLogs(c1.id).length, 2);
    assert.equal(clientsMod.listClientLogs(c2.id).length, 1);

    // Deleting client cascades cleanly
    assert.equal(clientsMod.deleteClient(c1.id), true);
    assert.equal(clientsMod.getClientBySlug("anna-travel"), null);
    assert.equal(clientsMod.listClientRules(c1.id).length, 0);
    assert.equal(clientsMod.listClientLogs(c1.id).length, 0);
  } finally {
    const g = globalThis as unknown as { __igBotDb?: { close?: () => void } };
    g.__igBotDb?.close?.();
    g.__igBotDb = undefined;
    if (prevDbPath === undefined) delete process.env.DATABASE_PATH;
    else process.env.DATABASE_PATH = prevDbPath;
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
