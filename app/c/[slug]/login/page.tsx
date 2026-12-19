"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { FormEvent, useState } from "react";

export default function ClientLoginPage() {
  const params = useParams<{ slug: string }>();
  const slug = typeof params?.slug === "string" ? params.slug : "";
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setPending(true);
    setError("");
    try {
      const response = await fetch(`/api/client/${encodeURIComponent(slug)}/auth/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        setError(data.error || "Не удалось войти");
        return;
      }
      window.location.href = `/c/${encodeURIComponent(slug)}`;
    } catch {
      setError("Сеть недоступна. Попробуйте ещё раз.");
    } finally {
      setPending(false);
    }
  }

  return (
    <main className="login-shell">
      <section className="login-card">
        <p className="eyebrow">FastDirect · Личный кабинет</p>
        <h1>Вход в кабинет</h1>
        <p className="lead">
          Кабинет проекта <code>{slug}</code>. Введите пароль, чтобы управлять правилами
          автоответчика, подключением Instagram и журналом событий.
        </p>
        <form onSubmit={onSubmit} className="stack">
          <label>
            Пароль кабинета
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
          <button type="submit" className="primary" disabled={pending || !slug}>
            {pending ? "Проверяем…" : "Войти"}
          </button>
        </form>
        <p className="meta" style={{ marginTop: 18 }}>
          <Link href="/">← На главную FastDirect</Link>
        </p>
      </section>
    </main>
  );
}
