"use client";

import Link from "next/link";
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
      window.location.href = "/admin";
    } catch {
      setError("Сеть недоступна. Попробуйте ещё раз.");
    } finally {
      setPending(false);
    }
  }

  return (
    <main className="login-shell">
      <section className="login-card">
        <p className="eyebrow">FastDirect · Панель владельца</p>
        <h1>Вход в кабинет</h1>
        <p className="lead">
          Управление правилами автоответчика, клиентами, симулятором и журналом событий.
        </p>
        {locked ? (
          <div className="banner warn">
            Вход заблокирован: на сервере не задана переменная <code>ADMIN_PASSWORD</code>.
          </div>
        ) : null}
        <form onSubmit={onSubmit} className="stack">
          <label>
            Пароль администратора
            <input
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              placeholder="Введите пароль"
              required
            />
          </label>
          {error ? <p className="error-text">{error}</p> : null}
          <button type="submit" className="primary" disabled={pending || locked}>
            {pending ? "Проверяем…" : "Войти"}
          </button>
        </form>
        <p className="meta" style={{ marginTop: 18 }}>
          <Link href="/">← Вернуться на главную FastDirect</Link>
        </p>
      </section>
    </main>
  );
}
