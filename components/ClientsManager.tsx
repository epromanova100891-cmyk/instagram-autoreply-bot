"use client";

import { FormEvent, useCallback, useEffect, useState } from "react";
import type { ClientPlan, ClientPublic } from "@/lib/types";

const PLAN_LABEL: Record<ClientPlan, string> = {
  self: "Самостоятельный (1 990 ₽/мес)",
  turnkey: "Под ключ (9 900 ₽)",
  yearly: "Годовой (17 900 ₽/год)",
};

type ClientForm = {
  name: string;
  slug: string;
  password: string;
  plan: ClientPlan;
  instagramAccessToken: string;
  expiresAt: string;
};

const emptyClientForm: ClientForm = {
  name: "",
  slug: "",
  password: "",
  plan: "self",
  instagramAccessToken: "",
  expiresAt: "",
};

async function adminApi<T>(url: string, init?: RequestInit): Promise<T> {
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

export function ClientsManager() {
  const [clients, setClients] = useState<ClientPublic[]>([]);
  const [showCreate, setShowCreate] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<ClientForm>(emptyClientForm);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [copied, setCopied] = useState("");

  const origin = typeof window !== "undefined" ? window.location.origin : "https://fastdirectbot.online";

  const loadClients = useCallback(async () => {
    const data = await adminApi<{ clients: ClientPublic[] }>("/api/admin/clients");
    setClients(data.clients);
  }, []);

  useEffect(() => {
    loadClients().catch((err: Error) => setError(err.message));
  }, [loadClients]);

  async function copyValue(key: string, value: string) {
    await navigator.clipboard.writeText(value);
    setCopied(key);
    window.setTimeout(() => setCopied(""), 1600);
  }

  function startCreate() {
    setEditingId(null);
    setForm(emptyClientForm);
    setShowCreate(true);
    setError("");
    setNotice("");
  }

  function startEdit(client: ClientPublic) {
    setEditingId(client.id);
    setForm({
      name: client.name,
      slug: client.slug,
      password: "",
      plan: client.plan,
      instagramAccessToken: "",
      expiresAt: client.expiresAt ? client.expiresAt.slice(0, 10) : "",
    });
    setShowCreate(true);
    setError("");
    setNotice("");
  }

  async function saveClient(event: FormEvent) {
    event.preventDefault();
    setError("");
    setNotice("");
    try {
      if (editingId) {
        const patch: Record<string, unknown> = {
          name: form.name,
          plan: form.plan,
          expiresAt: form.expiresAt.trim() || null,
        };
        if (form.password.trim()) patch.password = form.password;
        if (form.instagramAccessToken.trim()) {
          patch.instagramAccessToken = form.instagramAccessToken.trim();
        }
        await adminApi(`/api/admin/clients/${editingId}`, {
          method: "PATCH",
          body: JSON.stringify(patch),
        });
        setNotice("Данные клиента обновлены");
      } else {
        await adminApi("/api/admin/clients", {
          method: "POST",
          body: JSON.stringify({
            name: form.name,
            slug: form.slug,
            password: form.password,
            plan: form.plan,
            instagramAccessToken: form.instagramAccessToken.trim(),
            expiresAt: form.expiresAt.trim() || null,
          }),
        });
        setNotice("Клиент создан — скопируйте ссылку на кабинет и вебхук ниже");
      }
      setShowCreate(false);
      setEditingId(null);
      setForm(emptyClientForm);
      await loadClients();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Не удалось сохранить клиента");
    }
  }

  async function toggleActive(client: ClientPublic) {
    setError("");
    try {
      await adminApi(`/api/admin/clients/${client.id}`, {
        method: "PATCH",
        body: JSON.stringify({ botEnabled: !client.botEnabled }),
      });
      await loadClients();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Не удалось переключить статус");
    }
  }

  async function removeClient(client: ClientPublic) {
    if (!window.confirm(`Удалить клиента «${client.name}» (${client.slug}) и все его правила и логи?`)) {
      return;
    }
    setError("");
    try {
      await adminApi(`/api/admin/clients/${client.id}`, { method: "DELETE" });
      setNotice(`Клиент «${client.name}» удалён`);
      await loadClients();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Не удалось удалить клиента");
    }
  }

  return (
    <section className="panel">
      <div className="panel-head">
        <div>
          <h2>Клиенты FastDirect</h2>
          <p>
            У каждого клиента отдельный изолированный личный кабинет, свой URL вебхука и собственные
            правила автоответов.
          </p>
        </div>
        <button className="primary" type="button" onClick={startCreate}>
          Новый клиент
        </button>
      </div>

      {notice ? <p className="notice">{notice}</p> : null}
      {error ? <p className="error-text">{error}</p> : null}

      {showCreate ? (
        <form className="rule-form" onSubmit={saveClient} style={{ marginBottom: 20 }}>
          <div className="grid-2">
            <label>
              Имя / бренд клиента
              <input
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                placeholder="Например: Анна Travel"
                required
              />
            </label>
            <label>
              Slug (латиница для URL)
              <input
                value={form.slug}
                onChange={(e) =>
                  setForm({
                    ...form,
                    slug: e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ""),
                  })
                }
                placeholder="anna-travel"
                disabled={Boolean(editingId)}
                required
              />
            </label>
          </div>

          <div className="grid-2">
            <label>
              {editingId ? "Новый пароль (оставьте пустым, чтобы не менять)" : "Пароль от кабинета"}
              <input
                type="password"
                value={form.password}
                onChange={(e) => setForm({ ...form, password: e.target.value })}
                placeholder={editingId ? "Без изменений" : "Минимум 4 символа"}
                required={!editingId}
              />
            </label>
            <label>
              Тариф
              <select
                value={form.plan}
                onChange={(e) => setForm({ ...form, plan: e.target.value as ClientPlan })}
              >
                <option value="self">Самостоятельный (1 990 ₽/мес)</option>
                <option value="turnkey">Под ключ (9 900 ₽)</option>
                <option value="yearly">Годовой (17 900 ₽/год)</option>
              </select>
            </label>
          </div>

          <div className="grid-2">
            <label>
              {editingId
                ? "Новый токен Meta (оставьте пустым, чтобы не менять)"
                : "Токен Instagram / Meta (необязательно — клиент сможет вставить сам)"}
              <input
                type="password"
                value={form.instagramAccessToken}
                onChange={(e) => setForm({ ...form, instagramAccessToken: e.target.value })}
                placeholder="IGAA... или EAA..."
              />
            </label>
            <label>
              Оплачено до (необязательно)
              <input
                type="date"
                value={form.expiresAt}
                onChange={(e) => setForm({ ...form, expiresAt: e.target.value })}
              />
            </label>
          </div>

          <div className="row">
            <button className="primary" type="submit">
              {editingId ? "Сохранить изменения" : "Создать клиента"}
            </button>
            <button
              className="ghost"
              type="button"
              onClick={() => {
                setShowCreate(false);
                setEditingId(null);
              }}
            >
              Отмена
            </button>
          </div>
        </form>
      ) : null}

      {clients.length === 0 ? (
        <p className="meta">
          Клиентов пока нет. Нажмите «Новый клиент», чтобы создать первый изолированный кабинет и
          получить готовый URL вебхука.
        </p>
      ) : (
        <div className="rule-list">
          {clients.map((client) => {
            const cabinetUrl = `${origin}/c/${client.slug}/login`;
            const webhookUrl = `${origin}/api/webhook/${client.slug}`;
            return (
              <article key={client.id} className={`rule-card ${client.botEnabled ? "" : "paused"}`}>
                <div className="rule-top">
                  <div>
                    <h3>{client.name}</h3>
                    <p className="meta" style={{ margin: "4px 0 0" }}>
                      <code>{client.slug}</code> · {PLAN_LABEL[client.plan]} · правил: {client.rulesCount}
                      {client.expiresAt ? ` · до ${client.expiresAt.slice(0, 10)}` : ""}
                    </p>
                  </div>
                  <div className="row wrap">
                    <span className={`pill ${client.botEnabled ? "on" : ""}`}>
                      {client.botEnabled ? "Активен" : "На паузе"}
                    </span>
                    <span className={`pill ${client.instagramTokenConfigured ? "on" : ""}`}>
                      {client.instagramTokenConfigured ? "Токен подключён" : "Без токена"}
                    </span>
                  </div>
                </div>

                <div className="stack" style={{ marginTop: 12, gap: 8 }}>
                  <div className="copy-box">
                    <div>
                      <strong>Личный кабинет</strong>
                      <div>
                        <code>{cabinetUrl}</code>
                      </div>
                    </div>
                    <button
                      className="ghost"
                      type="button"
                      onClick={() => copyValue(`cab-${client.id}`, cabinetUrl)}
                    >
                      {copied === `cab-${client.id}` ? "Скопировано" : "Копировать"}
                    </button>
                  </div>

                  <div className="copy-box">
                    <div>
                      <strong>Webhook Callback URL</strong>
                      <div>
                        <code>{webhookUrl}</code>
                      </div>
                    </div>
                    <button
                      className="ghost"
                      type="button"
                      onClick={() => copyValue(`wh-${client.id}`, webhookUrl)}
                    >
                      {copied === `wh-${client.id}` ? "Скопировано" : "Копировать"}
                    </button>
                  </div>

                  <div className="copy-box">
                    <div>
                      <strong>Verify Token</strong>
                      <div>
                        <code>{client.webhookVerifyToken}</code>
                      </div>
                    </div>
                    <button
                      className="ghost"
                      type="button"
                      onClick={() => copyValue(`vt-${client.id}`, client.webhookVerifyToken)}
                    >
                      {copied === `vt-${client.id}` ? "Скопировано" : "Копировать"}
                    </button>
                  </div>
                </div>

                <div className="row wrap" style={{ marginTop: 14 }}>
                  <button className="ghost" type="button" onClick={() => toggleActive(client)}>
                    {client.botEnabled ? "Поставить на паузу" : "Включить"}
                  </button>
                  <button className="ghost" type="button" onClick={() => startEdit(client)}>
                    Изменить
                  </button>
                  <button className="danger" type="button" onClick={() => removeClient(client)}>
                    Удалить
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
