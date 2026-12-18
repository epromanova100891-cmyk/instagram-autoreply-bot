"use client";

import { FormEvent, useEffect, useState } from "react";

export default function LoginPage() {
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [locked, setLocked] = useState(false);
  const [pending, setPending] = useState(false);

  useEffect(() => {
    fetch("/api/health")
      .then((res) => res.json())
      .then((data) => setLocked(Boolean(data.adminLocked)))
      .catch(() => undefined);
  }, []);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setPending(true);
    setError("");
    try {
      const response = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        setError(data.error || "Не удалось войти");
        return;
      }
      window.location.href = "/";
    } catch {
      setError("Сеть недоступна. Попробуйте ещё раз.");
    } finally {
      setPending(false);
    }
  }

  return (
    <main className="login-shell">
      <section className="login-card">
        <p className="eyebrow">Instagram · Direct, Reels, Stories</p>
        <h1>Автоответчик</h1>
        <p className="lead">
          Панель управления правилами, симулятором и журналом. Вебхук Meta открыт отдельно и не
          требует входа.
        </p>
        {locked ? (
          <div className="banner warn">
            Админка закрыта, пока не задан секрет <code>ADMIN_PASSWORD</code>. После сохранения
            пароля обновите страницу.
          </div>
        ) : (
          <form onSubmit={onSubmit} className="stack">
            <label>
              Пароль администратора
              <input
                type="password"
                autoComplete="current-password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                placeholder="Вставьте ADMIN_PASSWORD"
                required
              />
            </label>
            {error ? <p className="error-text">{error}</p> : null}
            <button type="submit" className="primary" disabled={pending}>
              {pending ? "Входим…" : "Войти"}
            </button>
          </form>
        )}
      </section>
    </main>
  );
}
