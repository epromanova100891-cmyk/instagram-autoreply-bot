"use client";

import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import type {
  ClientPlan,
  EventSource,
  LogEntry,
  LogStatus,
  MatchMode,
  Rule,
  SourceFilter,
  TriggerType,
} from "@/lib/types";
import { DM_BYTE_LIMIT } from "@/lib/types";

type Tab = "rules" | "simulator" | "logs" | "setup";

type ClientStatusPayload = {
  name: string;
  slug: string;
  plan: ClientPlan;
  expiresAt: string | null;
  botEnabled: boolean;
  mode: "live" | "simulator";
  instagramTokenConfigured: boolean;
  webhookUrl: string;
  verifyToken: string;
  rulesCount: number;
};

type RuleForm = {
  name: string;
  source: SourceFilter;
  triggerType: TriggerType;
  matchMode: MatchMode;
  keywords: string;
  typoTolerant: boolean;
  replyText: string;
  replyLink: string;
  replyVariants: string;
  publicCommentReply: string;
  cooldownHours: number;
  active: boolean;
};

const emptyForm: RuleForm = {
  name: "",
  source: "all",
  triggerType: "keywords",
  matchMode: "contains",
  keywords: "",
  typoTolerant: true,
  replyText: "",
  replyLink: "",
  replyVariants: "",
  publicCommentReply: "",
  cooldownHours: 12,
  active: true,
};

const SOURCE_LABEL: Record<SourceFilter, string> = {
  all: "Все источники",
  direct: "Direct",
  reels: "Reels",
  stories: "Истории",
};

const STATUS_LABEL: Record<LogStatus, string> = {
  sent: "Отправлено",
  test: "Тест",
  error: "Ошибка",
  no_match: "Нет совпадения",
  skipped: "Пропущено",
};

function utf8Bytes(value: string): number {
  return new TextEncoder().encode(value).length;
}

function composedReply(form: RuleForm): string {
  const text = form.replyText.trim();
  const link = form.replyLink.trim();
  return link ? (text ? `${text}\n${link}` : link) : text;
}

function formFromRule(rule: Rule): RuleForm {
  return {
    name: rule.name,
    source: rule.source,
    triggerType: rule.triggerType,
    matchMode: rule.matchMode,
    keywords: rule.keywords.join(", "),
    typoTolerant: rule.typoTolerant !== false,
    replyText: rule.replyText,
    replyLink: rule.replyLink,
    replyVariants: rule.replyVariants || "",
    publicCommentReply: rule.publicCommentReply,
    cooldownHours: rule.cooldownHours,
    active: rule.active,
  };
}

function formatTime(value: string): string {
  try {
    return new Intl.DateTimeFormat("ru-RU", {
      dateStyle: "short",
      timeStyle: "short",
    }).format(new Date(value));
  } catch {
    return value;
  }
}

export function ClientDashboard({ slug, initialName }: { slug: string; initialName: string }) {
  const apiBase = `/api/client/${encodeURIComponent(slug)}`;
  const [tab, setTab] = useState<Tab>("rules");
  const [status, setStatus] = useState<ClientStatusPayload | null>(null);
  const [rules, setRules] = useState<Rule[]>([]);
  const [logs, setLogs] = useState<LogEntry[]>([]);
  const [logSource, setLogSource] = useState<"all" | EventSource>("all");
  const [logStatus, setLogStatus] = useState<"all" | LogStatus>("all");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<RuleForm>(emptyForm);
  const [showForm, setShowForm] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [copied, setCopied] = useState("");
  const [tokenInput, setTokenInput] = useState("");
  const [simSource, setSimSource] = useState<EventSource>("reels");
  const [simText, setSimText] = useState("Хочу гайд");
  const [simSender, setSimSender] = useState("Подписчик");
  const [simResult, setSimResult] = useState<{
    matchedRule: Rule | null;
    replyText: string | null;
    publicCommentReply: string | null;
    detail: string | null;
  } | null>(null);

  const clientApi = useCallback(
    async <T,>(path: string, init?: RequestInit): Promise<T> => {
      const response = await fetch(`${apiBase}${path}`, {
        ...init,
        headers: {
          "Content-Type": "application/json",
          ...(init?.headers || {}),
        },
      });
      if (response.status === 401) {
        window.location.href = `/c/${encodeURIComponent(slug)}/login`;
        throw new Error("Нужно войти");
      }
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || "Ошибка запроса");
      return data as T;
    },
    [apiBase, slug],
  );

  const loadStatus = useCallback(async () => {
    const data = await clientApi<ClientStatusPayload>("/status");
    setStatus(data);
  }, [clientApi]);

  const loadRules = useCallback(async () => {
    const data = await clientApi<{ rules: Rule[] }>("/rules");
    setRules(data.rules);
  }, [clientApi]);

  const loadLogs = useCallback(async () => {
    const params = new URLSearchParams({ source: logSource, status: logStatus });
    const data = await clientApi<{ logs: LogEntry[] }>(`/logs?${params}`);
    setLogs(data.logs);
  }, [clientApi, logSource, logStatus]);

  useEffect(() => {
    Promise.all([loadStatus(), loadRules()]).catch((err: Error) => setError(err.message));
  }, [loadStatus, loadRules]);

  useEffect(() => {
    if (tab === "logs") loadLogs().catch((err: Error) => setError(err.message));
  }, [tab, loadLogs]);

  const originWebhook = useMemo(() => {
    if (typeof window === "undefined") return status?.webhookUrl || `/api/webhook/${slug}`;
    return `${window.location.origin}/api/webhook/${slug}`;
  }, [status, slug]);

  const replyBytes = utf8Bytes(composedReply(form));

  async function toggleBot() {
    if (!status) return;
    const data = await clientApi<{ botEnabled: boolean }>("/settings", {
      method: "POST",
      body: JSON.stringify({ botEnabled: !status.botEnabled }),
    });
    setStatus({ ...status, botEnabled: data.botEnabled });
  }

  async function saveToken(event: FormEvent) {
    event.preventDefault();
    setError("");
    setNotice("");
    try {
      await clientApi("/settings", {
        method: "POST",
        body: JSON.stringify({ instagramAccessToken: tokenInput.trim() }),
      });
      setTokenInput("");
      setNotice("Токен Instagram сохранён");
      await loadStatus();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Не удалось сохранить токен");
    }
  }

  async function logout() {
    await fetch(`${apiBase}/auth/logout`, { method: "POST" });
    window.location.href = `/c/${encodeURIComponent(slug)}/login`;
  }

  async function saveRule(event: FormEvent) {
    event.preventDefault();
    setError("");
    const payload = {
      name: form.name,
      source: form.source,
      triggerType: form.triggerType,
      matchMode: form.matchMode,
      keywords: form.keywords
        .split(/[,;\n]/)
        .map((item) => item.trim())
        .filter(Boolean),
      typoTolerant: form.typoTolerant,
      replyText: form.replyText,
      replyLink: form.replyLink,
      replyVariants: form.replyVariants,
      publicCommentReply: form.publicCommentReply,
      cooldownHours: Number(form.cooldownHours) || 0,
      active: form.active,
    };
    try {
      if (editingId) {
        await clientApi(`/rules/${editingId}`, { method: "PATCH", body: JSON.stringify(payload) });
        setNotice("Правило сохранено");
      } else {
        await clientApi("/rules", { method: "POST", body: JSON.stringify(payload) });
        setNotice("Правило создано");
      }
      setShowForm(false);
      await loadRules();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Не удалось сохранить правило");
    }
  }

  async function toggleRule(rule: Rule) {
    await clientApi(`/rules/${rule.id}`, {
      method: "PATCH",
      body: JSON.stringify({ active: !rule.active }),
    });
    await loadRules();
  }

  async function moveRule(rule: Rule, direction: "up" | "down") {
    await clientApi(`/rules/${rule.id}`, {
      method: "PATCH",
      body: JSON.stringify({ move: direction }),
    });
    await loadRules();
  }

  async function removeRule(rule: Rule) {
    if (!window.confirm(`Удалить правило «${rule.name}»?`)) return;
    await clientApi(`/rules/${rule.id}`, { method: "DELETE" });
    await loadRules();
  }

  async function runSimulator(event: FormEvent) {
    event.preventDefault();
    setError("");
    try {
      const data = await clientApi<{
        matchedRule: Rule | null;
        replyText: string | null;
        publicCommentReply: string | null;
        detail: string | null;
      }>("/simulate", {
        method: "POST",
        body: JSON.stringify({
          source: simSource,
          text: simText,
          senderName: simSender,
          kind: simSource === "reels" ? "comment" : undefined,
        }),
      });
      setSimResult(data);
      setNotice("Проверка записана в журнал как тест");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Симулятор не ответил");
    }
  }

  async function copyValue(label: string, value: string) {
    await navigator.clipboard.writeText(value);
    setCopied(label);
    window.setTimeout(() => setCopied(""), 1600);
  }

  return (
    <div className="app-shell">
      <header className="topbar">
        <div>
          <p className="eyebrow">FastDirect · Личный кабинет</p>
          <h1>{status?.name || initialName}</h1>
        </div>
        <div className="top-actions">
          <button
            className={`switch ${status?.botEnabled ? "on" : ""}`}
            onClick={toggleBot}
            type="button"
          >
            <span />
            {status?.botEnabled ? "Бот включён" : "Бот выключен"}
          </button>
          <button className="ghost" type="button" onClick={logout}>
            Выйти
          </button>
        </div>
      </header>

      <section className={`banner ${status?.mode === "live" ? "ok" : "warn"}`}>
        {status?.mode === "live"
          ? "Instagram подключён: ответы уходят через официальный Messaging API."
          : "Токен Instagram ещё не задан (режим симулятора). Перейдите во вкладку «Подключение», чтобы вставить токен Meta за 5 минут."}
      </section>

      {notice ? <p className="notice">{notice}</p> : null}
      {error ? <p className="error-text">{error}</p> : null}

      <nav className="tabs" aria-label="Разделы кабинета">
        {(
          [
            ["rules", "Правила"],
            ["simulator", "Симулятор"],
            ["logs", "Журнал"],
            ["setup", "Подключение"],
          ] as Array<[Tab, string]>
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            className={tab === id ? "active" : ""}
            onClick={() => {
              setTab(id);
              setNotice("");
              setError("");
            }}
          >
            {label}
          </button>
        ))}
      </nav>

      {tab === "rules" ? (
        <section className="panel">
          <div className="panel-head">
            <div>
              <h2>Ваши правила автоответов</h2>
              <p>Настройте кодовые слова для Reels, Direct и Stories. Регистр не важен, опечатки распознаются автоматически.</p>
            </div>
            <button
              className="primary"
              type="button"
              onClick={() => {
                setEditingId(null);
                setForm(emptyForm);
                setShowForm(true);
                setError("");
              }}
            >
              Новое правило
            </button>
          </div>

          {showForm ? (
            <form className="rule-form" onSubmit={saveRule} style={{ marginBottom: 20 }}>
              <label>
                Название
                <input
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  placeholder="Например: Гайд под Reels"
                  required
                />
              </label>
              <div className="grid-2">
                <label>
                  Источник
                  <select
                    value={form.source}
                    onChange={(e) => setForm({ ...form, source: e.target.value as SourceFilter })}
                  >
                    <option value="all">Все источники</option>
                    <option value="reels">Reels</option>
                    <option value="direct">Direct</option>
                    <option value="stories">Истории</option>
                  </select>
                </label>
                <label>
                  Тип срабатывания
                  <select
                    value={form.triggerType}
                    onChange={(e) => setForm({ ...form, triggerType: e.target.value as TriggerType })}
                  >
                    <option value="keywords">По кодовым словам</option>
                    <option value="fallback">По умолчанию (на всё остальное)</option>
                  </select>
                </label>
              </div>
              {form.triggerType === "keywords" ? (
                <label>
                  Кодовые слова (через запятую)
                  <input
                    value={form.keywords}
                    onChange={(e) => setForm({ ...form, keywords: e.target.value })}
                    placeholder="гайд, хочу, ссылка, цена"
                    required
                  />
                </label>
              ) : null}
              <label>
                Текст ответа в Direct
                <textarea
                  rows={4}
                  value={form.replyText}
                  onChange={(e) => setForm({ ...form, replyText: e.target.value })}
                  placeholder="Привет! Ловите ссылку на материал 👇"
                  required
                />
              </label>
              <p className={`counter ${replyBytes > DM_BYTE_LIMIT ? "over" : ""}`}>
                Размер сообщения: {replyBytes} / {DM_BYTE_LIMIT} байт
              </p>
              <div className="grid-2">
                <label>
                  Ссылка (необязательно)
                  <input
                    value={form.replyLink}
                    onChange={(e) => setForm({ ...form, replyLink: e.target.value })}
                    placeholder="https://t.me/..."
                  />
                </label>
                <label>
                  Антиспам-пауза (часов на одного человека)
                  <input
                    type="number"
                    min={0}
                    max={720}
                    value={form.cooldownHours}
                    onChange={(e) => setForm({ ...form, cooldownHours: Number(e.target.value) })}
                  />
                </label>
              </div>
              <label>
                Публичный ответ под комментарием Reels (необязательно)
                <input
                  value={form.publicCommentReply}
                  onChange={(e) => setForm({ ...form, publicCommentReply: e.target.value })}
                  placeholder="Загляни в Директ, уже отправили ссылку ✨"
                />
              </label>
              <label className="check">
                <input
                  type="checkbox"
                  checked={form.typoTolerant}
                  onChange={(e) => setForm({ ...form, typoTolerant: e.target.checked })}
                />
                Прощать опечатки и словоформы
              </label>
              <div className="row">
                <button className="primary" type="submit">
                  {editingId ? "Сохранить правило" : "Создать правило"}
                </button>
                <button className="ghost" type="button" onClick={() => setShowForm(false)}>
                  Отмена
                </button>
              </div>
            </form>
          ) : null}

          {rules.length === 0 ? (
            <p className="meta">
              Пока нет ни одного правила. Нажмите «Новое правило», чтобы настроить первый автоответ.
            </p>
          ) : (
            <div className="rule-list">
              {rules.map((rule, index) => (
                <article key={rule.id} className={`rule-card ${rule.active ? "" : "paused"}`}>
                  <div className="rule-top">
                    <div>
                      <h3>{rule.name}</h3>
                      <p className="meta" style={{ margin: "4px 0 0" }}>
                        {SOURCE_LABEL[rule.source]} ·{" "}
                        {rule.triggerType === "fallback"
                          ? "По умолчанию"
                          : `Слова: ${rule.keywords.join(", ")}`}
                        {rule.cooldownHours > 0 ? ` · пауза ${rule.cooldownHours} ч` : ""}
                      </p>
                    </div>
                    <span className={`pill ${rule.active ? "on" : ""}`}>
                      {rule.active ? "Активно" : "Выкл"}
                    </span>
                  </div>
                  <p className="reply-text" style={{ margin: "10px 0" }}>
                    {rule.replyText}
                    {rule.replyLink ? `\n${rule.replyLink}` : ""}
                  </p>
                  <div className="row wrap">
                    <button
                      className="ghost"
                      type="button"
                      onClick={() => {
                        setEditingId(rule.id);
                        setForm(formFromRule(rule));
                        setShowForm(true);
                      }}
                    >
                      Изменить
                    </button>
                    <button className="ghost" type="button" onClick={() => toggleRule(rule)}>
                      {rule.active ? "Выключить" : "Включить"}
                    </button>
                    <button
                      className="ghost"
                      type="button"
                      disabled={index === 0}
                      onClick={() => moveRule(rule, "up")}
                    >
                      ↑
                    </button>
                    <button
                      className="ghost"
                      type="button"
                      disabled={index === rules.length - 1}
                      onClick={() => moveRule(rule, "down")}
                    >
                      ↓
                    </button>
                    <button className="danger" type="button" onClick={() => removeRule(rule)}>
                      Удалить
                    </button>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>
      ) : null}

      {tab === "simulator" ? (
        <section className="panel">
          <h2>Симулятор проверки</h2>
          <p>Проверьте, какое правило сработает на комментарий или сообщение, без отправки в Instagram.</p>
          <form className="stack" onSubmit={runSimulator}>
            <div className="grid-2">
              <label>
                Источник
                <select
                  value={simSource}
                  onChange={(e) => setSimSource(e.target.value as EventSource)}
                >
                  <option value="reels">Комментарий под Reels</option>
                  <option value="direct">Сообщение в Direct</option>
                  <option value="stories">Ответ на Stories</option>
                </select>
              </label>
              <label>
                Имя отправителя
                <input value={simSender} onChange={(e) => setSimSender(e.target.value)} />
              </label>
            </div>
            <label>
              Текст сообщения или комментария
              <input value={simText} onChange={(e) => setSimText(e.target.value)} required />
            </label>
            <button className="primary" type="submit">
              Проверить
            </button>
          </form>
          {simResult ? (
            <div className="result-card" style={{ marginTop: 16 }}>
              <p className="meta">{simResult.detail}</p>
              {simResult.matchedRule ? (
                <p>
                  <strong>Сработало правило:</strong> {simResult.matchedRule.name}
                </p>
              ) : null}
              {simResult.replyText ? (
                <p className="reply-text">
                  <strong>Ответ в Direct:</strong>
                  <br />
                  {simResult.replyText}
                </p>
              ) : null}
              {simResult.publicCommentReply ? (
                <p className="reply-text">
                  <strong>Под комментарием:</strong> {simResult.publicCommentReply}
                </p>
              ) : null}
            </div>
          ) : null}
        </section>
      ) : null}

      {tab === "logs" ? (
        <section className="panel">
          <div className="panel-head">
            <div>
              <h2>Журнал событий</h2>
              <p>Последние входящие комментарии, сообщения и результаты отправки.</p>
            </div>
            <button className="ghost" type="button" onClick={() => loadLogs()}>
              Обновить
            </button>
          </div>
          <div className="grid-2" style={{ marginBottom: 14 }}>
            <label>
              Источник
              <select
                value={logSource}
                onChange={(e) => setLogSource(e.target.value as "all" | EventSource)}
              >
                <option value="all">Все</option>
                <option value="reels">Reels</option>
                <option value="direct">Direct</option>
                <option value="stories">Истории</option>
              </select>
            </label>
            <label>
              Статус
              <select
                value={logStatus}
                onChange={(e) => setLogStatus(e.target.value as "all" | LogStatus)}
              >
                <option value="all">Все</option>
                <option value="sent">Отправлено</option>
                <option value="test">Тест</option>
                <option value="error">Ошибка</option>
                <option value="skipped">Пропущено</option>
                <option value="no_match">Нет совпадения</option>
              </select>
            </label>
          </div>
          {logs.length === 0 ? (
            <p className="meta">Записей пока нет.</p>
          ) : (
            <div className="log-list">
              {logs.map((entry) => (
                <article key={entry.id} className="log-card">
                  <div className="rule-top">
                    <strong>
                      {entry.senderName} ({SOURCE_LABEL[entry.source]})
                    </strong>
                    <span className={`pill status-${entry.status}`}>{STATUS_LABEL[entry.status]}</span>
                  </div>
                  <p className="meta" style={{ margin: "4px 0" }}>
                    {formatTime(entry.createdAt)}
                    {entry.matchedRuleName ? ` · ${entry.matchedRuleName}` : ""}
                  </p>
                  <p style={{ margin: "6px 0" }}>«{entry.incomingText}»</p>
                  {entry.detail ? <p className="meta">{entry.detail}</p> : null}
                </article>
              ))}
            </div>
          )}
        </section>
      ) : null}

      {tab === "setup" ? (
        <section className="panel setup">
          <h2>Подключение Instagram за 5 минут</h2>
          <p>
            Скопируйте ваш персональный Webhook URL и Verify Token в настройки приложения Meta, а
            затем вставьте ваш токен доступа ниже.
          </p>

          <div className="copy-box">
            <div>
              <strong>Ваш Webhook Callback URL</strong>
              <div>
                <code>{originWebhook}</code>
              </div>
            </div>
            <button
              className="ghost"
              type="button"
              onClick={() => copyValue("webhook", originWebhook)}
            >
              {copied === "webhook" ? "Скопировано" : "Копировать"}
            </button>
          </div>

          <div className="copy-box">
            <div>
              <strong>Ваш Verify Token</strong>
              <div>
                <code>{status?.verifyToken || "…"}</code>
              </div>
            </div>
            <button
              className="ghost"
              type="button"
              onClick={() => status?.verifyToken && copyValue("verify", status.verifyToken)}
            >
              {copied === "verify" ? "Скопировано" : "Копировать"}
            </button>
          </div>

          <form className="stack" onSubmit={saveToken}>
            <label>
              Токен доступа Instagram / Meta ({status?.instagramTokenConfigured ? "уже задан — можно обновить" : "ещё не задан"})
              <input
                type="password"
                value={tokenInput}
                onChange={(e) => setTokenInput(e.target.value)}
                placeholder="Вставьте токен (IGAA... или EAA...)"
                required
              />
            </label>
            <button className="primary" type="submit">
              Сохранить токен
            </button>
          </form>

          <ol className="steps">
            <li>Переведите аккаунт Instagram в профессиональный (Бизнес или Автор).</li>
            <li>В Meta for Developers откройте своё приложение → Instagram API → Generate Access Token и вставьте токен в поле выше.</li>
            <li>В разделе Webhooks укажите ваш Callback URL и Verify Token выше и нажмите Verify and Save.</li>
            <li>Подпишитесь на поля <code>comments</code> и <code>messages</code>.</li>
            <li>Создайте первое правило во вкладке «Правила» и проверьте работу в симуляторе или под реальным Reels!</li>
          </ol>

          <p className="meta">
            Нужна помощь с подключением? Напишите в поддержку:{" "}
            <a href="https://t.me/fastdirekt" target="_blank" rel="noopener noreferrer">
              @fastdirekt
            </a>
          </p>
        </section>
      ) : null}
    </div>
  );
}
