"use client";

import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import type { EventSource, LogEntry, LogStatus, MatchMode, Rule, SourceFilter, TriggerType } from "@/lib/types";
import { DM_BYTE_LIMIT } from "@/lib/types";
import { ClientsManager } from "./ClientsManager";

type Tab = "rules" | "simulator" | "logs" | "setup" | "clients";

type StatusPayload = {
  botEnabled: boolean;
  mode: "live" | "simulator";
  instagramTokenConfigured: boolean;
  verifyTokenConfigured: boolean;
  appSecretConfigured: boolean;
  webhookUrl: string;
  verifyToken: string | null;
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

async function api<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...(init?.headers || {}),
    },
  });
  if (response.status === 401) {
    window.location.href = "/login";
    throw new Error("Нужно войти");
  }
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || "Ошибка запроса");
  return data as T;
}

export function Dashboard() {
  const [tab, setTab] = useState<Tab>("rules");
  const [status, setStatus] = useState<StatusPayload | null>(null);
  const [rules, setRules] = useState<Rule[]>([]);
  const [logs, setLogs] = useState<LogEntry[]>([]);
  const [logSource, setLogSource] = useState<"all" | EventSource>("all");
  const [logStatus, setLogStatus] = useState<"all" | LogStatus>("all");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<RuleForm>(emptyForm);
  const [showForm, setShowForm] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [simSource, setSimSource] = useState<EventSource>("direct");
  const [simReelKind, setSimReelKind] = useState<"comment" | "reel_share">("comment");
  const [simText, setSimText] = useState("Пришлите гайд по Пхукету");
  const [simSender, setSimSender] = useState("Анна");
  const [simResult, setSimResult] = useState<{
    matchedRule: Rule | null;
    replyText: string | null;
    publicCommentReply: string | null;
    detail: string | null;
  } | null>(null);
  const [copied, setCopied] = useState("");

  const replyBytes = utf8Bytes(composedReply(form));
  const openingBytes = useMemo(() => {
    const body = composedReply(form);
    const openings = form.replyVariants
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean);
    if (!body || openings.length === 0) return null;
    return Math.max(...openings.map((opening) => utf8Bytes(`${opening}\n\n${body}`)));
  }, [form]);

  const loadStatus = useCallback(async () => {
    const data = await api<StatusPayload>("/api/admin/status");
    setStatus(data);
  }, []);

  const loadRules = useCallback(async () => {
    const data = await api<{ rules: Rule[] }>("/api/admin/rules");
    setRules(data.rules);
  }, []);

  const loadLogs = useCallback(async () => {
    const params = new URLSearchParams({ source: logSource, status: logStatus });
    const data = await api<{ logs: LogEntry[] }>(`/api/admin/logs?${params}`);
    setLogs(data.logs);
  }, [logSource, logStatus]);

  useEffect(() => {
    Promise.all([loadStatus(), loadRules()]).catch((err: Error) => setError(err.message));
  }, [loadStatus, loadRules]);

  useEffect(() => {
    if (tab === "logs") loadLogs().catch((err: Error) => setError(err.message));
  }, [tab, loadLogs]);

  const originWebhook = useMemo(() => {
    if (typeof window === "undefined") return status?.webhookUrl || "/api/webhook";
    return `${window.location.origin}/api/webhook`;
  }, [status]);

  async function toggleBot() {
    if (!status) return;
    const data = await api<{ botEnabled: boolean }>("/api/admin/settings", {
      method: "POST",
      body: JSON.stringify({ botEnabled: !status.botEnabled }),
    });
    setStatus({ ...status, botEnabled: data.botEnabled });
  }

  async function logout() {
    await fetch("/api/auth/logout", { method: "POST" });
    window.location.href = "/login";
  }

  function startCreate() {
    setEditingId(null);
    setForm(emptyForm);
    setShowForm(true);
    setError("");
  }

  function startEdit(rule: Rule) {
    setEditingId(rule.id);
    setForm(formFromRule(rule));
    setShowForm(true);
    setError("");
  }

  async function saveRule(event: FormEvent) {
    event.preventDefault();
    setError("");
    const payload = {
      name: form.name,
      source: form.source,
      triggerType: form.triggerType,
      matchMode: form.matchMode,
      keywords: form.keywords.split(/[,;\n]/).map((item) => item.trim()).filter(Boolean),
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
        await api(`/api/admin/rules/${editingId}`, { method: "PATCH", body: JSON.stringify(payload) });
        setNotice("Правило сохранено");
      } else {
        await api("/api/admin/rules", { method: "POST", body: JSON.stringify(payload) });
        setNotice("Правило создано");
      }
      setShowForm(false);
      await loadRules();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Не удалось сохранить правило");
    }
  }

  async function toggleRule(rule: Rule) {
    await api(`/api/admin/rules/${rule.id}`, {
      method: "PATCH",
      body: JSON.stringify({ active: !rule.active }),
    });
    await loadRules();
  }

  async function move(rule: Rule, direction: "up" | "down") {
    await api(`/api/admin/rules/${rule.id}`, {
      method: "PATCH",
      body: JSON.stringify({ move: direction }),
    });
    await loadRules();
  }

  async function removeRule(rule: Rule) {
    if (!window.confirm(`Удалить правило «${rule.name}»?`)) return;
    await api(`/api/admin/rules/${rule.id}`, { method: "DELETE" });
    await loadRules();
  }

  async function runSimulator(event: FormEvent) {
    event.preventDefault();
    setError("");
    try {
      const data = await api<{
        matchedRule: Rule | null;
        replyText: string | null;
        publicCommentReply: string | null;
        detail: string | null;
      }>("/api/admin/simulate", {
        method: "POST",
        body: JSON.stringify({
          source: simSource,
          text: simText,
          senderName: simSender,
          kind: simSource === "reels" ? simReelKind : undefined,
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
          <p className="eyebrow">Официальный API Meta</p>
          <h1>Автоответчик Instagram</h1>
        </div>
        <div className="top-actions">
          <button className={`switch ${status?.botEnabled ? "on" : ""}`} onClick={toggleBot} type="button">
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
          : "Сейчас режим симулятора: INSTAGRAM_ACCESS_TOKEN ещё не задан. Правила, проверка и журнал работают, живые ответы в Instagram не отправляются."}
        {status && !status.verifyTokenConfigured
          ? " Токен проверки вебхука META_WEBHOOK_VERIFY_TOKEN тоже ещё не задан."
          : ""}
      </section>

      {notice ? <p className="notice">{notice}</p> : null}
      {error ? <p className="error-text">{error}</p> : null}

      <nav className="tabs tabs-5" aria-label="Разделы">
        {(
          [
            ["rules", "Правила"],
            ["simulator", "Симулятор"],
            ["logs", "Журнал"],
            ["setup", "Подключение Meta"],
            ["clients", "Клиенты"],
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
              <h2>Правила автоответов</h2>
              <p>Сначала проверяются правила выше по списку. Ответ по умолчанию срабатывает, если ключевые слова не подошли.</p>
            </div>
            <button className="primary" type="button" onClick={startCreate}>
              Новое правило
            </button>
          </div>

          {showForm ? (
            <form className="rule-form" onSubmit={saveRule}>
              <label>
                Название
                <input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required />
              </label>
              <div className="grid-2">
                <label>
                  Источник
                  <select value={form.source} onChange={(e) => setForm({ ...form, source: e.target.value as SourceFilter })}>
                    <option value="all">Все источники</option>
                    <option value="direct">Direct</option>
                    <option value="reels">Reels (комментарии и репосты)</option>
                    <option value="stories">Истории (ответы, реакции, упоминания)</option>
                  </select>
                </label>
                <label>
                  Срабатывание
                  <select
                    value={form.triggerType}
                    onChange={(e) => setForm({ ...form, triggerType: e.target.value as TriggerType })}
                  >
                    <option value="keywords">Ключевые слова</option>
                    <option value="fallback">Ответ по умолчанию</option>
                  </select>
                </label>
              </div>
              {form.triggerType === "keywords" ? (
                <div className="grid-2">
                  <label>
                    Ключевые слова через запятую
                    <input
                      value={form.keywords}
                      onChange={(e) => setForm({ ...form, keywords: e.target.value })}
                      placeholder="пхукет, отдых, зимовка, гайд, хочу"
                    />
                  </label>
                  <label>
                    Совпадение
                    <select
                      value={form.matchMode}
                      onChange={(e) => setForm({ ...form, matchMode: e.target.value as MatchMode })}
                    >
                      <option value="contains">Содержит</option>
                      <option value="exact">Точное совпадение</option>
                    </select>
                  </label>
                </div>
              ) : null}
              {form.triggerType === "keywords" ? (
                <label className="check">
                  <input
                    type="checkbox"
                    checked={form.typoTolerant}
                    onChange={(e) => setForm({ ...form, typoTolerant: e.target.checked })}
                  />
                  Учитывать опечатки и регистр
                </label>
              ) : null}
              <label>
                Текст ответа в Direct
                <textarea
                  rows={4}
                  value={form.replyText}
                  onChange={(e) => setForm({ ...form, replyText: e.target.value })}
                  required
                />
              </label>
              <label>
                Ссылка, необязательно
                <input
                  value={form.replyLink}
                  onChange={(e) => setForm({ ...form, replyLink: e.target.value })}
                  placeholder="https://"
                />
              </label>
              <p className={`counter ${replyBytes > DM_BYTE_LIMIT ? "over" : ""}`}>
                {replyBytes} / {DM_BYTE_LIMIT} байт UTF-8
              </p>
              {openingBytes !== null ? (
                <p className={`counter ${openingBytes > DM_BYTE_LIMIT ? "over" : ""}`}>
                  Со фразой для Stories и Reels: {openingBytes} / {DM_BYTE_LIMIT} байт UTF-8
                </p>
              ) : null}
              <label>
                Фразы для Stories и Reels, по одной на строку
                <textarea
                  rows={5}
                  value={form.replyVariants}
                  onChange={(e) => setForm({ ...form, replyVariants: e.target.value })}
                  placeholder="Одна фраза на строку"
                />
              </label>
              <p className="hint">
                Для ответа на Stories, упоминания и сообщения с Reels бот выбирает одну фразу и ставит её перед текстом
                ответа со ссылкой на гайд. В обычном Direct эти фразы не добавляются.
              </p>
              <label>
                Публичные ответы на комментарий, по одной фразе на строку
                <textarea
                  rows={5}
                  value={form.publicCommentReply}
                  onChange={(e) => setForm({ ...form, publicCommentReply: e.target.value })}
                  placeholder="Одна фраза на строку"
                />
              </label>
              <p className="hint">
                На каждый подходящий комментарий к Reels или посту бот публикует одну случайную фразу, а гайд уходит в
                Direct.
              </p>
              <label>
                Отвечать одному человеку не чаще раза в N часов
                <input
                  type="number"
                  min={0}
                  max={720}
                  value={form.cooldownHours}
                  onChange={(e) => setForm({ ...form, cooldownHours: Number(e.target.value) })}
                />
              </label>
              <label className="check">
                <input
                  type="checkbox"
                  checked={form.active}
                  onChange={(e) => setForm({ ...form, active: e.target.checked })}
                />
                Правило активно
              </label>
              <div className="row">
                <button className="primary" type="submit">
                  Сохранить
                </button>
                <button className="ghost" type="button" onClick={() => setShowForm(false)}>
                  Отмена
                </button>
              </div>
            </form>
          ) : null}

          <div className="rule-list">
            {rules.map((rule, index) => (
              <article key={rule.id} className={`rule-card ${rule.active ? "" : "paused"}`}>
                <div className="rule-top">
                  <div>
                    <p className="eyebrow">Приоритет {rule.priority}</p>
                    <h3>{rule.name}</h3>
                  </div>
                  <span className={`pill ${rule.active ? "on" : ""}`}>{rule.active ? "Активно" : "Пауза"}</span>
                </div>
                <p className="meta">
                  {SOURCE_LABEL[rule.source]} ·{" "}
                  {rule.triggerType === "fallback"
                    ? "ответ по умолчанию"
                    : `${rule.matchMode === "exact" ? "точно" : "содержит"}: ${rule.keywords.join(", ")}${
                        rule.typoTolerant === false ? " · строго" : " · опечатки и регистр"
                      }`}
                </p>
                <p className="reply-text">{rule.replyText}</p>
                {rule.replyLink ? <p className="meta">Ссылка: {rule.replyLink}</p> : null}
                {rule.replyVariants ? (
                  <p className="reply-text meta">Фразы для Stories и Reels:{"\n"}{rule.replyVariants}</p>
                ) : null}
                {rule.publicCommentReply ? (
                  <p className="reply-text meta">Публичные ответы:{"\n"}{rule.publicCommentReply}</p>
                ) : null}
                <p className="meta">Пауза для одного человека: {rule.cooldownHours} ч</p>
                <div className="row wrap">
                  <button type="button" className="ghost" onClick={() => move(rule, "up")} disabled={index === 0}>
                    Выше
                  </button>
                  <button
                    type="button"
                    className="ghost"
                    onClick={() => move(rule, "down")}
                    disabled={index === rules.length - 1}
                  >
                    Ниже
                  </button>
                  <button type="button" className="ghost" onClick={() => toggleRule(rule)}>
                    {rule.active ? "На паузу" : "Включить"}
                  </button>
                  <button type="button" className="ghost" onClick={() => startEdit(rule)}>
                    Изменить
                  </button>
                  <button type="button" className="danger" onClick={() => removeRule(rule)}>
                    Удалить
                  </button>
                </div>
              </article>
            ))}
          </div>
        </section>
      ) : null}

      {tab === "simulator" ? (
        <section className="panel">
          <h2>Симулятор</h2>
          <p>Проверьте правило без Instagram. Результат сразу попадёт в журнал со статусом «Тест».</p>
          <form className="rule-form" onSubmit={runSimulator}>
            <div className="grid-2">
              <label>
                Источник
                <select value={simSource} onChange={(e) => setSimSource(e.target.value as EventSource)}>
                  <option value="direct">Direct</option>
                  <option value="reels">Reels</option>
                  <option value="stories">Истории</option>
                </select>
              </label>
              {simSource === "reels" ? (
                <label>
                  Что пришло с Reels
                  <select
                    value={simReelKind}
                    onChange={(e) => setSimReelKind(e.target.value as "comment" | "reel_share")}
                  >
                    <option value="comment">Комментарий</option>
                    <option value="reel_share">Сообщение или репост</option>
                  </select>
                </label>
              ) : null}
              <label>
                Имя отправителя
                <input value={simSender} onChange={(e) => setSimSender(e.target.value)} />
              </label>
            </div>
            <label>
              Входящее сообщение или комментарий
              <textarea rows={4} value={simText} onChange={(e) => setSimText(e.target.value)} required />
            </label>
            <button className="primary" type="submit">
              Проверить ответ
            </button>
          </form>
          {simResult ? (
            <div className="result-card">
              <p className="eyebrow">Результат</p>
              <h3>{simResult.matchedRule ? simResult.matchedRule.name : "Нет совпадения"}</h3>
              <p className="reply-text">{simResult.replyText || "Бот ничего не отправит."}</p>
              {simResult.publicCommentReply ? (
                <p className="reply-text">Публичный комментарий: {simResult.publicCommentReply}</p>
              ) : null}
              {simResult.detail ? <p className="meta">{simResult.detail}</p> : null}
            </div>
          ) : null}
        </section>
      ) : null}

      {tab === "logs" ? (
        <section className="panel">
          <div className="panel-head">
            <div>
              <h2>Журнал сообщений</h2>
              <p>Входящие события, найденное правило и ответ бота.</p>
            </div>
            <button className="ghost" type="button" onClick={() => loadLogs()}>
              Обновить
            </button>
          </div>
          <div className="grid-2">
            <label>
              Источник
              <select value={logSource} onChange={(e) => setLogSource(e.target.value as "all" | EventSource)}>
                <option value="all">Все</option>
                <option value="direct">Direct</option>
                <option value="reels">Reels</option>
                <option value="stories">Истории</option>
              </select>
            </label>
            <label>
              Статус
              <select value={logStatus} onChange={(e) => setLogStatus(e.target.value as "all" | LogStatus)}>
                <option value="all">Все</option>
                <option value="sent">Отправлено</option>
                <option value="test">Тест</option>
                <option value="error">Ошибка</option>
                <option value="no_match">Нет совпадения</option>
              </select>
            </label>
          </div>
          <div className="log-list">
            {logs.length === 0 ? <p className="meta">Пока пусто. Запустите симулятор или дождитесь вебхука.</p> : null}
            {logs.map((log) => (
              <article key={log.id} className="log-card">
                <div className="rule-top">
                  <strong>{log.senderName}</strong>
                  <span className={`pill status-${log.status}`}>{STATUS_LABEL[log.status]}</span>
                </div>
                <p className="meta">
                  {SOURCE_LABEL[log.source]} · {formatTime(log.createdAt)}
                </p>
                <p>Входящее: {log.incomingText}</p>
                <p className="meta">Правило: {log.matchedRuleName || "—"}</p>
                <p className="reply-text">Ответ: {log.replyText || "—"}</p>
                {log.publicCommentReply ? <p className="meta">Комментарий: {log.publicCommentReply}</p> : null}
                {log.detail ? <p className="meta">{log.detail}</p> : null}
              </article>
            ))}
          </div>
        </section>
      ) : null}

      {tab === "setup" ? (
        <section className="panel setup">
          <h2>Подключение Meta</h2>
          <p>
            Бот работает через официальный Instagram API with Instagram Login. Пока токена нет, можно спокойно
            настроить правила в симуляторе.
          </p>

          <div className="copy-box">
            <div>
              <p className="eyebrow">Webhook URL</p>
              <code>{originWebhook}</code>
            </div>
            <button type="button" className="primary" onClick={() => copyValue("url", originWebhook)}>
              {copied === "url" ? "Скопировано" : "Копировать"}
            </button>
          </div>

          {status?.verifyToken ? (
            <div className="copy-box">
              <div>
                <p className="eyebrow">Verify Token</p>
                <code>{status.verifyToken}</code>
              </div>
              <button type="button" className="ghost" onClick={() => copyValue("token", status.verifyToken || "")}>
                {copied === "token" ? "Скопировано" : "Копировать"}
              </button>
            </div>
          ) : (
            <div className="banner warn">Сначала сохраните META_WEBHOOK_VERIFY_TOKEN в секретах приложения.</div>
          )}

          <ol className="steps">
            <li>
              Откройте{" "}
              <a href="https://developers.facebook.com/apps/" target="_blank" rel="noreferrer">
                Meta for Developers
              </a>{" "}
              и создайте приложение типа Business.
            </li>
            <li>
              Добавьте продукт <strong>Instagram</strong> и выберите сценарий <strong>API setup with Instagram login</strong>{" "}
              (Instagram API with Instagram Login). Аккаунт Instagram должен быть профессиональным: Бизнес или Автор.
            </li>
            <li>
              В разделе Webhooks укажите Callback URL — адрес выше, и Verify Token из секрета{" "}
              <code>META_WEBHOOK_VERIFY_TOKEN</code>. Нажмите Verify and save. Сервер должен вернуть hub.challenge.
            </li>
            <li>
              Подпишитесь на поля <code>messages</code>, <code>messaging_postbacks</code>, <code>messaging_reactions</code> и{" "}
              <code>comments</code>. Для комментариев нужен доступ Advanced Access и разрешение{" "}
              <code>instagram_business_manage_comments</code>.
            </li>
            <li>
              Выдайте разрешения <code>instagram_business_basic</code>, <code>instagram_business_manage_messages</code> и{" "}
              <code>instagram_business_manage_comments</code>, затем сгенерируйте Instagram User access token.
            </li>
            <li>
              Вставьте токен в секрет <code>INSTAGRAM_ACCESS_TOKEN</code>. По желанию добавьте <code>META_APP_SECRET</code> из
              App settings → Basic: тогда входящие вебхуки будут проверяться по подписи X-Hub-Signature-256.
            </li>
            <li>
              После сохранения секретов перезапустите приложение, если панель всё ещё показывает режим симулятора. Затем
              отправьте себе тестовое сообщение в Direct, ответьте на Stories или оставьте комментарий к Reels.
            </li>
          </ol>
        </section>
      ) : null}
      {tab === "clients" ? <ClientsManager /> : null}
    </div>
  );
}
