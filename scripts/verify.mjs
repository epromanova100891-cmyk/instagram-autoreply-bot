const base = process.env.BASE_URL || "http://127.0.0.1:3000";
const password = process.env.ADMIN_PASSWORD;
const verifyToken = process.env.META_WEBHOOK_VERIFY_TOKEN;

if (!password || !verifyToken) {
  console.error("ADMIN_PASSWORD and META_WEBHOOK_VERIFY_TOKEN are required");
  process.exit(1);
}

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

async function json(path, init) {
  const response = await fetch(`${base}${path}`, init);
  const text = await response.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = text;
  }
  return { response, data, text };
}

const health = await json("/api/health");
assert(health.response.ok && health.data.ok === true, "health failed");
assert(health.data.mode === "simulator", "expected simulator mode without Instagram token");

const challenge = "1158201444";
const verify = await fetch(
  `${base}/api/webhook?hub.mode=subscribe&hub.verify_token=${encodeURIComponent(verifyToken)}&hub.challenge=${challenge}`,
);
const verifyText = await verify.text();
assert(verify.status === 200 && verifyText === challenge, `webhook verify failed: ${verify.status} ${verifyText}`);

const badVerify = await fetch(
  `${base}/api/webhook?hub.mode=subscribe&hub.verify_token=wrong&hub.challenge=${challenge}`,
);
assert(badVerify.status === 403, "wrong verify token should be 403");

const denied = await json("/api/admin/rules");
assert(denied.response.status === 401, "admin API must require login");

const login = await fetch(`${base}/api/auth/login`, {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ password }),
});
assert(login.ok, "login failed");
const cookie = login.headers.get("set-cookie");
assert(cookie && cookie.includes("ig_admin_session"), "session cookie missing");
const auth = { Cookie: cookie.split(";")[0], "Content-Type": "application/json" };

const rules = await json("/api/admin/rules", { headers: auth });
assert(rules.response.ok && rules.data.rules.length >= 3, "seed rules missing");

const created = await json("/api/admin/rules", {
  method: "POST",
  headers: auth,
  body: JSON.stringify({
    name: "Проверка CRUD",
    source: "direct",
    triggerType: "keywords",
    matchMode: "contains",
    keywords: ["проверка-crud"],
    replyText: "Ответ проверки",
    replyLink: "",
    publicCommentReply: "",
    cooldownHours: 1,
    active: true,
  }),
});
assert(created.response.status === 201, `create rule failed: ${created.text}`);
const ruleId = created.data.rule.id;

const patched = await json(`/api/admin/rules/${ruleId}`, {
  method: "PATCH",
  headers: auth,
  body: JSON.stringify({ active: false, name: "Проверка CRUD обновлена" }),
});
assert(patched.response.ok && patched.data.rule.active === false, "toggle/update failed");

const moved = await json(`/api/admin/rules/${ruleId}`, {
  method: "PATCH",
  headers: auth,
  body: JSON.stringify({ move: "up" }),
});
assert(moved.response.ok, "reorder failed");

const simulated = await json("/api/admin/simulate", {
  method: "POST",
  headers: auth,
  body: JSON.stringify({ source: "direct", text: "Нужен гайд по Пхукету", senderName: "Мария" }),
});
assert(simulated.response.ok && simulated.data.matchedRule, "simulator did not match Phuket rule");
assert(simulated.data.status === "test", "simulator should log a test");
assert(
  simulated.data.matchedRule.keywords.join(",") === "пхукет,отдых,зимовка,гайд,хочу",
  "phuket keywords were not updated",
);
assert(simulated.data.matchedRule.typoTolerant === true, "typo tolerance should be on");
assert(simulated.data.matchedRule.source === "all", "phuket rule should cover every source");

for (const sample of ["ПХУКЕТ", "на Пхукете", "пухкет", "хочется", "зимофка", "ГАЙД"]) {
  const typo = await json("/api/admin/simulate", {
    method: "POST",
    headers: auth,
    body: JSON.stringify({ source: "stories", text: sample, senderName: "Мария" }),
  });
  assert(typo.response.ok && typo.data.matchedRule?.id === "seed-phuket-guide", `typo missed: ${sample}`);
}

const guideReply = simulated.data.replyText;
assert(typeof guideReply === "string" && guideReply.includes("https://t.me/Phuketpodcluch_bot"), "guide link missing");
assert(Buffer.byteLength(guideReply, "utf8") <= 1000, "guide reply exceeds the Direct byte limit");

const unrelated = await json("/api/admin/simulate", {
  method: "POST",
  headers: auth,
  body: JSON.stringify({ source: "direct", text: "привет, какая погода", senderName: "Мария" }),
});
assert(unrelated.response.ok && unrelated.data.matchedRule?.id === "seed-direct-fallback", "direct fallback missed");
assert(unrelated.data.replyText === guideReply, "direct fallback reply differs");

for (const sample of ["пухкет", "хочется", "просто вопрос про визы"]) {
  const direct = await json("/api/admin/simulate", {
    method: "POST",
    headers: auth,
    body: JSON.stringify({ source: "direct", text: sample, senderName: "Мария" }),
  });
  assert(direct.response.ok && direct.data.replyText === guideReply, `direct reply differs: ${sample}`);
}

const phrases = [
  "Загляни в Директ, информацию скинула 💌",
  "Информация в директе 🌴",
  "Отправила в Direct ✨",
  "Ловите в директе 😉",
];

const reel = await json("/api/admin/simulate", {
  method: "POST",
  headers: auth,
  body: JSON.stringify({ source: "reels", text: "хочу ссылку", senderName: "Мария", kind: "comment" }),
});
assert(reel.response.ok && reel.data.replyText === guideReply, "reels comment reply differs");
assert(phrases.includes(reel.data.publicCommentReply), "reels comment public reply is not one of the phrases");

const story = await json("/api/admin/simulate", {
  method: "POST",
  headers: auth,
  body: JSON.stringify({ source: "stories", text: "очень красиво", senderName: "Мария" }),
});
assert(story.response.ok && typeof story.data.replyText === "string", "story reply missing");
assert(
  phrases.some((phrase) => story.data.replyText.startsWith(`${phrase}\n\n`)),
  "story reply does not open with one of the phrases",
);
assert(story.data.replyText.includes("https://t.me/Phuketpodcluch_bot"), "story reply lost the guide link");
assert(Buffer.byteLength(story.data.replyText, "utf8") <= 1000, "story reply exceeds the Direct byte limit");

const reelMessage = await json("/api/admin/simulate", {
  method: "POST",
  headers: auth,
  body: JSON.stringify({ source: "reels", text: "просто ролик", senderName: "Мария", kind: "reel_share" }),
});
assert(reelMessage.response.ok && typeof reelMessage.data.replyText === "string", "reel message reply missing");
assert(
  phrases.some((phrase) => reelMessage.data.replyText.startsWith(`${phrase}\n\n`)),
  "reel message does not open with one of the phrases",
);
assert(reelMessage.data.replyText.includes("https://t.me/Phuketpodcluch_bot"), "reel message lost the guide link");

async function postWebhook(payload) {
  const response = await fetch(`${base}/api/webhook`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  const data = await response.json();
  assert(response.ok, `webhook post failed: ${JSON.stringify(data)}`);
  return data;
}

const stamp = Date.now();
await postWebhook({
  object: "instagram",
  entry: [
    {
      id: "IG_ACCOUNT",
      time: stamp,
      messaging: [
        {
          sender: { id: "USER_DIRECT" },
          recipient: { id: "IG_ACCOUNT" },
          timestamp: stamp,
          message: { mid: `mid-direct-${stamp}`, text: "Подскажите гайд" },
        },
      ],
    },
  ],
});

await postWebhook({
  object: "instagram",
  entry: [
    {
      id: "IG_ACCOUNT",
      time: stamp,
      messaging: [
        {
          sender: { id: "USER_STORY" },
          recipient: { id: "IG_ACCOUNT" },
          timestamp: stamp,
          message: {
            mid: `mid-story-${stamp}`,
            text: "Очень красиво!",
            reply_to: { story: { id: "STORY1", url: "https://example.com/story" } },
          },
        },
      ],
    },
  ],
});

await postWebhook({
  object: "instagram",
  entry: [
    {
      id: "IG_ACCOUNT",
      time: stamp,
      changes: [
        {
          field: "comments",
          value: {
            id: `comment-${stamp}`,
            text: "Хочу ссылку",
            from: { id: "USER_REEL", username: "reel_fan" },
            media: { id: "MEDIA1", media_product_type: "REELS" },
          },
        },
      ],
    },
  ],
});

await postWebhook({
  object: "instagram",
  entry: [
    {
      id: "IG_ACCOUNT",
      time: stamp,
      messaging: [
        {
          sender: { id: "IG_ACCOUNT" },
          recipient: { id: "USER_DIRECT" },
          timestamp: stamp,
          message: { mid: `mid-echo-${stamp}`, text: "эхо", is_echo: true },
        },
      ],
    },
  ],
});

const logs = await json("/api/admin/logs?source=all&status=all", { headers: auth });
assert(logs.response.ok, "logs failed");
const texts = logs.data.logs.map((item) => item.incomingText);
assert(texts.includes("Подскажите гайд"), "direct webhook was not logged");
assert(texts.includes("Очень красиво!"), "story reply was not logged");
assert(texts.includes("Хочу ссылку"), "reel comment was not logged");
assert(!texts.includes("эхо"), "echo message should be ignored");

const deleted = await json(`/api/admin/rules/${ruleId}`, { method: "DELETE", headers: auth });
assert(deleted.response.ok, "delete rule failed");

console.log("verify ok");
console.log(
  JSON.stringify(
    {
      health: health.data,
      seedRules: rules.data.rules.map((rule) => rule.name),
      simulatorRule: simulated.data.matchedRule.name,
      logCount: logs.data.logs.length,
    },
    null,
    2,
  ),
);
